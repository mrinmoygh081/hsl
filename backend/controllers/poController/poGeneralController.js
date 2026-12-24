/* eslint-disable no-undef */
const { resSend } = require("../../lib/resSend");
const { EKPO } = require("../../lib/tableName");
const {
  USER_TYPE_VENDOR,
  USER_TYPE_HSL_QAP,
  ASSIGNER,
  STAFF,
  USER_TYPE_HSL_FINANCE,
  USER_TYPE_HSL_PURCHASE,
  USER_TYPE_PPNC_DEPARTMENT,
  USER_TYPE_HSL_DRAWING,
  USER_TYPE_HSL_CONTRACT_CELL,
  PO_LINE_ITEM_DELETE_FLAG,
} = require("../../lib/constant");

const fileDetails = require("../../lib/filePath");
const path = require("path");
const { getActualAndCurrentDetails, poDataModify2, setMileStoneActivity } = require("../../services/po.services");
const { currentStageHandleForAllActivity } = require("../../services/currentStage");
const { STORE, RIC } = require("../../lib/depertmentMaster");
const { getQuery, poolQuery, poolClient } = require("../../config/pgDbConfig");
const Message = require("../../utils/messages");
const { ACCEPTED, APPROVED } = require("../../lib/status");

/** APIS START ----->  */

