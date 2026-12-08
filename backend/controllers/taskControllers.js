/* eslint-disable no-useless-catch */
const { poolClient, poolQuery } = require("../config/pgDbConfig");
const {
  STAFF,
  USER_TYPE_HSL_PURCHASE,
  USER_TYPE_HSL_FINANCE,
  QR_STATUS_REQUESTED,
  USER_TYPE_VENDOR,
  JRI_SCHEDULED,
  JRI_DOC_REQUEST,
  JRI_VENDOR_REPLY,
} = require("../lib/constant");
const { resSend } = require("../lib/resSend");
const {
  SUBMITTED,
  ASSIGNED,
  RETURN_TO_DO,
  FORWARD_TO_FINANCE,
  ACCEPTED,
  STATUS_DELEGATED,
  NOT_RECOMMEND,
  STATUS_RECOMMEND,
  REJECTED,
  BTN_STATUS_BANK,
  STATUS_RECEIVED,
  BTN_STATUS_DRETURN,
  BTN_STATUS_PROCESS,
  SUBMITTED_BY_DO,
  SUBMITTED_BY_CAUTHORITY,
  SUBMITTED_BY_VENDOR,
  STATUS_CANCEL_REQUESTED,
  STATUS_CANCELED,
} = require("../lib/status");
const Message = require("../utils/messages");
const { DRAWING, FINANCE, QAP, RIC, DO, PURCHASE } = require("../lib/depertmentMaster");
const { attachVendorType } = require("../utils/msmeUtils");
const { JRI_INTIMATION } = require("../lib/tableName");

const taskController = async (req, res) => {
  let client;
  try {
    client = await poolClient();
    const tokenData = { ...req.tokenData };
    let result = [];

    // call all task list functions
    const btnTaskList = await getBtnTaskData(client, tokenData);
    const drawingTaskList = await getDrawingTaskData(client, tokenData);
    const ilmsTaskList = await getIlmsTaskData(client, tokenData);
    const sdbgTaskList = await getSdbgTaskData(client, tokenData);
    const wdcTaskList = await getWdcTaskData(client, tokenData);
    const qapTaskList = await getQAPTaskData(client, tokenData);
    const nonPoBillTaskList = await getNonPoBillTaskData(client, tokenData);
    const dispatchTaskList = await getDispatchTaskData(client, tokenData);
    const jriTaskList = await getJriTaskData(client, tokenData);

    result = result.concat(btnTaskList);
    result = result.concat(drawingTaskList);
    result = result.concat(ilmsTaskList);
    result = result.concat(sdbgTaskList);
    result = result.concat(wdcTaskList);
    result = result.concat(qapTaskList);
    result = result.concat(nonPoBillTaskList);
    result = result.concat(dispatchTaskList);
    result = result.concat(jriTaskList);

    // MSME filter (?vendor_type=msme) + vendor_type tag for the MSME badge
    result = await attachVendorType(client, result, req.query.vendor_type);

    resSend(res, true, 200, Message.DATA_FETCH_SUCCESSFULL, result, null);
  } catch (error) {
    console.error("error", error.message, error.stack);
    resSend(res, false, 500, Message.SERVER_ERROR, null, null);
  } finally {
    if (client) {
      client.release();
    }
  }
};

