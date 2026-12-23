const { drawingPayload, setActualSubmissionDate, create_reference_no } = require("../../services/po.services");

const { resSend } = require("../../lib/resSend");
const { getQuery, poolClient, poolQuery } = require("../../config/pgDbConfig");
const { generateQuery, getEpochTime } = require("../../lib/utils");
const { INSERT, ASSIGNER, USER_TYPE_VENDOR, USER_TYPE_HSL_DRAWING, STAFF, MID_DRAWING } = require("../../lib/constant");
const { DRAWING } = require("../../lib/tableName");
const { SUBMITTED, ACKNOWLEDGED, APPROVED, REJECTED, ASSIGNED,ACCEPTED } = require("../../lib/status");
const Message = require("../../utils/messages");

const { DRAWING_UPLOAD_TO_CDO, DRAWING_ACKNOWLEDGE_RECEIPT, DRAWING_ASSIGN, DRAWING_REJECT } = require("../../lib/event");
const { getUserDetailsQuery } = require("../../utils/mailFunc");
const { sendMail } = require("../../services/mail.services");
const { getLastAssignee, getAssigneeList, checkIsAssigned, getFristRow, checkIsApprovedRejected, checkPoType } = require("../../services/lastassignee.servces");
const { isDealingOfficer } = require("../../services/onBehalf.services");
const { DRAWING_ACTIONS, DRAWING_REVISED, DRAWING_3D_MODEL } = require("../../lib/docActionTypes");
const { FILE_GROUPS, extOf, typeLabel } = require("../../lib/docUpload");
const { unlink } = require("fs");

// Vendor upload rules: action type from the list; a revised drawing goes against an existing reference and is
// required after ACCEPTED (with observations) / REJECTED; 3D models are STP / IGS, drawings PDF / AutoCAD.
const drawingSubmitError = (payload, file, latestStatus) => {
  const action = payload.actionType;
  if (!DRAWING_ACTIONS.includes(action)) return "Please choose a valid Action Type.";
  const isRevision = [ACCEPTED, REJECTED].includes(latestStatus);
  if (action === DRAWING_REVISED && !payload.reference_no) return "Revised drawings can be submitted only against an existing reference no.";
  if (isRevision && action !== DRAWING_REVISED) return `Please choose "${DRAWING_REVISED}" to submit the revised drawing.`;
  if ((!payload.reference_no || isRevision) && !file) return "Please upload the drawing file.";
  if (file) {
    const allowed = action === DRAWING_3D_MODEL ? FILE_GROUPS.MODEL_3D : [...FILE_GROUPS.PDF, ...FILE_GROUPS.CAD];
    if (!allowed.includes(extOf(file.originalname))) return `${action}: only ${typeLabel(allowed)} files are allowed.`;
  }
  return null;
};

// true = no action allowed on this reference.
// APPROVED / ACKNOWLEDGED closes the reference for everyone. After REJECTED the vendor may upload again,
// while the officer has to wait for that new upload.
const isDrawingRefBlocked = async (purchasing_doc_no, reference_no, forVendor = false) => {
  const rows = await getQuery({
    query: `SELECT status FROM ${DRAWING} WHERE purchasing_doc_no = $1 AND reference_no = $2 ORDER BY created_at DESC`,
    values: [purchasing_doc_no, reference_no],
  });
  if (rows.some((r) => r.status === APPROVED || r.status === ACKNOWLEDGED)) return true;
  return !forVendor && rows[0]?.status === REJECTED;
};