const details = async (req, res) => {
  let client;

  try {
    const queryParams = req.query;
    const tokenData = { ...req.tokenData };

    if (!queryParams.id || queryParams.id === "0") {
      return resSend(res, false, 200, "Please provided PO NO.", [], null);
    }

    client = await poolClient();

    // PO HEADER
    const q = `
      SELECT
        t1.ebeln AS "EBELN",
        t1.aedat AS "AEDAT",
        t1.lifnr AS "LIFNR",
        t1.ernam AS "ERNAM",
        t1.currency AS "currency",
        t1.bg_value AS "bg_value",
        t1.abg_value AS "abg_value",
        t1.zterm AS "zterm",
        t1.text1 AS "text1",
        po_milestone.bg_date AS "bg_date",
        po_milestone.abg_date AS "abg_date",
        po_milestone.draw_date AS "draw_date",
        po_milestone.qap_date AS "qap_date",
        po_milestone.ins_date AS "ins_date",
        po_milestone.ilms_date AS "ilms_date",
        po_milestone.ship_date AS "ship_date",
        po_milestone.dispatch_date AS "dispatch_date",
        po_milestone.jri_date AS "jri_date",
        t3.email AS "USRID_LONG",
        t4.name AS "name",
        t4.vendor_type AS "vendor_type",
        t4.city AS "city"
      FROM ekko AS t1
      LEFT JOIN pa0002 AS t3
        ON t3.pernr::character varying = t1.ernam
      LEFT JOIN lfa1 AS t4
        ON t1.lifnr = t4.lifnr
      LEFT JOIN LATERAL (
        SELECT MAX(zm.bg_date) AS bg_date,
               MAX(zm.abg_date) AS abg_date,
               MAX(zm.draw_date) AS draw_date,
               MAX(zm.qap_date) AS qap_date,
               MAX(zm.ins_date) AS ins_date,
               MAX(zm.ilms_date) AS ilms_date,
               MAX(zm.ship_date) AS ship_date,
               MAX(zm.dispatch_date) AS dispatch_date,
               MAX(zm.jri_date) AS jri_date
          FROM zpo_milestone zm
         WHERE zm.ebeln = t1.ebeln
      ) AS po_milestone ON TRUE
      WHERE t1.ebeln = $1
    `;

    const result = await poolQuery({
      client,
      query: q,
      values: [queryParams.id],
    });

    if (!result?.length) {
      return resSend(res, false, 404, "No PO number found !!", [], null);
    }

    // EVERY MILESTONE ROW SAP SENT FOR THE PO (latest first)
    const timeLineQuery = `
      SELECT *
      FROM zpo_milestone
      WHERE ebeln = $1
      ORDER BY created_at DESC NULLS LAST, mid ASC
    `;

    // ACTUAL SUBMISSION DATE
    const actualSubmissionQuery = `
      SELECT
        id,
        purchasing_doc_no,
        milestoneid,
        milestonetext,
        actualsubmissiondate,
        reference_no,
        created_at,
        created_by_id
      FROM actualsubmissiondate
      WHERE purchasing_doc_no = $1
      ORDER BY created_at DESC NULLS LAST, id DESC
    `;

    // LATEST STATUS
    const getLatest = `
      (
        SELECT purchasing_doc_no, status AS current_status, '01' AS flag
        FROM sdbg
        WHERE purchasing_doc_no = $1
        ORDER BY created_at DESC
        LIMIT 1
      )
      UNION
      (
        SELECT purchasing_doc_no, status AS current_status, '02' AS flag
        FROM drawing
        WHERE purchasing_doc_no = $2
        ORDER BY created_at DESC
        LIMIT 1
      )
      UNION
      (
        SELECT purchasing_doc_no, status AS current_status, '03' AS flag
        FROM qap_submission
        WHERE purchasing_doc_no = $3
        ORDER BY created_at DESC
        LIMIT 1
      )
      UNION
      (
        SELECT purchasing_doc_no, status AS current_status, '04' AS flag
        FROM ilms
        WHERE purchasing_doc_no = $4
        ORDER BY created_at DESC
        LIMIT 1
      )
    `;

    // ACKNOWLEDGEMENT DATE
    const getAcknowledgementntQry = `
      (
        SELECT purchasing_doc_no, status, '01' AS flag,
               created_at AS acknowledgementnt_date
        FROM sdbg
        WHERE purchasing_doc_no = $1
          AND status = '${APPROVED}'
        ORDER BY created_at DESC
        LIMIT 1
      )
      UNION
      (
        SELECT purchasing_doc_no, status, '02' AS flag,
               created_at AS acknowledgementnt_date
        FROM drawing
        WHERE purchasing_doc_no = $2
          AND status = '${APPROVED}'
        ORDER BY created_at DESC
        LIMIT 1
      )
      UNION
      (
        SELECT purchasing_doc_no, status, '03' AS flag,
               created_at AS acknowledgementnt_date
        FROM qap_submission
        WHERE purchasing_doc_no = $3
          AND status = '${APPROVED}'
        ORDER BY created_at DESC
        LIMIT 1
      )
      UNION
      (
        SELECT purchasing_doc_no, status, '04' AS flag,
               created_at AS acknowledgementnt_date
        FROM ilms
        WHERE purchasing_doc_no = $4
          AND status = '${ACCEPTED}'
        ORDER BY created_at DESC
        LIMIT 1
      )
    `;

    const [
      timeline,
      actualSubmissionData,
      curret_data,
      acknowledgementnt_date,
    ] = await Promise.all([
      poolQuery({
        client,
        query: timeLineQuery,
        values: [queryParams.id],
      }),

      poolQuery({
        client,
        query: actualSubmissionQuery,
        values: [queryParams.id],
      }),

      poolQuery({
        client,
        query: getLatest,
        values: [
          queryParams.id,
          queryParams.id,
          queryParams.id,
          queryParams.id,
        ],
      }),

      poolQuery({
        client,
        query: getAcknowledgementntQry,
        values: [
          queryParams.id,
          queryParams.id,
          queryParams.id,
          queryParams.id,
        ],
      }),
    ]);

    // PREPARE TIMELINE
    let timelineData = [];

    if (timeline?.length) {
      const milestone = { ...timeline[0] };
      // Per-milestone rows (MID / MTEXT / PLAN_DATE), one per milestone id
      const seenMid = new Set();
      milestone.milestones = timeline
        .filter((row) => row.mtext || row.plan_date)
        .filter((row) => {
          const key = row.mid || row.mtext;
          if (seenMid.has(key)) return false;
          seenMid.add(key);
          return true;
        })
        .map((row) => ({ mid: row.mid, mtext: row.mtext, plan_date: row.plan_date, mo: row.mo }))
        .sort((a, b) => String(a.mid).localeCompare(String(b.mid)));
      // Header date columns: the latest non-empty value across the rows
      for (const row of timeline) {
        for (const [key, value] of Object.entries(row)) {
          if (key.endsWith("_date") && !milestone[key] && value) milestone[key] = value;
        }
      }
      const statusMap = {};
      curret_data.forEach((item) => {
        statusMap[item.flag] = item.current_status;
      });

      const acknowledgementMap = {};
      acknowledgementnt_date.forEach((item) => {
        acknowledgementMap[item.flag] = item.acknowledgementnt_date;
      });

      milestone.current_status = statusMap;
      milestone.acknowledgement_dates = acknowledgementMap;
      milestone.actualSubmissionData = actualSubmissionData || [];

      timelineData = [milestone];
    }

    // MATERIAL QUERY
    // EKET relation is not available in the current database.
    // Keeping the existing EKPO delivery date until actual schedule table is confirmed.

    const materialQuery = `
      SELECT
        mat.ebelp AS material_item_number,
        mat.menge AS material_quantity,
        mat.matnr AS material_code,
        mat.meins AS material_unit,
        mat.eindt AS contractual_delivery_date,
        mat.loekz AS isdeleted,
        materialMaster.matnr AS "MATNR",
        materialMaster.mtart AS "MTART",
        materialMaster.mtart AS "materialType",
        mat.txz01 AS mat_description
      FROM ${EKPO} AS mat
      LEFT JOIN mara AS materialMaster
        ON materialMaster.matnr = mat.matnr
      WHERE mat.ebeln = $1
    `;

    const materialTypeQuery = `
      SELECT * FROM material_type
    `;

    const [materials, materialType, currStageData, DO] = await Promise.all([
      poolQuery({
        client,
        query: materialQuery,
        values: [queryParams.id],
      }),

      poolQuery({
        client,
        query: materialTypeQuery,
        values: [],
      }),

      currentStageHandleForAllActivity(client, [queryParams.id]),

      doDetails(client, queryParams.id),
    ]);

    // FILTER DELETED PO LINE ITEMS
    let materialResult = materials || [];

    if (materialResult.length) {
      materialResult = materialResult.filter(
        (elem) => elem.isdeleted != PO_LINE_ITEM_DELETE_FLAG,
      );
    }

    const poType = poTypeCheck(materialResult, materialType);

    // CURRENT STAGE
    const currentStage = {
      current: currStageData ? currStageData[queryParams.id] : "",
    };

    // FINAL RESPONSE - SAME STRUCTURE AS OLD API
    result[0]["currentStage"] = currentStage;
    result[0]["poType"] = poType;
    result[0]["materialResult"] = materialResult;
    result[0]["timeline"] = timelineData;
    result[0]["isDO"] = isDO(result[0], tokenData.vendor_code);
    result[0]["doInfo"] = DO?.length > 0 ? DO[0] : null;

    return resSend(res, true, 200, "data fetch scussfully.", result, null);
  } catch (error) {
    console.error("[ERROR] PO details", error);

    return resSend(
      res,
      false,
      500,
      Message.SERVER_ERROR,
      null
    );

  } finally {
    if (client) client.release();
  }
};