const getSdbgTaskData = async (client, tokenData) => {
  try {
    let baseQuery = `WITH LastRows AS (
      SELECT 
        DISTINCT ON (reference_no) 
        reference_no, 
        reference_no as doc_no,
        status,
        assigned_to,
        assigned_to as action_on,
        created_by_id as action_by, 
        created_at, 
        purchasing_doc_no,
        'sdbg' as doc_type
      FROM sdbg
      ORDER BY reference_no, created_at DESC)
    SELECT LastRows.*, 
          ekko.ernam 
      FROM LastRows as LastRows
    LEFT JOIN ekko AS ekko ON(ekko.ebeln = LastRows.purchasing_doc_no)`;

    let conditionQuery = " WHERE 1 = 1 ";
    let values = [];
    let paramIndex = 1;

    const checkStatus = [ASSIGNED, SUBMITTED, FORWARD_TO_FINANCE, RETURN_TO_DO];
    const placeholders = checkStatus.map(() => `$${paramIndex++}`).join(", ");
    conditionQuery += ` AND status IN(${placeholders})`;
    values = [...values, ...checkStatus];

    if (tokenData.internal_role_id === STAFF || tokenData.department_id !== FINANCE) {
      conditionQuery += ` AND assigned_to = $${paramIndex++} `;
      values = [...values, tokenData.vendor_code];
    }

    baseQuery += conditionQuery;

    let result = await poolQuery({ client, query: baseQuery, values });

    if (result.length) {
      result = result.map((pos) => ({ ...pos, isDO: pos.ernam === tokenData?.vendor_code }));
    }
    return result;
  } catch (error) {
    throw error;
  }
};
const getDrawingTaskData = async (client, tokenData) => {
  try {
    let baseQuery = `WITH LastRows AS (
      SELECT 
        DISTINCT ON (reference_no) 
        reference_no, 
        reference_no as doc_no,
        status, 
        created_at,
        assign_to,
        created_by_id as action_by,
        purchasing_doc_no,
        'drawing' as doc_type
      FROM drawing
      ORDER BY reference_no, created_at DESC)
    SELECT LastRows.*, ekko.ernam
      FROM LastRows AS LastRows
      LEFT JOIN ekko ON ekko.ebeln = LastRows.purchasing_doc_no`;

    let conditionQuery = " WHERE 1 = 1 ";
    let value = [];
    let variableCount = 1;
    const checkStatus = [ASSIGNED, SUBMITTED];
    const placeholders = checkStatus.map(() => `$${variableCount++}`).join(", ");
    conditionQuery += ` AND status IN(${placeholders})`;
    value = [...value, ...checkStatus];

    const userParam = `$${variableCount++}`;
    if (Number(tokenData.department_id) === Number(DO)) {
      conditionQuery += ` AND (assign_to = ${userParam} OR ekko.ernam = ${userParam}) `;
    } else {
      conditionQuery += ` AND assign_to = ${userParam} `;
    }
    value.push(tokenData.vendor_code);

    baseQuery += conditionQuery;

    const result = await poolQuery({ client, query: baseQuery, values: value });
    return result.map((row) => ({
      ...row,
      isDO: String(row.ernam) === String(tokenData.vendor_code),
    }));
  } catch (error) {
    throw error;
  }
};
const getQAPTaskData = async (client, tokenData) => {
  try {
    let baseQuery = `WITH LastRows AS (
      SELECT 
        DISTINCT ON (reference_no) 
        reference_no, 
        reference_no as doc_no,
        status, 
        created_at,
        assigned_to,
        assigned_to as action_on,
        created_by_id as action_by,
        purchasing_doc_no,
        'qap' as doc_type
      FROM qap_submission
      ORDER BY reference_no, created_at DESC)
    SELECT LastRows.*, ekko.ernam
      FROM LastRows AS LastRows
      LEFT JOIN ekko ON ekko.ebeln = LastRows.purchasing_doc_no`;

    let conditionQuery = " WHERE 1 = 1 ";
    let value = [];
    let variableCount = 1;

    const checkStatus = [ASSIGNED, SUBMITTED, ACCEPTED];
    const placeholders = checkStatus.map(() => `$${variableCount++}`).join(", ");
    conditionQuery += ` AND status IN(${placeholders})`;
    value = [...value, ...checkStatus];

    const userParam = `$${variableCount++}`;
    if (Number(tokenData.department_id) === Number(DO)) {
      conditionQuery += ` AND (assigned_to = ${userParam} OR ekko.ernam = ${userParam}) `;
    } else {
      conditionQuery += ` AND assigned_to = ${userParam} `;
    }
    value.push(tokenData.vendor_code);

    baseQuery += conditionQuery;

    const result = await poolQuery({ client, query: baseQuery, values: value });
    return result.map((row) => ({
      ...row,
      isDO: String(row.ernam) === String(tokenData.vendor_code),
    }));
  } catch (error) {
    throw error;
  }
};
const getIlmsTaskData = async (client, tokenData) => {
  try {
    const values = [SUBMITTED, tokenData.vendor_code];

    const query = `
      WITH LastRows AS (
        SELECT DISTINCT ON (purchasing_doc_no, reference_no)
          id,
          reference_no,
          reference_no AS doc_no,
          status,
          created_at,
          action_on,
          action_by,
          action_to,
          purchasing_doc_no,
          vendor_code,
          'ilms' AS doc_type
        FROM ilms
        ORDER BY
          purchasing_doc_no,
          reference_no,
          created_at DESC,
          id DESC
      )

      SELECT *
      FROM LastRows
      WHERE status = $1
        AND TRIM(action_to::text) = TRIM($2::text)
      ORDER BY created_at DESC
    `;

    const result = await poolQuery({
      client,
      query,
      values,
    });

    console.log("ILMS MY TASK:", result.length);
    console.log("DO CODE:", tokenData.vendor_code);

    return result;
  } catch (error) {
    console.error("getIlmsTaskData ERROR:", error);
    throw error;
  }
};