const submitDrawing = async (req, res) => {
  let client;
  try {
    client = await poolClient();
    const tokenData = { ...req.tokenData };

    // Handle Image Upload
    let fileData = {};
    if (req.file) {
      fileData = {
        fileName: req.file.filename,
        filePath: req.file.path,
      };
    }

    const payload = { ...req.body, ...fileData, created_at: getEpochTime() };

    if (!payload.purchasing_doc_no || !payload.status) {
      return resSend(res, false, 400, "Please send valid payload", null, null);
    }

    if (tokenData.user_type != USER_TYPE_VENDOR && tokenData.department_id != USER_TYPE_HSL_DRAWING) {
      return resSend(res, true, 200, "please login as Valid user!", null, null);
    }

    const poType = await checkPoType(payload.purchasing_doc_no);

    const star = `vendor_code,actiontype`;
    const action_type_with_vendor_code = await getFristRow(DRAWING, star, payload.purchasing_doc_no);

    if (poType === "MATERIAL" && tokenData.user_type != USER_TYPE_VENDOR) {
      if (await isDrawingRefBlocked(payload.purchasing_doc_no, payload.reference_no)) {
        return resSend(res, false, 200, `You can't take any action against this reference no.`, null, null);
      }
    }

    if (poType === "MATERIAL" && tokenData.user_type != USER_TYPE_VENDOR && tokenData.internal_role_id == ASSIGNER && payload.status == ASSIGNED) {
      if (!payload.assign_to || payload.assign_to == "") {
        return resSend(res, false, 200, "please send assign_to.", payload, null);
      }
      payload.vendor_code = action_type_with_vendor_code.vendor_code;
      payload.actiontype = action_type_with_vendor_code.actiontype;
      payload.updated_by = `HSL`;
      payload.last_assigned = 1;
      payload.created_by_id = tokenData.vendor_code;
      payload.assign_from = tokenData.vendor_code;
      payload.reference_no = `DRAWING ${ASSIGNED}`;

      let insertObj;
      insertObj = drawingPayload(payload, payload.status);

      const update_assign_to = `UPDATE ${DRAWING} SET last_assigned = 0 WHERE purchasing_doc_no = $1`;
      await poolQuery({
        client,
        query: update_assign_to,
        values: [payload.purchasing_doc_no],
      });

      const { q, val } = generateQuery(INSERT, DRAWING, insertObj);
      await poolQuery({ client, query: q, values: val });

      if (payload.assign_to && payload.status == ASSIGNED) {
        handelMail(tokenData, payload);
      }
      return resSend(res, true, 200, `The DRAWING is ASSIGNED successfully.`, null, null);
    }

    if (poType === "MATERIAL" && tokenData.user_type != USER_TYPE_VENDOR && tokenData.internal_role_id == STAFF) {
      if (payload.status != APPROVED && payload.status != REJECTED) {
        return resSend(res, true, 200, "Staff can only APPROVED or rejected.", null, null);
      }
      if (!payload.reference_no) {
        return resSend(res, true, 200, "Please send valid reference_no.", null, null);
      }
      const assign = `assign_to`;
      let checkAssig = await checkIsAssigned(DRAWING, payload.purchasing_doc_no, tokenData.vendor_code, assign);

      if (checkAssig != 1) {
        return resSend(res, false, 200, "This PO is not assigned to you!", null, null);
      }

      payload.vendor_code = action_type_with_vendor_code.vendor_code;
      payload.actiontype = action_type_with_vendor_code.actiontype;
      payload.updated_by = `HSL`;
      payload.last_assigned = 0;
      payload.created_by_id = tokenData.vendor_code;

      if (payload.file) {
        delete payload.file;
      }
      if (payload.mailSendTo) {
        delete payload.mailSendTo;
      }

      let insertObj;
      insertObj = drawingPayload(payload, payload.status);

      const { q, val } = generateQuery(INSERT, DRAWING, insertObj);
      const response = await poolQuery({ client, query: q, values: val });
      if (response) {
        if (payload.status === APPROVED) {
          // CDO APPROVED DRAWING . .

          await setActualSubmissionDate(payload, MID_DRAWING, tokenData, SUBMITTED);
        }

        handelMail(tokenData, payload);
        return resSend(res, true, 200, `Drawing is ${payload.status}`, response, null);
      }
    }

    if (poType === "SERVICE" && tokenData.user_type == USER_TYPE_VENDOR) {
      return resSend(res, false, 200, "This is service PO.Vendor can`t do any activity.", null, null);
    }

    if (poType === "MATERIAL" && tokenData.department_id == USER_TYPE_HSL_DRAWING && (!payload.reference_no || payload.reference_no == "")) {
      return resSend(res, false, 200, "Please send valid reference_no.", null, null);
    }

    if (tokenData.user_type === USER_TYPE_VENDOR) {
      if (payload.status == APPROVED || payload.status == REJECTED) {
        return resSend(res, true, 200, `vendor can not ${payload.status}!`, null, null);
      }
      const Query = `SELECT COUNT(EBELN) AS po_count from ekko WHERE EBELN = $1 AND LIFNR = $2`;

      const poArr = await poolQuery({
        client,
        query: Query,
        values: [payload.purchasing_doc_no, tokenData.vendor_code],
      });
      if (poArr[0].po_count == 0) {
        return resSend(res, false, 200, "you are not authorised.", null, null);
      }

      // Vendor uploads again under an existing reference: it must be this vendor's own drawing reference and still open.
      if (payload.reference_no) {
        const own = await getQuery({
          query: `SELECT COUNT(*) AS count_val FROM ${DRAWING} WHERE purchasing_doc_no = $1 AND reference_no = $2 AND vendor_code = $3 AND reference_no NOT LIKE 'DRAWING %'`,
          values: [payload.purchasing_doc_no, payload.reference_no, tokenData.vendor_code],
        });
        if (!Number(own?.[0]?.count_val)) {
          return resSend(res, false, 200, Message.PLEASE_SEND_VALID_REF_NO, null, null);
        }
        if (await isDrawingRefBlocked(payload.purchasing_doc_no, payload.reference_no, true)) {
          return resSend(res, false, 200, Message.YOU_CANT_TAKE_ACTION_AGAINST_REF_NO, null, null);
        }
      }
    }
    payload.vendor_code = tokenData.vendor_code;

    payload.updated_by = tokenData.user_type === USER_TYPE_VENDOR ? "VENDOR" : "HSL";

    payload.created_by_id = tokenData.vendor_code;
    if (!payload.reference_no) {
      payload.reference_no = create_reference_no("DW", tokenData.vendor_code);
    }

    let insertObj;

    insertObj = drawingPayload(payload, payload.status);

    const { q, val } = generateQuery(INSERT, DRAWING, insertObj);
    const response = await poolQuery({ client, query: q, values: val });

    if (payload.status === APPROVED) {
      // CDO APPROVED DRAWING . .

      await setActualSubmissionDate(payload, MID_DRAWING, tokenData, SUBMITTED);
    }

    handelMail(tokenData, payload);

    if (response) {
      resSend(res, true, 200, `Drawing ${payload.status}`, response[0], null);
    } else {
      resSend(res, false, 400, "No data inserted", null, null);
    }
  } catch (error) {
    console.error("Drawing submission api", error);

    return resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, null);
  } finally {
    client.release();
  }
};

