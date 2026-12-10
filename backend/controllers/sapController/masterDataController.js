const { randomUUID } = require("crypto");
const {
  VENDOR_MASTER_LFA1,
  EMPLAYEE_MASTER_PA0002,
  MARA,
} = require("../../lib/tableName");
const { responseSend } = require("../../lib/resSend");
const { generateQueryForMultipleData } = require("../../lib/utils");
const {
  lfa1Payload,
  addUserPayload,
  addMaterialMasterPayload,
} = require("../../services/sap.masterData.services");
const { query, poolClient } = require("../../config/pgDbConfig");
const Message = require("../../utils/messages");
const { getDepartmentByPernr } = require("../../services/dept.services");

// Material Master
const mara = async (req, res) => {
  let payload = [];
  if (req.body && Array.isArray(req.body)) {
    payload = req.body;
  } else if (payload && typeof req.body === "object") {
    payload.push(req.body);
  }

  if (!payload || !Array.isArray(payload)) {
    return responseSend(res, "F", 400, Message.INVALID_PAYLOAD, null, null);
  }

  try {
    try {
      const payloadObj = await addMaterialMasterPayload(payload);
      const multipleDataInsertQ = await generateQueryForMultipleData(
        payloadObj,
        MARA,
        ["MATNR"],
      );

      console.log("Generated Query:", multipleDataInsertQ.q);
      console.log("Query Values:", multipleDataInsertQ.val);

      const response = await query({
        query: multipleDataInsertQ.q,
        values: multipleDataInsertQ.val,
      });

      console.log("Database Response:", response);
      const insertedData = response.rows;
      responseSend(
        res,
        "S",
        200,
        Message.COMPLIANCE_INSERT_MSG,
        insertedData,
        null,
      );
    } catch (error) {
      responseSend(
        res,
        "F",
        400,
        Message.DATA_INSERT_FAILED,
        error.message,
        null,
      );
    }
  } catch (error) {
    responseSend(res, "F", 500, Message.UNEXPECTED_ERROR, error, null);
  }
};