function isDO(po, user_id) {
  return po.ERNAM == user_id;
}

// eslint-disable-next-line no-unused-vars
function poTypeCheck(materialData, materialType) {
  let isService = false;
  let isMaterial = false;

  for (const mat of materialData) {
    const type = mat.MATNR;

    if (!type) {
      isService = true;
    }
    if (type && typeof type === "string" && type.includes("SER")) {
      isService = true;
    }
    if (type && typeof type === "string" && !type.includes("SER")) {
      isMaterial = true;
    }
  }

  if (isService && !isMaterial) {
    return "service";
  } else if (isMaterial && !isService) {
    return "material";
  } else if (isService && isMaterial) {
    return "hybrid";
  } else {
    return "unknown";
  }
}

const download = async (req, res) => {
  const typeArr = ["drawing", "sdbg", "qap"];

  const { id, type } = req.query;

  if (!typeArr.includes(type)) {
    return resSend(
      res,
      false,
      400,
      "Please send valid type ! i.e. drawing, sdbg",
      null,
      null,
    );
  }
  let fileFoundQuery = "";

  const tableName = fileDetails[type]["tableName"];
  const downaoadPath = fileDetails[type]["filePath"];

  switch (type) {
    case "drawing":
      fileFoundQuery = `SELECT * FROM ${tableName} WHERE id = $1`;
      break;
    case "sdbg":
      fileFoundQuery = `SELECT * FROM ${tableName} WHERE id = $1`;
      break;
    case "qap":
      break;

    default:
      break;
  }

  const response = await getQuery({ query: fileFoundQuery, values: [id] });

  if (!response?.length || !response[0]?.file_name) {
    return resSend(
      res,
      true,
      200,
      `file not uploaded with this id ${id}`,
      null,
      null,
    );
  }

  const selectedPath = `${downaoadPath}${response[0].file_name}`;

  res.download(path.join(__dirname, "..", selectedPath), (err) => {
    if (err) resSend(res, false, 404, "file not found", err, null);
  });
};