const list = async (req, res) => {
  try {
    if (!req.query.poNo) {
      return resSend(res, false, 400, "Please send po number", null, null);
    }

    const query = `
      SELECT
        d.*,
        COALESCE(emp_by.cname, ven_by.name) AS action_by_name,
        COALESCE(emp_to.cname, ven_to.name) AS action_to_name
      FROM ${DRAWING} d

      LEFT JOIN pa0002 emp_by
        ON TRIM(emp_by.pernr::text) = TRIM(d.action_by::text)

      LEFT JOIN lfa1 ven_by
        ON TRIM(ven_by.lifnr::text) = TRIM(d.action_by::text)

      LEFT JOIN pa0002 emp_to
        ON TRIM(emp_to.pernr::text) = TRIM(d.action_to::text)

      LEFT JOIN lfa1 ven_to
        ON TRIM(ven_to.lifnr::text) = TRIM(d.action_to::text)

      WHERE d.purchasing_doc_no = $1
      ORDER BY d.id ASC
    `;

    const result = await getQuery({
      query,
      values: [req.query.poNo],
    });

    return resSend(
      res,
      true,
      200,
      Message.DATA_FETCH_SUCCESSFULL,
      result,
      null
    );
  } catch (err) {
    console.error("Drawing data not fetched", err);
    return resSend(
      res,
      false,
      500,
      Message.SOMTHING_WENT_WRONG,
      null,
      null
    );
  }
};