const getWdcTaskData = async (client, tokenData) => {
  try {
    let values = [];
    let paramIndex = 1;
    let conditionQuery = " WHERE 1 = 1 ";

    const statusList = [SUBMITTED, STATUS_DELEGATED, NOT_RECOMMEND, STATUS_RECOMMEND, REJECTED, STATUS_CANCEL_REQUESTED, STATUS_CANCELED];

    let baseQuery = `
      WITH LastRows AS (
        SELECT DISTINCT ON (reference_no)
          reference_no AS doc_no,
          reference_no,
          status,
          created_at,
          action_on,
          action_by,
          purchasing_doc_no,
          action_type AS doc_type
        FROM wdc
        ORDER BY reference_no, created_at DESC
      )
      SELECT * FROM LastRows as LastRows`;

    conditionQuery += ` AND status IN (${statusList.map(() => `$${paramIndex++}`).join(", ")})`;
    values = [...values, ...statusList];
    conditionQuery += ` AND action_on = $${paramIndex++}`;
    values.push(tokenData.vendor_code);

    baseQuery += conditionQuery;

    let result = await poolQuery({ client, query: baseQuery, values });
    if (result.length) {
      result = result.map((items) => ({
        ...items,
        doc_type: items.doc_type ? items.doc_type.toLowerCase() : items.doc_type,
      }));
    }
    return result;
  } catch (error) {
    console.error("Error in getWdcTaskData:", error);
    throw error;
  }
};

const getBtnTaskData = async (client, tokenData) => {
  try {
    const statusList = [
      BTN_STATUS_BANK,
      STATUS_RECEIVED,
      BTN_STATUS_DRETURN,
      BTN_STATUS_PROCESS,
      FORWARD_TO_FINANCE,
      SUBMITTED_BY_DO,
      SUBMITTED_BY_CAUTHORITY,
      SUBMITTED_BY_VENDOR,
      RETURN_TO_DO, // returned by Finance with observations -> back with the DO
      STATUS_RECOMMEND,
      NOT_RECOMMEND,
      STATUS_DELEGATED,
    ];
    let values = [];
    let paramIndex = 1;
    let conditionQuery = " WHERE 1 = 1 ";

    let baseQuery = `WITH LastRows AS (
      SELECT DISTINCT ON (btn_num)
          btn_num,
          btn_num as doc_no, 
          purchasing_doc_no, 
          created_at, 
          status,
          'btn' as doc_type,
          assign_by,
          assign_to,
          assign_by as action_by
      FROM btn_list
      ORDER BY btn_num, created_at DESC
  )
  SELECT LastRows.*,
    ekko.ernam
  FROM LastRows as LastRows
    LEFT JOIN ekko AS ekko ON(ekko.ebeln = LastRows.purchasing_doc_no)`;

    values = [...values, ...statusList];
    conditionQuery += ` AND status IN (${statusList.map(() => `$${paramIndex++}`).join(", ")})`;
    conditionQuery += ` AND assign_to = $${paramIndex++}`;
    values.push(tokenData.vendor_code);

    baseQuery += conditionQuery;

    let result = await poolQuery({ client, query: baseQuery, values });

    if (result.length) {
      result = result.map((pos) => ({ ...pos, isDO: pos.ernam === tokenData?.vendor_code }));
    }
    return result;
  } catch (error) {
    throw error;
  }
};