const doDetails = async (client, poNo) => {
  const doQry = `SELECT t1.PERNR as "PERNR",t1.CNAME as "CNAME", t2.ERNAM as "ERNAM", t2.EBELN as "EBELN"
        FROM 
        ekko AS t2 
        LEFT JOIN 
        pa0002 AS t1 
        ON 
            (t1.PERNR::character varying = t2.ERNAM)  WHERE t2.EBELN = $1`;

  const doArr = await poolQuery({ client, query: doQry, values: [poNo] });

  return doArr;
};

function joinArrays(arr1, arr2) {
  return arr1.map((item1) => {
    const matchingItem = arr2.find(
      (item2) =>
        item1.eblel == item2.purchasing_doc_no && item1.mid == item2.flag,
    );

    if (matchingItem) {
      return { ...item1, ...matchingItem };
    }

    return item1;
  });
}

function mergeData(timelineData, currentData) {
  return timelineData.map((timelineItem) => {
    const currentItem = currentData.find(
      (currentItem) =>
        currentItem.purchasing_doc_no === timelineItem.ebeln &&
        currentItem.flag === timelineItem.mid,
    );

    return currentItem
      ? { ...timelineItem, current_status: currentItem.current_status }
      : timelineItem;
  });
}

/**
 * Helper to push value to array and return the bind parameter index ($1, $2, etc.)
 * @param {Array} values - The array to collect query parameters
 * @param {*} value - The value to add
 * @returns {string} - The placeholder string (e.g., "$1")
 */
const addParam = (values, value) => {
  values.push(value);
  return `$${values.length}`;
};

const poList = async (req, res) => {
  let client;

  try {
    const tokenData = req.tokenData;

    const { search, po, vendor_type } = req.query;

    let pageNo = parseInt(req.query.pageNo) || 1;
    let pageSize = parseInt(req.query.pageSize) || 2000;

    let CountQuery = "";
    let Query = "";

    // Initialize value arrays for parameterized queries
    let queryValues = [];
    let countValues = [];

    if (tokenData.user_type === USER_TYPE_VENDOR) {
      // Pass specific arrays to each function

      Query = poListByEkko(
        tokenData,
        search,
        po,
        vendor_type,
        pageNo,
        pageSize,
        queryValues,
      );
      CountQuery = poListCountByEkko(
        tokenData,
        search,
        vendor_type,
        countValues,
      );
    } else {
      // Pass both arrays to the main query builder to handle complex logic

      const q = poListQuery(
        tokenData,
        search,
        po,
        vendor_type,
        pageNo,
        pageSize,
        queryValues,
        countValues,
      );

      Query = q.Query;
      CountQuery = q.CountQuery;
    }
    if (!Query) {
      return resSend(
        res,
        false,
        400,
        "You don't have permission or no data found",
        null,
        null,
      );
    }

    // Execute Main Query with parameterized values
    client = await poolClient();

    const poDetails = await poolQuery({
      client,
      query: Query,
      values: queryValues,
    });

    if (!poDetails.length) {
      return resSend(res, true, 200, "No data found", poDetails, null, 0, 1);
    }

    let poArr = poDetails.map(
      (el) => el?.EBELN || el?.ebeln || el?.purchasing_doc_no || el?.poNb,
    );
    poArr = [...new Set(poArr)];

    const materialTypeQuery = "SELECT * FROM material_type";

    const contractualDates = await getActualAndCurrentDetails(client, poArr);
    const currentActivity = await currentStageHandleForAllActivity(
      client,
      poArr,
    );
    const materialType = await poolQuery({
      client,
      query: materialTypeQuery,
      values: [],
    });
    const poCountData = await poolQuery({
      client,
      query: CountQuery,
      values: countValues,
    });

    const poCount = parseInt(poCountData[0]?.total_count || 0);
    const modifiedPOData = poDataModify2(poDetails);

    const result = [];
    for (const [key, value] of modifiedPOData.entries()) {
      const mileStoneActivity = setMileStoneActivity(key, contractualDates);
      const isMatTypePO = poTypeCheck(value, materialType);
      const poType = isMatTypePO;

      result.push({
        poNumber: key,
        currentStage: {
          current: currentActivity[key],
        },
        vendor_code: value[0]?.vendor_code,
        vendor_name: value[0]?.vendor_name,
        vendor_type: value[0]?.vendor_type,
        createdAt: value[0]?.createdAt,
        po_creator: value[0]?.po_creator,
        po_creator_name: value[0]?.po_creator_name,
        poType,
        ...mileStoneActivity,
      });
    }

    resSend(
      res,
      true,
      200,
      Message.DATA_FETCH_SUCCESSFULL,
      result,
      "",
      poCount,
      pageNo,
    );
  } catch (error) {
    console.error("[ERROR] PO LIST API", error.message, error.stack);
    resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, null, null);
  } finally {
    if (client) client.release();
  }
};