const assigneeList = async (req, res) => {

  console.log("assigned list api called");
  try {
    const dept_id = USER_TYPE_HSL_DRAWING;
    const internal_role_id = 2;
    let result = await getAssigneeList(dept_id, internal_role_id);
    resSend(res, true, 200, "DRAWING assigneeList fetch successfully!", result, null);
  } catch (error) {
    console.error("Error executing the query:", error);
    resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, null, null);
  }
};

const getCurrentAssignee = async (req, res) => {
  try {
    if (!req.query.poNo) {
      return resSend(res, true, 200, "Please send PO Number.", null, null);
    }
    const assign = `assign_to`;
    let result = await getLastAssignee(DRAWING, req.query.poNo, assign);

    if (result.length > 0) {
      resSend(res, true, 200, "assigne fetched successfully", result[0], null);
    } else {
      resSend(res, true, 200, "no record found", "not assigend.", null);
    }
  } catch (error) {
    console.error("Error executing the query:", error.message);
    resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, null, null);
  }
};

async function handelMail(tokenData, payload) {
  try {
    let emailUserDetailsQuery;
    let emailUserDetails;
    let dataObj = payload;

    if (payload.status === SUBMITTED && tokenData.user_type === USER_TYPE_VENDOR) {
      emailUserDetailsQuery = getUserDetailsQuery("cdo_and_do", "$1");
      emailUserDetails = await getQuery({
        query: emailUserDetailsQuery,
        values: [dataObj.purchasing_doc_no],
      });
      dataObj = { ...dataObj };
      await sendMail(DRAWING_UPLOAD_TO_CDO, dataObj, { users: emailUserDetails }, DRAWING_UPLOAD_TO_CDO);
    }

    if (payload.status === APPROVED) {
      emailUserDetailsQuery = getUserDetailsQuery("vendor_by_po", "$1");
      emailUserDetails = await getQuery({
        query: emailUserDetailsQuery,
        values: [dataObj.purchasing_doc_no],
      });
      dataObj = { ...dataObj };
      await sendMail(DRAWING_ACKNOWLEDGE_RECEIPT, dataObj, { users: emailUserDetails }, DRAWING_ACKNOWLEDGE_RECEIPT);
    }
    if (payload.status === ACKNOWLEDGED) {
      emailUserDetailsQuery = getUserDetailsQuery("vendor_by_po", "$1");
      emailUserDetails = await getQuery({
        query: emailUserDetailsQuery,
        values: [dataObj.purchasing_doc_no],
      });
      dataObj = { ...dataObj };
      await sendMail(DRAWING_ACKNOWLEDGE_RECEIPT, dataObj, { users: emailUserDetails }, DRAWING_ACKNOWLEDGE_RECEIPT);
    }
    if (payload.status === REJECTED) {
      emailUserDetailsQuery = getUserDetailsQuery("vendor_by_po", "$1");
      emailUserDetails = await getQuery({
        query: emailUserDetailsQuery,
        values: [dataObj.purchasing_doc_no],
      });
      dataObj = { ...dataObj };
      await sendMail(DRAWING_REJECT, dataObj, { users: emailUserDetails }, DRAWING_REJECT);
    }
    if (payload.status === ASSIGNED) {
      emailUserDetailsQuery = getUserDetailsQuery("drawing_assingee", "$1");
      emailUserDetails = await getQuery({
        query: emailUserDetailsQuery,
        values: [dataObj.assign_to],
      });
      dataObj = { ...dataObj };
      await sendMail(DRAWING_ASSIGN, dataObj, { users: emailUserDetails }, DRAWING_ASSIGN);
    }
  } catch (error) {
    console.error("handelMail drawing", error.toString(), error.stack);
  }
}

