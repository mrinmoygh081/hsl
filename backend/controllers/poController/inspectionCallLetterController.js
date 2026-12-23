/**
 * Inspection documents: Inspection Call Letter (table inspection_call_letter) and Inspection Status
 * (table inspection_status). Both share one flow: the vendor uploads, the PO's Dealing Officer replies and the
 * Design department can respond. Dispatch clearance (grant / not grant) stays on the Inspection Call Letter.
 */
const { resSend } = require("../../lib/resSend");
const { query, getQuery } = require("../../config/pgDbConfig");
const { generateQuery, getEpochTime } = require("../../lib/utils");
const { INSERT, USER_TYPE_VENDOR, INSP_DESIGN_ACTIONS, INSP_DESIGN_COMMENT } = require("../../lib/constant");
const { DRAWING } = require("../../lib/depertmentMaster");
const { INSP_DESIGN_RESPONSE, DISPATCH_DOC_REPLY, INSP_CALL_LETTER_UPLOAD } = require("../../lib/event");
const { isDealingOfficer } = require("../../services/onBehalf.services");
const { notifyPoUsers } = require("../../services/poMail.services");
const { getLatestDispatchClearance } = require("../../services/dispatch.services");
const { INSPECTIONCALLLETTER, INSPECTIONSTATUS } = require("../../lib/tableName");
const { inspectionCallLetterPayload } = require("../../services/po.services");
const { getUserDetailsQuery } = require("../../utils/mailFunc");
const { sendMail } = require("../../services/mail.services");
const { ICL_ACTIONS, INSPECTION_STATUS_ACTIONS } = require("../../lib/docActionTypes");
const Message = require("../../utils/messages");

const INSP_DO_REPLY = "DO OBSERVATION";

const isValidDate = (date) => {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(`${date}T00:00:00Z`);
  return !isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
};

/** From / To date of the inspection: optional, but valid when given */
const datesError = (from_date, to_date) => {
  if (from_date && !isValidDate(from_date)) return "Invalid From Date. Use YYYY-MM-DD format.";
  if (to_date && !isValidDate(to_date)) return "Invalid To Date. Use YYYY-MM-DD format.";
  if (from_date && to_date && from_date > to_date) return "From Date cannot be greater than To Date.";
  return null;
};

/**
 * @param {{ table: string, document: string, vendorActions: string[], designActions: string[], withDates: boolean }} cfg
 */