function poListByEkko(
  tokenData,
  search,
  po,
  vendor_type,
  pageNo,
  limit,
  values,
) {
  let baseQuery = "WITH EKKO AS ( ";

  let selectedItem = `SELECT
    EKKO.LIFNR AS "vendor_code",
    EKKO.AEDAT AS "createdAt",
    EKKO.EBELN AS "poNb",
    EKKO.ERNAM AS "po_creator",
    EKKO.BSART AS "poType",
    EKKO.EBELN,
    EKKO.ERNAM,
    EKKO.LIFNR
  FROM EKKO `;

  let conditionQuery = " WHERE 1 = 1 ";

  if (tokenData.user_type == USER_TYPE_VENDOR) {
    conditionQuery += ` AND EKKO.LIFNR = ${addParam(values, tokenData.vendor_code)}`;
  }

  if (po) {
    conditionQuery += ` AND EKKO.EBELN < ${addParam(values, po)}`;
  }

  if (search) {
    conditionQuery += " AND (";
    // Reuse the search term for multiple LIKE clauses or push individually (pushing individually is safer for index tracking)
    const searchPattern = `%${search}%`;
    conditionQuery += ` EKKO.EBELN LIKE ${addParam(values, searchPattern)}`;
    conditionQuery += ` OR EKKO.ERNAM LIKE ${addParam(values, searchPattern)}`;

    if (tokenData.user_type != USER_TYPE_VENDOR) {
      conditionQuery += ` OR EKKO.LIFNR LIKE ${addParam(values, searchPattern)}`;
    }
    conditionQuery += ")";
  }

  if (vendor_type) {
    conditionQuery += ` AND EXISTS (
      SELECT 1
      FROM LFA1
      WHERE LFA1.LIFNR = EKKO.LIFNR
      AND LFA1.vendor_type = ${addParam(values, vendor_type)}
    )`;
  }

  selectedItem += conditionQuery;
  const orderBy = " ORDER BY EKKO.AEDAT DESC";
  selectedItem += orderBy;

  if (limit >= 0) {
    // Parameterize limit and offset as well
    const offsetVal = (pageNo - 1) * limit;
    selectedItem += ` LIMIT ${addParam(values, limit)} OFFSET ${addParam(values, offsetVal)}`;
  }

  baseQuery += selectedItem;
  baseQuery += ")";

  const selectQueryAfterFilter = ` SELECT 
          EKKO.*,
          LFA1.name AS "vendor_name",
          LFA1.vendor_type AS "vendor_type",
          EKPO.MATNR AS "m_number",
          MARA.MTART AS "MTART",
          EKPO.MATNR AS "MATNR",
          USERS.CNAME AS "po_creator_name"
          FROM 
              EKKO `;

  baseQuery += selectQueryAfterFilter;

  const joiningTables = ` LEFT JOIN EKPO AS EKPO ON(EKKO.EBELN = EKPO.EBELN)
  LEFT JOIN MARA AS MARA ON (EKPO.MATNR = MARA.MATNR)
  LEFT JOIN PA0002 AS USERS ON (USERS.PERNR :: CHARACTER VARYING = EKKO.ERNAM)
  LEFT JOIN LFA1 AS LFA1 ON (EKKO.LIFNR = LFA1.LIFNR) `;

  baseQuery += joiningTables;

  return baseQuery;
}