const getNonPoBillTaskData = async (client, tokenData) => {
  try {
    const userCode = tokenData.vendor_code;
    const departmentId = Number(tokenData.department_id);
    const internalRoleId = Number(tokenData.internal_role_id);

    let condition = "";
    let values = [userCode];

    // Commercial Officer
    if (departmentId === Number(USER_TYPE_HSL_PURCHASE)) {
      condition = `
        AND status = 'SUBMITTED'
        AND action_to = $1
      `;
    }
    // Finance Officer
    else if (departmentId === Number(USER_TYPE_HSL_FINANCE)) {
      // Finance Main Officer
      if (internalRoleId === 1) {
        condition = `
          AND (
            (
              status = 'FORWARDED_TO_FINANCE'
              AND action_to = $1
            )
            OR
            (
              status = 'ASSIGNED_TO_FINANCE'
              AND assigned_from = $1
            )
          )
        `;
      }
      // Lower Finance Officer
      else {
        condition = `
          AND status = 'ASSIGNED_TO_FINANCE'
          AND assigned_to = $1
        `;
      }
    } else {
      return [];
    }

    const query = `
      WITH LastRows AS (
        SELECT DISTINCT ON (reference_no)
          id,
          reference_no,
          reference_no AS doc_no,
          vendor_code,
          file_name,
          file_path,
          status,
          action_type,
          action_by,
          action_to,
          action_on,
          assigned_from,
          assigned_to,
          is_assign,
          remarks,
          created_at,
          'nonpo' AS doc_type
        FROM non_po_bills
        ORDER BY reference_no, id DESC
      )

      SELECT *
      FROM LastRows
      WHERE 1 = 1
      ${condition}
      ORDER BY id DESC
    `;

    const result = await poolQuery({
      client,
      query,
      values,
    });

    return result;
  } catch (error) {
    console.error("getNonPoBillTaskData ERROR:", error);
    throw error;
  }
};

/**
 * Dispatch documents waiting for an HSL reply:
 *   icl                - Inspection Call Letter uploaded by the vendor -> PO's Dealing Officer
 *   dispatch clearance - Dispatch Clearance uploaded by the vendor   -> selected Design Officer and PO's Dealing Officer
 *   qr                 - QR / Bar code request (status REQUESTED)     -> PO's Dealing Officer
 * ICL / Dispatch Clearance stay pending while the latest row of the PO is the vendor's.
 */