const submitDrawingFn = async (req, res) => {
  let client;
  try {
    const tokenData = { ...req.tokenData };

    // Handle Image Upload
    let fileData = {};
    if (req.file) {
      fileData = {
        fileName: req.file.filename,
        filePath: req.file.path,
      };
    }

    let supportingDoc = [];

    if (req.body.supporting_doc) {
      try {
        supportingDoc =
          typeof req.body.supporting_doc === "string"
            ? JSON.parse(req.body.supporting_doc)
            : req.body.supporting_doc;
      } catch (error) {
        return resSend(res, false, 400, "Invalid supporting document format", null, null);
      }
    }

    let payload = {
      ...req.body,
      ...fileData,
      supporting_doc: JSON.stringify(supportingDoc),
      created_at: getEpochTime(),
    };


    if (!payload.purchasing_doc_no) {
      return resSend(res, false, 400, Message.MANDATORY_INPUTS_REQUIRED, null, null);
    }

    if (tokenData.user_type != USER_TYPE_VENDOR && tokenData.department_id != USER_TYPE_HSL_DRAWING) {
      return resSend(res, true, 200, Message.LOGIN_AS_VALID_USER, null, null);
    }

    // Vendor uploads again under an existing reference (per-reference ACTION button).
    // It must be this vendor's own drawing reference and still open (not APPROVED / ACKNOWLEDGED).
    let existingReferenceNo = null;
    if (tokenData.user_type == USER_TYPE_VENDOR && payload.reference_no) {
      const refRows = await getQuery({
        query: `SELECT status, assign_to FROM ${DRAWING} WHERE purchasing_doc_no = $1 AND reference_no = $2 AND vendor_code = $3 AND reference_no NOT LIKE 'DRAWING %' ORDER BY created_at DESC`,
        values: [payload.purchasing_doc_no, payload.reference_no, tokenData.vendor_code],
      });
      if (!refRows.length) {
        return resSend(res, false, 200, Message.PLEASE_SEND_VALID_REF_NO, null, null);
      }
      if (await isDrawingRefBlocked(payload.purchasing_doc_no, payload.reference_no, true)) {
        return resSend(res, false, 200, Message.YOU_CANT_TAKE_ACTION_AGAINST_REF_NO, null, null);
      }
      existingReferenceNo = payload.reference_no;
      // the officer stays the one of the last submission
      payload.assign_to = refRows.find((r) => r.status === SUBMITTED && r.assign_to)?.assign_to || payload.assign_to;
    }

    if (tokenData.user_type == USER_TYPE_VENDOR) {
      const latestStatus = existingReferenceNo ? (await getQuery({
        query: `SELECT status FROM ${DRAWING} WHERE purchasing_doc_no = $1 AND reference_no = $2 ORDER BY created_at DESC, id DESC LIMIT 1`,
        values: [payload.purchasing_doc_no, existingReferenceNo],
      }))[0]?.status : null;
      const err = drawingSubmitError(payload, req.file, latestStatus);
      if (err) {
        if (req.file) unlink(req.file.path, () => {});
        return resSend(res, false, 400, err, null, null);
      }
    }

    // a new reference needs an officer; file is optional on the backend as before
    if (!payload.assign_to) {
      return resSend(res, false, 400, Message.MANDATORY_INPUTS_REQUIRED, null, null);
    }

    const poType = await checkPoType(payload.purchasing_doc_no);

    if (poType === "SERVICE" && tokenData.user_type == USER_TYPE_VENDOR) {
      return resSend(res, false, 200, "This is service PO. Vendor can`t do submit drawing", null, null);
    }

    if (poType === "MATERIAL" && tokenData.department_id == USER_TYPE_HSL_DRAWING) {
      return resSend(res, false, 200, "This is material PO. HSL officer can`t do submit drawing.", null, null);
    }

    payload.vendor_code = tokenData.vendor_code;
    payload.assign_from = tokenData.vendor_code;
    payload.updated_by = tokenData.user_type === USER_TYPE_VENDOR ? "VENDOR" : "HSL";
    payload.created_by_id = tokenData.vendor_code;
    payload.reference_no = existingReferenceNo || (await create_reference_no("DW", tokenData.vendor_code));
    payload.action_by = tokenData.vendor_code;
    payload.action_to = payload.assign_to;
    payload.action_on = getEpochTime();

    const insertObj = drawingPayload(payload, SUBMITTED);
    const { q, val } = generateQuery(INSERT, DRAWING, insertObj);
    client = await poolClient();
    await poolQuery({ client, query: q, values: val });

    handelMail(tokenData, payload);

    resSend(res, true, 200, `Drawing ${payload.status}`, {}, null);
  } catch (error) {
    console.error("Drawing submission api", error);
    resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, null, null);
  } finally {
    if (client) client.release();
  }
};