const lfa1 = async (req, res) => {
  try {
    /**
     * PAYLOAD MODIFICATION
     * IF PAYLOADA IS A OBJECT THEN PUSH IN TO A ARRAY
     * ELSE PAYLOAD = req.body
     * THIS MODIFICATION IS DONE FOR SEND MULTIPLE DATA INSERT AND INSERT / UPDATE QUERY
     */
    let payload = [];
    if (req.body && Array.isArray(req.body)) {
      payload = req.body;
    } else if (req.body && typeof req.body === "object") {
      payload.push(req.body);
    }

    if (!Array.isArray(payload) || payload.length === 0) {
      return responseSend(res, "F", 400, Message.INVALID_PAYLOAD, null, null);
    }

    try {
      // const lfa1SourcePayload = payload.filter((item) => item?.BU_GROUP === "ZVEN");
      // const pa0002SourcePayload = payload.filter((item) => item?.BU_GROUP !== "ZVEN");

      const lfa2SourcePayload = payload.filter(
        (item) => item?.BU_GROUP === "ZHK4",
      );
      const lfa1SourcePayload = payload.filter(
        (item) => item?.BU_GROUP !== "ZHK4",
      );

      let lfa1InsertQ = null;
      let lfa2InsertQ = null;

      if (lfa1SourcePayload.length) {
        const lfa1InsertPayload = await lfa1Payload(lfa1SourcePayload);
        lfa1InsertQ = await generateQueryForMultipleData(
          lfa1InsertPayload,
          VENDOR_MASTER_LFA1,
          ["LIFNR"],
        );
      }
      if (lfa2SourcePayload.length) {
        const lfa2InsertPayload = await lfa1Payload(lfa2SourcePayload);
        lfa2InsertQ = await generateQueryForMultipleData(
          lfa2InsertPayload,
          "lfa2",
          ["LIFNR"],
        );
      }

      // Non-ZVEN vendors go to pa0002 only. NAME is stored as CNAME,
      // and PERNR is sourced from LIFNR.
      // let pa0002Payload = [];
      // let pa0002InsertQ = null;
      // if (pa0002SourcePayload.length) {
      //   const normalizedVendors = await lfa1Payload(pa0002SourcePayload);
      //   pa0002Payload = normalizedVendors.map((vendor, index) => {
      //     const source = pa0002SourcePayload[index] || {};
      //     const { NAME, ...vendorFields } = vendor;
      //     return {
      //       ...vendorFields,
      //       PERNR: vendor.LIFNR ?? null,
      //       CNAME: source.CNAME ?? NAME ?? null,
      //       EMAIL: vendor.EMAIL ?? null,
      //       PHONE: vendor.PHONE ?? null,
      //       PERSG: source.PERSG ?? null,
      //       // pa0002.sync_id is UUID typed, so do not use the vendor number here.
      //       SYNC_ID: source.SYNC_ID ?? source.sync_id ?? randomUUID(),
      //       SYNC_UPDATED_AT:
      //         source.SYNC_UPDATED_AT ?? source.sync_updated_at ?? new Date().toISOString(),
      //       DEPARTMENT: source.DEPARTMENT ?? source.department ?? null,
      //       INTERNAL_ROLE_ID: source.INTERNAL_ROLE_ID ?? source.internal_role_id ?? null,
      //     };
      //   });
      // }

      const client = await poolClient();
      let lfa1Response = { rows: [] };
      let lfa2Response = { rows: [] };
      // let pa0002Response = { rows: [] };
      let transactionStarted = false;
      try {
        // Resolve each pa0002 department using the vendor LIFNR mapped to PERNR.
        // Validate before writing either table so a missing department leaves no partial insert.
        // for (const pa0002User of pa0002Payload) {
        //   const pernr = pa0002User.PERNR;

        //   if (!pernr) {
        //     return responseSend(
        //       res,
        //       "F",
        //       400,
        //       "Employee PERNR is missing",
        //       null,
        //       null,
        //     );
        //   }

        //   const department = await getDepartmentByPernr(client, pernr);
        //   if (!department) {
        //     return responseSend(
        //       res,
        //       "F",
        //       400,
        //       "Department not found for employee",
        //       { PERNR: pernr },
        //       null,
        //     );
        //   }

        //   pa0002User.DEPARTMENT = department;
        // }

        // Build the SQL after setting DEPARTMENT so its value is included in the parameters.
        // if (pa0002Payload.length) {
        //   pa0002InsertQ = await generateQueryForMultipleData(
        //     pa0002Payload,
        //     EMPLAYEE_MASTER_PA0002,
        //     ["PERNR"],
        //   );
        // }

        if (lfa1InsertQ || lfa2InsertQ) {
          await client.query("BEGIN");
          transactionStarted = true;

          if (lfa1InsertQ) {
            lfa1Response = await client.query(lfa1InsertQ.q, lfa1InsertQ.val);
          }
          if (lfa2InsertQ) {
            lfa2Response = await client.query(lfa2InsertQ.q, lfa2InsertQ.val);
          }
          // if (pa0002InsertQ) {
          //   pa0002Response = await client.query(pa0002InsertQ.q, pa0002InsertQ.val);
          // }

          await client.query("COMMIT");
          transactionStarted = false;
        }
      } catch (error) {
        if (transactionStarted) {
          await client.query("ROLLBACK");
        }
        throw error;
      } finally {
        client.release();
      }
      responseSend(
        res,
        "S",
        200,
        Message.DATA_SEND_SUCCESSFULL,
        {
          lfa1: lfa1Response.rows,
          lfa2: lfa2Response.rows,
          // pa0002: pa0002Response.rows,
        },
        null,
      );
    } catch (error) {
      responseSend(
        res,
        "F",
        400,
        Message.DATA_INSERT_FAILED,
        error.toString(),
        null,
      );
    }
  } catch (error) {
    responseSend(res, "F", 500, Message.SERVER_ERROR, error, null);
  }
};