const getDispatchTaskData = async (client, tokenData) => {
  const query = `
    WITH icl AS (
      SELECT DISTINCT ON (purchasing_doc_no) * FROM inspection_call_letter
       ORDER BY purchasing_doc_no, created_at DESC, id DESC
    ), dc AS (
      SELECT DISTINCT ON (purchasing_doc_no) * FROM inspection_release_note
       ORDER BY purchasing_doc_no, created_at DESC, id DESC
    ), qr AS (
      SELECT DISTINCT ON (reference_no) * FROM dispatch_qr
       ORDER BY reference_no, created_at DESC, id DESC
    )
    SELECT icl.action_type AS doc_no, icl.purchasing_doc_no, icl.created_at, $2 AS status,
           icl.created_by_id AS action_by, 'icl' AS doc_type, true AS "isDO"
      FROM icl JOIN ekko ON ekko.ebeln = icl.purchasing_doc_no
     WHERE icl.updated_by = 'VENDOR' AND ekko.ernam = $1
    UNION ALL
    SELECT dc.action_type, dc.purchasing_doc_no, dc.created_at, $2,
           dc.created_by_id, 'dispatch clearance', ekko.ernam = $1
      FROM dc LEFT JOIN ekko ON ekko.ebeln = dc.purchasing_doc_no
     WHERE dc.updated_by = 'VENDOR'
       AND (dc.action_to = $1 OR ekko.ernam = $1)
    UNION ALL
    SELECT qr.reference_no, qr.purchasing_doc_no, qr.created_at, qr.status,
           qr.created_by_id, 'qr', true
      FROM qr JOIN ekko ON ekko.ebeln = qr.purchasing_doc_no
     WHERE qr.status = $3 AND ekko.ernam = $1`;
  return poolQuery({ client, query, values: [tokenData.vendor_code, SUBMITTED, QR_STATUS_REQUESTED] });
};

const getJriTaskData = async (client, tokenData) => {
  try {
    let baseQuery = `WITH LastRows AS (
      SELECT 
        DISTINCT ON (reference_no) 
        id,
        reference_no, 
        reference_no as doc_no,
        action_type as status, 
        created_at,
        created_by_id as action_by,
        created_by_id as assign_by,
        vendor_code,
        purchasing_doc_no,
        'jri' as doc_type
      FROM ${JRI_INTIMATION}
      ORDER BY reference_no, created_at DESC, id DESC)
    SELECT LastRows.*, ekko.ernam 
    FROM LastRows
    LEFT JOIN ekko ON ekko.ebeln = LastRows.purchasing_doc_no`;

    let conditionQuery = " WHERE 1 = 1 ";
    let values = [];
    let paramIndex = 1;

    const isVendor = tokenData.user_type === USER_TYPE_VENDOR || tokenData.user_type === 1;
    const deptId = Number(tokenData.department_id);
    const isInspection = !isVendor && deptId === RIC;
    const isDO = !isVendor && (deptId === DO || deptId === PURCHASE);

    if (isVendor) {
      // Vendor sees requests where JRI is scheduled / document request waiting for vendor reply
      conditionQuery += ` AND LastRows.vendor_code = $${paramIndex++} AND LastRows.status IN ($${paramIndex++}, $${paramIndex++})`;
      values.push(tokenData.vendor_code, JRI_SCHEDULED, JRI_DOC_REQUEST);
    } else if (isInspection) {
      // Inspection department sees tasks where Vendor submitted documents (waiting for report/action)
      conditionQuery += ` AND LastRows.status = $${paramIndex++}`;
      values.push(JRI_VENDOR_REPLY);
    } else if (isDO) {
      // Dealing officer sees tasks for their assigned POs or initiated by them
      conditionQuery += ` AND (ekko.ernam = $${paramIndex++} OR LastRows.action_by = $${paramIndex++}) AND LastRows.status = $${paramIndex++}`;
      values.push(tokenData.vendor_code, tokenData.vendor_code, JRI_VENDOR_REPLY);
    } else {
      return [];
    }

    baseQuery += conditionQuery + " ORDER BY created_at DESC";

    let result = await poolQuery({ client, query: baseQuery, values });
    if (result && result.length) {
      result = result.map((pos) => ({
        ...pos,
        isDO: pos.ernam === tokenData?.vendor_code,
      }));
    }
    return result || [];
  } catch (error) {
    console.error("Error in getJriTaskData:", error);
    return [];
  }
};

module.exports = { taskController };