function poListCountByEkko(tokenData, search, vendor_type, values) {
  let baseQuery = "";
  const selectedItem = `SELECT COUNT(DISTINCT EKKO.EBELN) AS total_count FROM EKKO AS EKKO `;

  baseQuery += selectedItem;
  let conditionQuery = " WHERE 1 = 1 ";

  const joiningTables = `LEFT JOIN LFA1 AS LFA1 ON (EKKO.LIFNR = LFA1.LIFNR)`;

  baseQuery += joiningTables;

  if (tokenData.user_type == USER_TYPE_VENDOR) {
    conditionQuery += ` AND EKKO.LIFNR = ${addParam(values, tokenData.vendor_code)}`;
  }

  if (search) {
    const searchPattern = `%${search}%`;
    conditionQuery += " AND (";
    conditionQuery += ` EKKO.EBELN LIKE ${addParam(values, searchPattern)}`;
    conditionQuery += ` OR EKKO.ERNAM LIKE ${addParam(values, searchPattern)}`;
    if (tokenData.user_type != USER_TYPE_VENDOR) {
      conditionQuery += ` OR EKKO.LIFNR LIKE ${addParam(values, searchPattern)}`;
    }
    conditionQuery += ")";
  }

  if (vendor_type) {
    const searchByVendorType = `%${vendor_type}%`;
    conditionQuery += " AND (";
    conditionQuery += ` LFA1.vendor_type ilike ${addParam(values, searchByVendorType)}`;
    conditionQuery += ")";
  }

  baseQuery += conditionQuery;

  return baseQuery;
}

// Helper to append conditions for other users
function poListForOtherUser(
  dependedQuery,
  search,
  po,
  pageNo,
  pageSize,
  values,
) {
  let baseQuery = "WITH COMBINED_DATA AS ";
  baseQuery += " ( " + dependedQuery + " )";

  const selectedItem = ` SELECT COMBINED_DATA.*,
    EKKO.LIFNR AS "vendor_code",
    EKKO.AEDAT AS "createdAt",
    LFA1.name AS "vendor_name",
    LFA1.vendor_type AS "vendor_type",
    EKKO.EBELN AS "poNb",
    EKKO.BSART AS "poType",
    EKPO.MATNR AS "m_number",
    MARA.MTART AS "MTART",
    EKPO.MATNR AS "MATNR",
    EKKO.ERNAM AS "po_creator",
    USERS.CNAME AS "po_creator_name"
      FROM COMBINED_DATA`;

  baseQuery += selectedItem;

  const joiningTables = ` 
  LEFT JOIN EKKO AS EKKO ON (EKKO.EBELN = COMBINED_DATA.PURCHASING_DOC_NO)
  LEFT JOIN EKPO AS EKPO ON(EKKO.EBELN = EKPO.EBELN)
  LEFT JOIN MARA AS MARA ON (EKPO.MATNR = MARA.MATNR)
  LEFT JOIN PA0002 AS USERS ON (USERS.PERNR :: CHARACTER VARYING  = EKKO.ERNAM)
  LEFT JOIN LFA1 AS LFA1 ON (EKKO.LIFNR = LFA1.LIFNR) `;

  baseQuery += joiningTables;

  let conditionQuery = " WHERE 1 = 1 ";
  if (po) {
    conditionQuery += ` AND COMBINED_DATA.PURCHASING_DOC_NO < ${addParam(values, po)}`;
  }

  if (search) {
    const searchPattern = `%${search}%`;
    conditionQuery += " AND (";
    conditionQuery += ` EKKO.EBELN LIKE ${addParam(values, searchPattern)}`;
    conditionQuery += ` OR EKKO.LIFNR LIKE ${addParam(values, searchPattern)}`;
    conditionQuery += ` OR EKKO.ERNAM LIKE ${addParam(values, searchPattern)}`;
    conditionQuery += ")";
  }

  baseQuery += conditionQuery;
  const orderBy = " ORDER BY COMBINED_DATA.PURCHASING_DOC_NO DESC ";
  baseQuery += orderBy;

  // Apply limit/offset
  if (pageSize >= 0) {
    const offset = (pageNo - 1) * pageSize;
    baseQuery += ` LIMIT ${addParam(values, pageSize)} OFFSET ${addParam(values, offset)}`;
  }

  return baseQuery;
}

function poListCountForOtherUser(dependedQuery) {
  const countQuery = `SELECT COUNT(*) AS total_count
    FROM ( ${dependedQuery}) AS combined_query`;
  return countQuery;
}

