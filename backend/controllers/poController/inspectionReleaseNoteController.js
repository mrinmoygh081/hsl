/**
 * Dispatch Clearance (screen /dispatch-clearance, table inspection_release_note).
 *   Vendor uploads test reports / certificates / dispatch clearance request and picks the
 *   Design Officer (HSL employee of the Design department) who must reply  -> action_to.
 *   The selected Design Officer and the PO's Dealing Officer can reply.
 *   Pending with the selected Design Officer (My Task) while the latest row is the vendor's.
 */
const { resSend } = require("../../lib/resSend");
const { getQuery, poolClient, poolQuery } = require("../../config/pgDbConfig");
const { generateQuery, getEpochTime } = require("../../lib/utils");
const { INSERT, USER_TYPE_VENDOR } = require("../../lib/constant");
const { DRAWING } = require("../../lib/depertmentMaster");
const { INSPECTIONRELEASENOTE } = require("../../lib/tableName");
const { inspectionReleaseNotePayload } = require("../../services/po.services");
const { isDealingOfficer } = require("../../services/onBehalf.services");
const { notifyPoUsers } = require("../../services/poMail.services");
const { getUserDetailsQuery } = require("../../utils/mailFunc");
const { sendMail } = require("../../services/mail.services");
const { INSP_RELEASE_NOTE_UPLOAD, DISPATCH_DOC_REPLY } = require("../../lib/event");
const Message = require("../../utils/messages");

const VENDOR_ACTIONS = ["TEST REPORTS", "CLASS/FATS CERTIFICATE", "REQUEST FOR DISPATCH CLEARANCE", "OTHERS"];
const DESIGN_REPLY = "DESIGN OBSERVATION";
const DO_REPLY = "DO OBSERVATION";

/** Active HSL employees of the Design department (vendor picks one of them). */
const getDesignOfficers = (client, empId = null) =>
  poolQuery({
    client,
    query: `SELECT a.vendor_code AS emp_id, COALESCE(p.cname, a.name) AS emp_name
              FROM auth a
              LEFT JOIN pa0002 p ON p.pernr::character varying = a.vendor_code
             WHERE a.department_id = $1 AND a.user_type <> $2 AND (a.is_active IS NULL OR a.is_active = 1)
               AND ($3::character varying IS NULL OR a.vendor_code = $3)
             ORDER BY emp_name`,
    values: [DRAWING, USER_TYPE_VENDOR, empId],
  });

/** Design Officer selected on the vendor's latest submission of the PO. */
const getSelectedOfficer = async (client, purchasing_doc_no) => {
  const [row] = await poolQuery({
    client,
    query: `SELECT action_to FROM ${INSPECTIONRELEASENOTE}
             WHERE purchasing_doc_no = $1 AND updated_by = 'VENDOR' AND action_to IS NOT NULL
             ORDER BY created_at DESC, id DESC LIMIT 1`,
    values: [purchasing_doc_no],
  });
  return row?.action_to || null;
};

const designOfficers = async (req, res) => {
  let client;
  try {
    client = await poolClient();
    resSend(res, true, 200, "Design officers fetched", await getDesignOfficers(client), null);
  } catch (error) {
    console.error("designOfficers", error);
    resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, null, null);
  } finally {
    if (client) client.release();
  }
};

const inspectionReleaseNote = async (req, res) => {
  let client;
  try {
    const tokenData = { ...req.tokenData };
    const { purchasing_doc_no, remarks } = req.body;
    if (!purchasing_doc_no) return resSend(res, false, 400, "Please send valid payload", null, null);
    if (!String(remarks || "").trim()) return resSend(res, false, 400, "Please enter remarks.", null, null);

    client = await poolClient();
    const [po] = await poolQuery({ client, query: `SELECT lifnr FROM ekko WHERE ebeln = $1`, values: [purchasing_doc_no] });
    if (!po) return resSend(res, false, 400, "PO not found.", null, null);

    const isVendor = tokenData.user_type === USER_TYPE_VENDOR;
    let action_type;
    let action_to = null;

    if (isVendor) {
      action_type = req.body.action_type;
      if (!VENDOR_ACTIONS.includes(action_type)) return resSend(res, false, 400, "Please choose a valid Action Type.", null, null);
      if (!req.file) return resSend(res, false, 400, "Please select a file to upload.", null, null);
      action_to = req.body.action_to;
      const [officer] = action_to ? await getDesignOfficers(client, action_to) : [];
      if (!officer) return resSend(res, false, 400, "Please select a Design Officer.", null, null);
    } else {
      // Only the Design Officer selected by the vendor or the PO's Dealing Officer can reply
      const selectedOfficer = await getSelectedOfficer(client, purchasing_doc_no);
      const isSelectedOfficer = selectedOfficer === tokenData.vendor_code;
      if (!isSelectedOfficer && !(await isDealingOfficer(client, purchasing_doc_no, tokenData.vendor_code))) {
        return resSend(res, false, 403, "Only the selected Design Officer or the Dealing Officer can reply.", null, null);
      }
      action_type = isSelectedOfficer ? DESIGN_REPLY : DO_REPLY;
    }

    const insertObj = inspectionReleaseNotePayload({
      purchasing_doc_no,
      remarks,
      action_type,
      action_to,
      action_from: tokenData.vendor_code,
      vendor_code: po.lifnr,
      created_at: getEpochTime(),
      created_by_id: tokenData.vendor_code,
      updated_by: isVendor ? "VENDOR" : "HSL",
      fileName: req.file?.filename,
      filePath: req.file?.path,
    });
    const { q, val } = generateQuery(INSERT, INSPECTIONRELEASENOTE, insertObj);
    await poolQuery({ client, query: q, values: val });

    if (isVendor) notifyOfficers(insertObj);
    else notifyPoUsers(DISPATCH_DOC_REPLY, purchasing_doc_no, { ...insertObj, document: "Dispatch Clearance" }, "vendor", po.lifnr);

    resSend(res, true, 200, "Dispatch clearance document submitted successfully!", null, null);
  } catch (error) {
    console.error("[error] inspectionReleaseNote", error);
    resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, [], null);
  } finally {
    if (client) client.release();
  }
};

const list = async (req, res) => {
  try {
    if (!req.query.poNo) return resSend(res, false, 400, "Please send poNo", null, "");

    const result = await getQuery({
      query: `SELECT irn.*, p.cname AS action_to_name
                FROM ${INSPECTIONRELEASENOTE} irn
                LEFT JOIN pa0002 p ON p.pernr::character varying = irn.action_to
               WHERE irn.purchasing_doc_no = $1
               ORDER BY irn.created_at DESC, irn.id DESC`,
      values: [req.query.poNo],
    });
    resSend(res, true, 200, "Dispatch clearance fetched", result, "");
  } catch (err) {
    console.error("data not fetched", err);
    resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, null, null);
  }
};

/** Mail the selected Design Officer and the Dealing Officer about the vendor's upload. */
async function notifyOfficers(data) {
  try {
    const users = await getQuery({
      query: `${getUserDetailsQuery("do", "$1")} UNION ALL ${getUserDetailsQuery("drawing_assingee", "$2")}`,
      values: [data.purchasing_doc_no, data.action_to],
    });
    await sendMail(INSP_RELEASE_NOTE_UPLOAD, data, { users }, INSP_RELEASE_NOTE_UPLOAD);
  } catch (error) {
    console.error("notifyOfficers", error.toString(), error.stack);
  }
}

module.exports = { inspectionReleaseNote, list, designOfficers };
