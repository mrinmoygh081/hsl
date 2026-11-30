const { resSend } = require("../../lib/resSend");
const { query, getQuery, poolClient, poolQuery } = require("../../config/pgDbConfig");
const { generateQuery, getEpochTime } = require("../../lib/utils");
const { INSERT, USER_TYPE_HSL_STORE, USER_TYPE_HSL_RIC, USER_TYPE_VENDOR } = require("../../lib/constant");
const { SHIPPINGDOCUMENTS } = require("../../lib/tableName");
const { REJECTED, APPROVED, SUBMITTED } = require("../../lib/status");
const { create_reference_no } = require("../../services/po.services");
const { getUserDetailsQuery } = require("../../utils/mailFunc");
const { sendMail } = require("../../services/mail.services");
const { SHIPPING_DOC_UPLOAD, SHIPPING_DOC_REQ_UPLOAD } = require("../../lib/event");
const { checkIsApprovedRejected } = require("../../services/lastassignee.servces");
const { SOMTHING_WENT_WRONG, DATA_FETCH_SUCCESSFULL } = require("../../utils/messages");
const { isDispatchCleared, DISPATCH_NOT_CLEARED_MSG } = require("../../services/dispatch.services");
const { LatestRecordQueryBuilder } = require("../../utils/LatestRecordQueryBuilder");
const { DEFAULT_PAGE_NO, DEFAULT_PAGE_SIZE } = require("../../lib/constant");





const shippingDocuments = async (req, res) => {
  let client;

  try {
    client = await poolClient();

    // Handle File Upload
    let fileData = {};

    if (req.file) {
      fileData = {
        file_name: req.file.filename,
        file_path: req.file.path,
      };
    }

    const tokenData = { ...req.tokenData };

    const isVendor =
      Number(tokenData.user_type) === Number(USER_TYPE_VENDOR);

    let payload = {
      ...req.body,
      ...fileData,
      created_at: getEpochTime(),
    };

    console.log("USER TYPE:", tokenData.user_type);
    console.log("IS VENDOR:", isVendor);

    // Validate PO Number
    if (!payload.purchasing_doc_no) {
      return resSend(
        res,
        false,
        400,
        "Please send valid payload",
        null,
        null
      );
    }

    // Store / RIC validation
    if (
      Number(tokenData.department_id) === Number(USER_TYPE_HSL_STORE) ||
      Number(tokenData.department_id) === Number(USER_TYPE_HSL_RIC)
    ) {
      if (!payload.reference_no) {
        return resSend(
          res,
          false,
          400,
          "Please send valid reference_no",
          null,
          null
        );
      }

      const check = await checkIsApprovedRejected(
        SHIPPINGDOCUMENTS,
        payload.purchasing_doc_no,
        payload.reference_no,
        APPROVED,
        REJECTED
      );

      if (check > 0) {
        return resSend(
          res,
          false,
          200,
          "You can't take any action against this reference no.",
          null,
          null
        );
      }
    }

    // Vendor submission
    if (isVendor) {

      // Dispatch Clearance Validation
      // Enable this validation whenever required.

      /*
      const dispatchCleared = await isDispatchCleared(
        payload.purchasing_doc_no
      );

      if (!dispatchCleared) {
        return resSend(
          res,
          false,
          200,
          DISPATCH_NOT_CLEARED_MSG,
          null,
          null
        );
      }
      */

      // Generate Reference Number
      payload.reference_no = create_reference_no(
        "SD",
        tokenData.vendor_code
      );

      payload.status = SUBMITTED;
    }

    // Common fields
    payload.vendor_code = tokenData.vendor_code;
    payload.updated_by = isVendor ? "VENDOR" : "HSL";
    payload.created_by_id = tokenData.vendor_code;

    // Generate INSERT query
    const { q, val } = generateQuery(
      INSERT,
      SHIPPINGDOCUMENTS,
      payload
    );

    console.log("SHIPPING DOCUMENT INSERT QUERY:", q);
    console.log("SHIPPING DOCUMENT INSERT VALUES:", val);

    // Execute INSERT
    const response = await poolQuery({
      client,
      query: q,
      values: val,
    });

    console.log("SHIPPING DOCUMENT INSERT RESPONSE:", response);

    // If INSERT executes without error, return success
    handleEmail(payload).catch((error) => {
      console.error("Shipping Documents Email Error:", error);
    });

    return resSend(
      res,
      true,
      200,
      "Shipping Documents submitted successfully!",
      response || fileData,
      null
    );

  } catch (error) {
    console.error(
      "Shipping Documents Submission API Error:",
      error.toString(),
      error.stack
    );

    return resSend(
      res,
      false,
      500,
      SOMTHING_WENT_WRONG,
      null,
      null
    );

  } finally {
    if (client) {
      client.release();
    }
  }
};



