/**
 * To-Be 6.10 JRI intimation. Inspection dept (RIC) / DO asks for balance / missing documents, intimates the
 * JRI schedule date and shares the JRI document on completion. The vendor replies with the requested
 * documents. One thread per reference_no; every action is a new row.
 */
const { resSend } = require("../../lib/resSend");
const { query, poolClient, poolQuery } = require("../../config/pgDbConfig");
const { generateQuery, getEpochTime } = require("../../lib/utils");
const {
  INSERT,
  USER_TYPE_VENDOR,
  JRI_DOC_REQUEST,
  JRI_VENDOR_REPLY,
  JRI_SCHEDULED,
  JRI_COMPLETED,
  JRI_RIC_ACTIONS,
} = require("../../lib/constant");
const { RIC, DO, PURCHASE } = require("../../lib/depertmentMaster");
const { JRI_INTIMATION } = require("../../lib/tableName");
const { JRI_INTIMATION: JRI_MAIL } = require("../../lib/event");
const { create_reference_no } = require("../../services/po.services");
const { notifyPoUsers } = require("../../services/poMail.services");
const Message = require("../../utils/messages");

/** POST /po/jri/jriSubmit (multipart: purchasing_doc_no first, then file, supporting_file) */
const submit = async (req, res) => {
  let client;
  try {
    const tokenData = req.tokenData;
    const { purchasing_doc_no, action_type, remarks, jri_date } = req.body;
    let { reference_no } = req.body;
    if (!purchasing_doc_no || !action_type) {
      return resSend(res, false, 200, "Please send purchasing_doc_no and action_type", null, null);
    }

    const isVendor = tokenData.user_type === USER_TYPE_VENDOR;
    const deptId = Number(tokenData.department_id);
    const isStaff = !isVendor && (deptId === RIC || deptId === DO || deptId === PURCHASE);
    if (!isVendor && !isStaff) {
      return resSend(
        res,
        false,
        200,
        "Only the Inspection department (RIC), Dealing Officer (DO), or the vendor can act on JRI.",
        null,
        null
      );
    }

    if (isVendor && action_type !== JRI_VENDOR_REPLY) {
      return resSend(res, false, 200, "Invalid action.", null, null);
    }
    if (isStaff && !JRI_RIC_ACTIONS.includes(action_type)) {
      return resSend(res, false, 200, "Invalid action.", null, null);
    }

    // Extract files from multer
    let primaryFile = null;
    let supportingFile = null;
    if (req.files) {
      if (Array.isArray(req.files)) {
        primaryFile = req.files.find((f) => f.fieldname === "file") || req.files[0] || null;
        supportingFile = req.files.find((f) => f.fieldname === "supporting_file") || null;
      } else {
        primaryFile = req.files.file?.[0] || null;
        supportingFile = req.files.supporting_file?.[0] || null;
      }
    } else if (req.file) {
      primaryFile = req.file;
    }

    if ((action_type === JRI_DOC_REQUEST || action_type === JRI_VENDOR_REPLY) && !String(remarks || "").trim()) {
      return resSend(res, false, 200, "Please enter remarks.", null, null);
    }
    if (action_type === JRI_SCHEDULED && !jri_date) {
      return resSend(res, false, 200, "Please select the JRI schedule date.", null, null);
    }
    if ((action_type === JRI_COMPLETED || action_type === JRI_VENDOR_REPLY) && !primaryFile) {
      return resSend(
        res,
        false,
        200,
        action_type === JRI_COMPLETED ? "Please upload the JRI document." : "Please upload the documents.",
        null,
        null
      );
    }

    client = await poolClient();
    const po = (
      await poolQuery({ client, query: `SELECT lifnr FROM ekko WHERE ebeln = $1`, values: [purchasing_doc_no] })
    )[0];
    if (!po) return resSend(res, false, 200, "PO not found.", null, null);

    if (reference_no) {
      const last = (
        await poolQuery({
          client,
          query: `SELECT action_type FROM ${JRI_INTIMATION} WHERE purchasing_doc_no = $1 AND reference_no = $2 ORDER BY created_at DESC, id DESC LIMIT 1`,
          values: [purchasing_doc_no, reference_no],
        })
      )[0];
      if (!last) return resSend(res, false, 200, "JRI reference not found.", null, null);
      if (last.action_type === JRI_COMPLETED) {
        return resSend(res, false, 200, "JRI is already completed for this reference.", null, null);
      }
    } else if (isVendor) {
      return resSend(res, false, 200, "Please choose the JRI request you are replying to.", null, null);
    } else {
      reference_no = create_reference_no("JRI", po.lifnr || "0000");
    }

    const row = {
      reference_no,
      purchasing_doc_no,
      vendor_code: po.lifnr,
      action_type,
      remarks: remarks || null,
      jri_date: action_type === JRI_SCHEDULED ? jri_date : null,
      ...(primaryFile ? { file_name: primaryFile.filename, file_path: primaryFile.path } : {}),
      ...(supportingFile
        ? { supporting_file_name: supportingFile.filename, supporting_file_path: supportingFile.path }
        : {}),
      updated_by: isVendor ? "VENDOR" : "HSL",
      created_at: getEpochTime(),
      created_by_id: tokenData.vendor_code,
    };
    const { q, val } = generateQuery(INSERT, JRI_INTIMATION, row);
    await poolQuery({ client, query: q, values: val });

    notifyPoUsers(JRI_MAIL, purchasing_doc_no, row, isVendor ? "do" : "vendor_and_do");
    return resSend(res, true, 200, `${action_type} saved.`, { reference_no }, null);
  } catch (error) {
    console.error("jri submit", error);
    return resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, null, null);
  } finally {
    if (client) client.release();
  }
};

/** GET /po/jri/list?poNo= */
const list = async (req, res) => {
  try {
    if (!req.query.poNo) return resSend(res, false, 400, "Please send poNo", null, "");
    const result = await query({
      query: `SELECT * FROM ${JRI_INTIMATION} WHERE purchasing_doc_no = $1 ORDER BY created_at DESC, id DESC`,
      values: [req.query.poNo],
    });
    resSend(res, true, 200, "JRI intimations fetched", result.rows, "");
  } catch (error) {
    console.error("jri list", error);
    resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, null, "");
  }
};

module.exports = { submit, list };