// const addUser = async (req, res) => {
//   try {
//     /**
//      * PAYLOAD MODIFICATION
//      * IF PAYLOADA IS A OBJECT THEN PUSH IN TO A ARRAY
//      * ELSE PAYLOAD = req.body
//      * THIS MODIFICATION IS DONE FOR SEND MULTIPLE DATA INSERT AND INSERT / UPDATE QUERY
//      */
//     let payload = [];
//     if (Array.isArray(req.body)) {
//       payload = req.body;
//     } else if (req.body && typeof req.body === "object") {
//       payload.push(req.body);
//     }

//     if (!payload || !Array.isArray(payload)) {
//       return responseSend(res, "F", 400, Message.INVALID_PAYLOAD, null, null);
//     }

//     try {
//       const payloadObj = await addUserPayload(payload);
//       const multipleUserInsertQ = await generateQueryForMultipleData(
//         payloadObj,
//         EMPLAYEE_MASTER_PA0002,
//         ["PERNR"],
//       );
//       let response = await query({
//         query: multipleUserInsertQ.q,
//         values: multipleUserInsertQ.val,
//       });

//       // check department from excel match PERNR and fetch department from excel and show
//       responseSend(
//         res,
//         "S",
//         200,
//         Message.DATA_SEND_SUCCESSFULL,
//         response.rows,
//         null,
//       );
//     } catch (error) {
//       responseSend(
//         res,
//         "F",
//         400,
//         Message.DATA_INSERT_FAILED,
//         error.message,
//         null,
//       );
//     }
//   } catch (error) {
//     responseSend(res, "F", 500, Message.UNEXPECTED_ERROR, error, null);
//   }
// };

const addUser = async (req, res) => {
  let client;

  try {
    client = await poolClient();
    let payload = [];

    // Normalize payload: single object or array
    if (Array.isArray(req.body)) {
      payload = req.body;
    } else if (req.body && typeof req.body === "object") {
      payload = [req.body];
    }

    if (!Array.isArray(payload) || payload.length === 0) {
      return responseSend(res, "F", 400, Message.INVALID_PAYLOAD, null, null);
    }

    // -----------------------------------------
    // 1. READ EXCEL AND VALIDATE DEPARTMENT
    // -----------------------------------------
    // for (const employee of payload) {
    //   const pernr = employee.PERNR;

    //   if (!pernr) {
    //     return responseSend(
    //       res,
    //       "F",
    //       400,
    //       "Employee PERNR is missing",
    //       null,
    //       null,
    //     );
    //   }
    //   const department = await getDepartmentByPernr(client, pernr);
    //   if (!department) {
    //     return responseSend(
    //       res,
    //       "F",
    //       400,
    //       "Department not found for employee",
    //       { PERNR: pernr },
    //       null,
    //     );
    //   }

    //   // Attach department ID for subsequent validation/use
    //   employee.DEPARTMENT_ID = department;
    //   console.log("Employee Department ID:", employee.DEPARTMENT_ID);
    // }

    // -----------------------------------------
    // 2. INSERT EMPLOYEE DATA
    // -----------------------------------------
    const payloadObj = await addUserPayload(payload);

    const multipleUserInsertQ = await generateQueryForMultipleData(
      payloadObj,
      EMPLAYEE_MASTER_PA0002,
      ["PERNR"],
    );

    const response = await query({
      query: multipleUserInsertQ.q,
      values: multipleUserInsertQ.val,
    });

    return responseSend(
      res,
      "S",
      200,
      Message.DATA_SEND_SUCCESSFULL,
      response.rows,
      null,
    );
  } catch (error) {
    console.error("addUser error:", error);

    return responseSend(
      res,
      "F",
      400,
      Message.DATA_INSERT_FAILED,
      error.message,
      null,
    );
  }
};

module.exports = { mara, lfa1, addUser };