const List = async (req, res) => {
  try {
    if (!req.query.poNo) {
      return resSend(res, false, 400, "Please send poNo", null, "");
    }

    const insp_call_query = `SELECT shipping_documents.*
                FROM   shipping_documents AS shipping_documents
            WHERE  ( 1 = 1
                     AND purchasing_doc_no = $1 );`;
    const result = await query({
      query: insp_call_query,
      values: [req.query.poNo],
    });

    resSend(res, true, 200, "Shipping Documents fetched", result.rows, "");
  } catch (err) {
    console.error("data not fetched", err);
    resSend(res, false, 500, SOMTHING_WENT_WRONG, null, null);
  }
};

/**
 * Dispatch documents across POs, latest status per reference (To-Be 6.9) for Store / RIC to plan
 * unloading, JRI and GRN. ?vendor_type=msme gives the MSME tab; ?status, ?search, paging.
 * GET /po/shippingDocuments/dashboard
 */
const dashboard = async (req, res) => {
  let client;
  try {
    const q = req.query;
    const pageNo = Number(q.pageNo) || DEFAULT_PAGE_NO;
    const pageSize = Number(q.pageSize) || DEFAULT_PAGE_SIZE;
    const filters = [];
    if (q.status && q.status !== "All") filters.push({ column: "lr.status", operator: "=", value: q.status });
    if (q.vendor_type) filters.push({ column: "vendor.vendor_type", operator: "ILIKE", value: q.vendor_type });
    if (q.search) {
      filters.push({
        group: [
          { column: "lr.purchasing_doc_no", operator: "ILIKE", value: q.search },
          { column: "lr.reference_no", operator: "ILIKE", value: q.search, condition: "OR" },
          { column: "vendor.name", operator: "ILIKE", value: q.search, condition: "OR" },
        ],
      });
    }
    const { dataQuery, countQuery } = LatestRecordQueryBuilder({
      tableName: SHIPPINGDOCUMENTS,
      groupByColumn: "reference_no",
      timestampColumn: "created_at",
      pageNo,
      pageSize,
      selectColumns: [
        "lr.reference_no",
        "lr.purchasing_doc_no",
        "lr.file_type_name",
        "lr.status",
        "lr.remarks",
        "lr.created_at",
        "ekko.lifnr AS vendor_code",
        "vendor.name AS vendor_name",
        "vendor.vendor_type AS vendor_type",
      ],
      joins: [
        { type: "LEFT", table: "ekko ekko", on: "ekko.ebeln = lr.purchasing_doc_no" },
        { type: "LEFT", table: "lfa1 vendor", on: "vendor.lifnr = ekko.lifnr" },
      ],
      filters,
    });
    client = await poolClient();
    const [rows, countRows] = await Promise.all([
      poolQuery({ client, query: dataQuery.sql, values: dataQuery.params }),
      poolQuery({ client, query: countQuery.sql, values: countQuery.params }),
    ]);
    resSend(res, true, 200, DATA_FETCH_SUCCESSFULL, rows, null, Number(countRows?.[0]?.total || 0), pageNo);
  } catch (error) {
    console.error("shipping documents dashboard", error);
    resSend(res, false, 500, SOMTHING_WENT_WRONG, null);
  } finally {
    if (client) client.release();
  }
};

async function handleEmail(data) {
  // Maill trigger to QA, user dept and dealing officer upon uploading of each inspection call letters
  try {
    let getDoQuery;
    let doDetails;

    if (data.updated_by === "VENDOR") {
      getDoQuery = getUserDetailsQuery("do", "$1");
      doDetails = await getQuery({
        query: getDoQuery,
        values: [data.purchasing_doc_no],
      });
      const dataObj = { ...data };
      await sendMail(SHIPPING_DOC_UPLOAD, dataObj, { users: doDetails }, SHIPPING_DOC_UPLOAD);
    } else if (data.updated_by === "HSL") {
      getDoQuery = getUserDetailsQuery("vendor_by_po", "$1");
      doDetails = await getQuery({
        query: getDoQuery,
        values: [data.purchasing_doc_no],
      });
      const dataObj = { ...data };
      await sendMail(SHIPPING_DOC_REQ_UPLOAD, dataObj, { users: doDetails }, SHIPPING_DOC_REQ_UPLOAD);
    }
  } catch (error) {
    console.error("handleEmail", error.toString(), error.stack);
  }
}

module.exports = { shippingDocuments, List, dashboard };