const updateDrawingFn = async (req, res) => {
  let client;
  try {
    const tokenData = req.tokenData;
    const payload = req.body;

    const allowStatus = [ACCEPTED, APPROVED, REJECTED];
    if (!payload.purchasing_doc_no || !payload.status || !payload.reference_no || !allowStatus.includes(payload.status)) {
      return resSend(res, false, 400, Message.PLEASE_SEND_VALID_PAYLOAD, null, null);
    }
    client = await poolClient();
    // Design department officers and the PO's Dealing Officer can reply
    if (tokenData.department_id != USER_TYPE_HSL_DRAWING && !(await isDealingOfficer(client, payload.purchasing_doc_no, tokenData.vendor_code))) {
      return resSend(res, false, 200, "Only the Design department or the Dealing Officer can process it.", null, null);
    }
    await client.query("BEGIN");
    const lastDrawingData = await poolQuery({
      client,
      query: "SELECT * FROM drawing WHERE reference_no = $1 AND status = $2 ORDER BY created_at DESC",
      values: [payload.reference_no, SUBMITTED],
    });

    if (!lastDrawingData.length) {
      return resSend(res, false, 200, Message.NO_DATA_FOUND, null, null);
    }

    if (await isDrawingRefBlocked(payload.purchasing_doc_no, payload.reference_no)) {
      return resSend(res, false, 200, Message.YOU_CANT_TAKE_ACTION_AGAINST_REF_NO, null, null);
    }

    const actionTime = getEpochTime();

    let actionTo = null;

    if (payload.status === ACCEPTED) {
      // Get the vendor who originally submitted this drawing
      const vendorResult = await poolQuery({
        client,
        query: `
          SELECT vendor_code
          FROM drawing
          WHERE purchasing_doc_no = $1
            AND reference_no = $2
            AND status = $3
          ORDER BY created_at ASC
          LIMIT 1
        `,
        values: [
          payload.purchasing_doc_no,
          payload.reference_no,
          SUBMITTED,
        ],
      });

      actionTo = vendorResult[0]?.vendor_code || null;
    }

    const updatedPayload = {
      ...lastDrawingData[0],
      remarks: payload.remarks,
      last_assigned: 1,
      updated_by: `HSL`,
      created_by_id: tokenData.vendor_code,
      assign_from: tokenData.vendor_code,
      created_at: getEpochTime(),
      action_by: tokenData.vendor_code,
      action_to: actionTo,
      action_on: getEpochTime(),
    };

    let insertObj = drawingPayload(updatedPayload, payload.status);
    const { q, val } = generateQuery(INSERT, DRAWING, insertObj);
    const response = await poolQuery({ client, query: q, values: val });

    if ([ACCEPTED, APPROVED].includes(payload.status)) {
      payload.created_at = getEpochTime();
      await setActualSubmissionDate(payload, MID_DRAWING, tokenData, SUBMITTED);
    }

    await client.query("COMMIT");

    handelMail(tokenData, payload);
    resSend(res, true, 200, `Drawing is ${payload.status}`, response, null);
  } catch (error) {
      console.error("Drawing update ERROR:", error.message);
  console.error("STACK:", error.stack);

  if (client) {
    await client.query("ROLLBACK");
  }

  return resSend(
    res,
    false,
    500,
    error.message,
    null,
    null
  );
    if (client) await client.query("ROLLBACK");
    resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, null, null);
  } finally {
    if (client) client.release();
  }
};

module.exports = { submitDrawing, list, assigneeList, getCurrentAssignee, updateDrawingFn, submitDrawingFn };