const poListQuery = (tokenData, searchValue, po, vendor_type, pageNo, pageSize, queryValues, countValues) => {
  // We don't handle LIMIT/OFFSET here directly anymore, it's pushed to poListForOtherUser or poListByEkko
  // However, poListForOtherUser handles pagination, so we pass pageNo/pageSize there.

  let Query = "";
  let CountQuery = "";
  let tempQuery = "";

  // Temporary array to hold values for the inner queries (tempQuery)
  // These values must be present in both queryValues (main) and countValues (count)
  let tempValues = [];

  const addTemp = (val) => addParam(tempValues, val);
  console.log(tokenData.department_id);

  switch (tokenData.department_id) {
    case USER_TYPE_HSL_QAP:
      if (tokenData.internal_role_id === ASSIGNER) {
        Query = poListByEkko(tokenData, searchValue, po, vendor_type, pageNo, pageSize, queryValues);
        CountQuery = poListCountByEkko(tokenData, searchValue, vendor_type, countValues);
      } else if (tokenData.internal_role_id === STAFF) {
        tempQuery = `SELECT DISTINCT(purchasing_doc_no), created_at from qap_submission WHERE 1 = 1 `;
        tempQuery += ` AND assigned_to = ${addTemp(tokenData.vendor_code)} AND is_assign = 1`;

        if (searchValue) {
          tempQuery += ` AND purchasing_doc_no LIKE ${addTemp(`%${searchValue}%`)}`;
        }

        if (vendor_type) {
          tempQuery += ` AND LFA1.vendor_type = ${addTemp(values, vendor_type)}`;
        }
        // Sync tempValues to both main arrays
        queryValues.push(...tempValues);
        countValues.push(...tempValues);

        CountQuery = poListCountForOtherUser(tempQuery);
        Query = poListForOtherUser(tempQuery, searchValue, po, pageNo, pageSize, queryValues);
      }
      break;

    case USER_TYPE_HSL_FINANCE:
      if (tokenData.internal_role_id === ASSIGNER) {
        Query = poListByEkko(tokenData, searchValue, po, vendor_type, pageNo, pageSize, queryValues);
        CountQuery = poListCountByEkko(tokenData, searchValue, vendor_type, countValues);
      } else if (tokenData.internal_role_id === STAFF) {
        const vendorCode = tokenData.vendor_code;
        const searchPattern = searchValue ? `%${searchValue}%` : null;

        tempQuery += `SELECT DISTINCT(purchasing_doc_no) FROM sdbg WHERE assigned_to = ${addTemp(vendorCode)}`;
        if (searchPattern) tempQuery += ` AND purchasing_doc_no LIKE ${addTemp(searchPattern)}`;

        tempQuery += " UNION ";

        tempQuery += `SELECT DISTINCT(purchasing_doc_no) FROM btn_assign WHERE assign_to = ${addTemp(vendorCode)}`;
        if (searchPattern) tempQuery += ` AND purchasing_doc_no LIKE ${addTemp(searchPattern)}`;

        tempQuery += " UNION ";

        tempQuery += `SELECT DISTINCT(purchasing_doc_no) FROM btn_assign WHERE assign_to_fi= ${addTemp(vendorCode)}`;
        if (searchPattern) tempQuery += ` AND purchasing_doc_no LIKE ${addTemp(searchPattern)}`;

        // Sync values
        queryValues.push(...tempValues);
        countValues.push(...tempValues);

        CountQuery = poListCountForOtherUser(tempQuery);
        Query = poListForOtherUser(tempQuery, searchValue, po, pageNo, pageSize, queryValues);
      }
      break;

    case USER_TYPE_HSL_DRAWING:
      Query = poListByEkko(tokenData, searchValue, po, vendor_type, pageNo, pageSize, queryValues);
      CountQuery = poListCountByEkko(tokenData, searchValue, vendor_type, countValues);
      break;

    case USER_TYPE_HSL_PURCHASE:
      if (tokenData.internal_role_id === ASSIGNER) {
        Query = poListByEkko(tokenData, searchValue, po, vendor_type, pageNo, pageSize, queryValues);
        CountQuery = poListCountByEkko(tokenData, searchValue, vendor_type, countValues);
      } else if (tokenData.internal_role_id === STAFF) {
        tempQuery += `SELECT DISTINCT(EBELN) as purchasing_doc_no, aedat as created_at from ekko AS EKKO WHERE 1 = 1 AND EKKO.ERNAM = ${addTemp(tokenData.vendor_code)} `;

        let conditionQ_D17 = "";
        if (searchValue) {
          const pattern = `%${searchValue}%`;
          conditionQ_D17 += ` AND ( EKKO.EBELN LIKE ${addTemp(pattern)} OR EKKO.LIFNR LIKE ${addTemp(pattern)}) `;
        }

        tempQuery += conditionQ_D17;

        // Sync values
        queryValues.push(...tempValues);
        countValues.push(...tempValues);

        CountQuery = poListCountForOtherUser(tempQuery);
        Query = poListForOtherUser(tempQuery, null, po, pageNo, pageSize, queryValues);
      }
      break;

    case USER_TYPE_PPNC_DEPARTMENT:
      if (tokenData.internal_role_id === ASSIGNER) {
        Query = poListByEkko(tokenData, searchValue, po, vendor_type, pageNo, pageSize, queryValues);
        CountQuery = poListCountByEkko(tokenData, searchValue, vendor_type, countValues);
      } else if (tokenData.internal_role_id === STAFF) {
        const pattern = searchValue ? `%${searchValue}%` : null;

        tempQuery += `SELECT DISTINCT(EBELN) as purchasing_doc_no from ekko AS EKKO WHERE 1 = 1 AND EKKO.ERNAM = ${addTemp(tokenData.vendor_code)}`;

        if (pattern) {
          tempQuery += ` AND ( EKKO.EBELN LIKE ${addTemp(pattern)} OR EKKO.LIFNR LIKE ${addTemp(pattern)}) `;
        }

        tempQuery += " UNION ";

        // Note: Using addTemp multiple times for same value is fine, it just creates separate $n parameters
        tempQuery += `SELECT DISTINCT(purchasing_doc_no) from WDC AS WDC WHERE WDC.ACTION_BY = ${addTemp(tokenData.vendor_code)} OR WDC.ACTION_ON = ${addTemp(tokenData.vendor_code)}`;

        if (pattern) {
          tempQuery += ` AND purchasing_doc_no LIKE ${addTemp(pattern)}`;
        }

        // Sync values
        queryValues.push(...tempValues);
        countValues.push(...tempValues);

        CountQuery = poListCountForOtherUser(tempQuery);
        Query = poListForOtherUser(tempQuery, searchValue, po, pageNo, pageSize, queryValues);
      }
      break;

    case STORE:
    case RIC:
      Query = poListByEkko(tokenData, searchValue, po, vendr_type, pageNo, pageSize, queryValues);
      CountQuery = poListCountByEkko(tokenData, searchValue, vendor_type, countValues);
      break;

    case USER_TYPE_HSL_CONTRACT_CELL:
      if (tokenData.internal_role_id === ASSIGNER) {
        Query = poListByEkko(tokenData, searchValue, po, vendor_type, pageNo, pageSize, queryValues);
        CountQuery = poListCountByEkko(tokenData, searchValue, vendor_type, countValues);
      } else if (tokenData.internal_role_id === STAFF) {
        tempQuery += `SELECT DISTINCT(EBELN) as purchasing_doc_no, aedat as created_at from ekko AS EKKO WHERE 1 = 1 AND EKKO.ERNAM = ${addTemp(tokenData.vendor_code)} `;

        let conditionQ_D20 = "";
        if (searchValue) {
          const pattern = `%${searchValue}%`;
          conditionQ_D20 += ` AND ( EKKO.EBELN LIKE ${addTemp(pattern)} OR EKKO.LIFNR LIKE ${addTemp(pattern)}) `;
        }

        tempQuery += conditionQ_D20;

        // Sync values
        queryValues.push(...tempValues);
        countValues.push(...tempValues);

        CountQuery = poListCountForOtherUser(tempQuery);
        Query = poListForOtherUser(tempQuery, null, po, pageNo, pageSize, queryValues);
      }
      break;

    default:
      Query = poListByEkko(tokenData, searchValue, po, vendor_type, pageNo, pageSize, queryValues);
      CountQuery = poListCountByEkko(tokenData, searchValue, vendor_type, countValues);
  }

  return { Query, CountQuery };
};

module.exports = { details, download, poList };
