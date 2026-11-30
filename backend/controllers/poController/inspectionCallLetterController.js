const { resSend } = require("../../lib/resSend");
const { query, getQuery } = require("../../config/pgDbConfig");
const { generateQuery, getEpochTime } = require("../../lib/utils");
const { INSERT, USER_TYPE_VENDOR, INSP_DESIGN_ACTIONS } = require("../../lib/constant");
const { DRAWING } = require("../../lib/depertmentMaster");
const { INSP_DESIGN_RESPONSE } = require("../../lib/event");
const { notifyPoUsers } = require("../../services/poMail.services");
const { getLatestDispatchClearance } = require("../../services/dispatch.services");
const { INSPECTIONCALLLETTER } = require("../../lib/tableName");
const { inspectionCallLetterPayload } = require("../../services/po.services");
const { INSP_CALL_LETTER_UPLOAD } = require("../../lib/event");
const { getUserDetailsQuery } = require("../../utils/mailFunc");
const { sendMail } = require("../../services/mail.services");
const Message = require("../../utils/messages");

// ----------------------------------------------------------------------


const inspectionCallLetter = async (req, res) => {
  try {
    let fileData = {};

    if (req.file) {
      fileData = {
        fileName: req.file.filename,
        filePath: req.file.path,
        fileType: req.file.mimetype,
        fileSize: req.file.size,
      };
    }

    const tokenData = { ...req.tokenData };

    const isVendor = tokenData.user_type === USER_TYPE_VENDOR;

    // Vendor or Design department can act
    const isDesign =
      !isVendor && Number(tokenData.department_id) === DRAWING;

    if (!isVendor && !isDesign) {
      return resSend(
        res,
        false,
        200,
        "Only the vendor or the Design department can act on inspection documents.",
        null,
        null
      );
    }

    const by = isVendor ? "VENDOR" : "HSL";

    // Required field validation
    if (!req.body?.purchasing_doc_no) {
      return resSend(
        res,
        false,
        400,
        "Please send valid payload",
        null,
        null
      );
    }

    // From Date and To Date validation
    const { from_date, to_date } = req.body;

    const isValidDate = (date) => {
      if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return false;
      }

      const parsedDate = new Date(`${date}T00:00:00Z`);

      return (
        !isNaN(parsedDate.getTime()) &&
        parsedDate.toISOString().slice(0, 10) === date
      );
    };

    if (!isValidDate(from_date) || !isValidDate(to_date)) {
      return resSend(
        res,
        false,
        400,
        "Please provide valid From Date and To Date in YYYY-MM-DD format.",
        null,
        null
      );
    }

    if (from_date > to_date) {
      return resSend(
        res,
        false,
        400,
        "From Date cannot be greater than To Date.",
        null,
        null
      );
    }

    // Get PO vendor code
    const vendorCode = isVendor
      ? tokenData.vendor_code
      : (
          await getQuery({
            query: `SELECT lifnr FROM ekko WHERE ebeln = $1`,
            values: [req.body.purchasing_doc_no],
          })
        )[0]?.lifnr;

    if (!vendorCode) {
      return resSend(
        res,
        false,
        200,
        "PO not found.",
        null,
        null
      );
    }

    const payload = {
      ...req.body,
      from_date,
      to_date,
      vendor_code: vendorCode,
      created_at: getEpochTime(),
      created_by_id: tokenData.vendor_code,
      updated_by: by,
      ...fileData,
    };

    // Design action validation
    if (
      isDesign &&
      (
        !INSP_DESIGN_ACTIONS.includes(payload.action_type) ||
        !String(payload.remarks || "").trim()
      )
    ) {
      return resSend(
        res,
        false,
        200,
        "Please choose a Design action and enter remarks.",
        null,
        null
      );
    }

    // Vendor cannot perform Design actions
    if (isVendor && INSP_DESIGN_ACTIONS.includes(payload.action_type)) {
      return resSend(
        res,
        false,
        200,
        "This action is reserved for the Design department.",
        null,
        null
      );
    }

    // Prepare insert payload
    let insertObj = inspectionCallLetterPayload(payload);

    const { q, val } = generateQuery(
      INSERT,
      INSPECTIONCALLLETTER,
      insertObj
    );

    const response = await query({
      query: q,
      values: val,
    });

    if (response.rowCount) {
      if (isDesign) {
        notifyPoUsers(
          INSP_DESIGN_RESPONSE,
          insertObj.purchasing_doc_no,
          insertObj
        );
      } else {
        handleEmail(insertObj);
      }

      return resSend(
        res,
        true,
        200,
        "Inspection call letter inserted successfully!",
        response,
        null
      );
    }

    return resSend(
      res,
      false,
      400,
      "No data inserted",
      null,
      null
    );

  } catch (error) {
    console.error("Inspection Call Letter Error:", error);

    return resSend(
      res,
      false,
      500,
      Message.SOMTHING_WENT_WRONG,
      null
    );
  }
};


const List = async (req, res) => {
  try {
    const { poNo, from_date, to_date } = req.query;

    if (!poNo) {
      return resSend(res, false, 400, "Please send poNo", null, "");
    }

    if (!from_date || !to_date) {
      return resSend(
        res,
        false,
        400,
        "Please send from_date and to_date",
        null,
        ""
      );
    }

    const insp_call_query = `
      SELECT call_ltr.*
      FROM inspection_call_letter AS call_ltr
      WHERE purchasing_doc_no = $1
        AND from_date >= $2
        AND to_date <= $3
      ORDER BY created_at DESC
    `;

    const result = await query({
      query: insp_call_query,
      values: [poNo, from_date, to_date],
    });

    return resSend(
      res,
      true,
      200,
      "Inspection call letter fetched",
      result.rows,
      ""
    );

  } catch (err) {
    console.error("data not fetched", err);
    return resSend(
      res,
      false,
      500,
      Message.SOMTHING_WENT_WRONG,
      null,
      ""
    );
  }
};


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

async function handleEmail(data) {
  // Maill trigger to QA, user dept and dealing officer upon uploading of each inspection call letters.

  // QA, USER DEPT AND DEALING OFFICER

  try {
    const getDoQuery = getUserDetailsQuery("do", "$1");
    const doDetails = await getQuery({
      query: getDoQuery,
      values: [data.purchasing_doc_no],
    });
    const dataObj = { ...data };
    await sendMail(INSP_CALL_LETTER_UPLOAD, dataObj, { users: doDetails }, INSP_CALL_LETTER_UPLOAD);
  } catch (error) {
    console.error("handleEmail", error.toString(), error.stack);
  }
}

module.exports = { inspectionCallLetter, List, dispatchClearance };