const makeInspectionDocHandlers = (cfg) => {
  const submit = async (req, res) => {
    try {
      const tokenData = { ...req.tokenData };
      const { purchasing_doc_no } = req.body || {};
      if (!purchasing_doc_no) return resSend(res, false, 400, "Purchasing document number is required.", null, null);

      const isVendor = tokenData.user_type === USER_TYPE_VENDOR;
      const isDesign = !isVendor && Number(tokenData.department_id) === DRAWING;
      const isDO = !isVendor && (await isDealingOfficer(null, purchasing_doc_no, tokenData.vendor_code));
      if (!isVendor && !isDesign && !isDO) {
        return resSend(res, false, 200, "Only the vendor, the Dealing Officer or the Design department can act on inspection documents.", null, null);
      }

      const from_date = cfg.withDates ? req.body.from_date || null : null;
      const to_date = cfg.withDates ? req.body.to_date || null : null;
      const dateErr = datesError(from_date, to_date);
      if (dateErr) return resSend(res, false, 400, dateErr, null, null);

      const vendorCode = isVendor
        ? tokenData.vendor_code
        : (await getQuery({ query: `SELECT lifnr FROM ekko WHERE ebeln = $1`, values: [purchasing_doc_no] }))[0]?.lifnr;
      if (!vendorCode) return resSend(res, false, 200, "PO not found.", null, null);

      const payload = {
        ...req.body,
        from_date,
        to_date,
        vendor_code: vendorCode,
        created_at: getEpochTime(),
        created_by_id: isVendor ? tokenData.vendor_code : tokenData.sub || tokenData.vendor_code,
        updated_by: isVendor ? "VENDOR" : "HSL",
        fileName: req.file?.filename,
        filePath: req.file?.path,
      };

      if (isVendor) {
        if (!cfg.vendorActions.includes(payload.action_type)) return resSend(res, false, 400, "Please choose a valid Action Type.", null, null);
        if (!req.file) return resSend(res, false, 400, "Please select a file to upload.", null, null);
      } else {
        if (!String(payload.remarks || "").trim()) return resSend(res, false, 400, "Remarks are mandatory.", null, null);
        const isDesignAction = isDesign && cfg.designActions.includes(payload.action_type);
        if (!isDesignAction && isDO) {
          // a Dealing Officer reply (Design actions stay with the Design department)
          payload.action_type = INSP_DO_REPLY;
          payload.from_date = null;
          payload.to_date = null;
        } else if (!isDesignAction) {
          return resSend(res, false, 400, "Invalid Design action.", null, null);
        }
      }

      const insertObj = inspectionCallLetterPayload(payload);
      const { q, val } = generateQuery(INSERT, cfg.table, insertObj);
      const response = await query({ query: q, values: val });
      if (!response.rowCount) return resSend(res, false, 400, "No data inserted", null, null);

      const mailData = { ...insertObj, document: cfg.document };
      if (payload.action_type === INSP_DO_REPLY) {
        notifyPoUsers(DISPATCH_DOC_REPLY, purchasing_doc_no, mailData, "vendor", vendorCode);
      } else if (isDesign) {
        notifyPoUsers(INSP_DESIGN_RESPONSE, purchasing_doc_no, mailData);
      } else {
        handleEmail(mailData);
      }
      return resSend(res, true, 200, `${cfg.document} submitted successfully!`, response, null);
    } catch (error) {
      console.error(`${cfg.document} Error:`, error);
      return resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, null, null);
    }
  };

  const list = async (req, res) => {
    try {
      const { poNo, from_date, to_date } = req.query;
      if (!poNo) return resSend(res, false, 400, "Please send poNo", null, "");

      let sql = `SELECT d.* FROM ${cfg.table} AS d WHERE purchasing_doc_no = $1`;
      const values = [poNo];
      if (cfg.withDates && from_date && to_date) {
        sql += ` AND from_date >= $2 AND to_date <= $3`;
        values.push(from_date, to_date);
      }
      sql += ` ORDER BY created_at DESC`;

      const result = await query({ query: sql, values });
      return resSend(res, true, 200, `${cfg.document} fetched`, result.rows, "");
    } catch (err) {
      console.error(`${cfg.document} list`, err);
      return resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, null, "");
    }
  };

  return { submit, list };
};

const callLetter = makeInspectionDocHandlers({
  table: INSPECTIONCALLLETTER,
  document: "Inspection Call Letter",
  vendorActions: ICL_ACTIONS,
  designActions: INSP_DESIGN_ACTIONS,
  withDates: true,
});

const inspectionStatus = makeInspectionDocHandlers({
  table: INSPECTIONSTATUS,
  document: "Inspection Status",
  vendorActions: INSPECTION_STATUS_ACTIONS,
  designActions: [INSP_DESIGN_COMMENT],
  withDates: false,
});

/** Latest dispatch clearance of the PO (To-Be 6.7). GET /po/inspectionCallLetter/clearance?poNo= */
const dispatchClearance = async (req, res) => {
  try {
    if (!req.query.poNo) return resSend(res, false, 400, "Please send poNo", null, "");
    const clearance = await getLatestDispatchClearance(req.query.poNo);
    resSend(res, true, 200, clearance ? clearance.action_type : "Dispatch clearance not given yet", clearance, "");
  } catch (err) {
    console.error("dispatchClearance", err);
    resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, null, "");
  }
};

/** Vendor upload: mail the PO's Dealing Officer */
async function handleEmail(data) {
  try {
    const doDetails = await getQuery({ query: getUserDetailsQuery("do", "$1"), values: [data.purchasing_doc_no] });
    await sendMail(INSP_CALL_LETTER_UPLOAD, data, { users: doDetails }, INSP_CALL_LETTER_UPLOAD);
  } catch (error) {
    console.error("handleEmail ERROR:", error.message, error.stack);
  }
}

module.exports = {
  inspectionCallLetter: callLetter.submit,
  List: callLetter.list,
  inspectionStatusSubmit: inspectionStatus.submit,
  inspectionStatusList: inspectionStatus.list,
  dispatchClearance,
};
