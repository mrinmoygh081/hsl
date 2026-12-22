/* eslint-disable no-undef */
/* eslint-disable no-unsafe-finally */

const { setActualSubmissionDate, create_reference_no, getPoDetails } = require("../../services/po.services");
const { resSend } = require("../../lib/resSend");
const { query, getQuery, poolClient, poolQuery } = require("../../config/pgDbConfig");
const { generateQuery, getEpochTime, getDateString, sapToGetEpochTime } = require("../../lib/utils");
const {
  INSERT,
  UPDATE,
  USER_TYPE_VENDOR,
  ASSIGNER,
  STAFF,
  FINANCE_NODAL,
  USER_TYPE_HSL_FINANCE,
  ACTION_SDBG,
  ACTION_DD,
  ACTION_IB,
  MID_SDBG,
  USER_TYPE_HSL,
} = require("../../lib/constant");
const { EKKO, SDBG_ENTRY, SDBG, ACTUAL_SUBMISSION_DB, SDBG_SAVE, SDBG_RECOMMENDATION, EMPLAYEE_MASTER_PA0002 } = require("../../lib/tableName");
const { FINANCE } = require("../../lib/depertmentMaster");
const { ASSIGNED, RE_SUBMITTED, REJECTED, FORWARD_TO_FINANCE, RETURN_TO_DO, APPROVED, SUBMITTED, SAVED, HOLD } = require("../../lib/status");
const { sendMail } = require("../../services/mail.services");
const { BG_UPLOAD_BY_VENDOR, BG_ENTRY_BY_DO, BG_ASSIGN, BG_RETURN_TO_DO, BG_RECEIVED, BG_APPROVED_BANK_CONFIRM, BG_SUBMITTED_ON_BEHALF } = require("../../lib/event");
const { resolveSubmitter, notifyOnBehalf } = require("../../services/onBehalf.services");
const { makeHttpRequest } = require("../../config/sapServerConfig");
const { zfi_bgm_1_Payload } = require("../../services/sap.services");
const { getUserDetailsQuery } = require("../../utils/mailFunc");
const { getAssigneeList, insertSdbgEntrySave } = require("../../services/lastassignee.servces");
const { sdbgPayloadVendor, sdbgEntryPayload, bgBankDetailsError, bgDatesError, bankMailUsers } = require("../../services/sdbg.services");
const { getPoBgTerms, getBgAmountWarning } = require("../../services/poBgTerms.services");
const Message = require("../../utils/messages");
const QueryBuilder = require("../../utils/QueryBuilder");

// Latest status of a BG reference decides who may act on it next
const DO_ACTIONABLE = [SUBMITTED, RE_SUBMITTED, RETURN_TO_DO];
const FINANCE_ACTIONABLE = [FORWARD_TO_FINANCE, ASSIGNED, HOLD];

const getLatestSdbg = async (client, purchasing_doc_no, reference_no) => {
  const q = `SELECT status, action_type, vendor_code FROM ${SDBG} WHERE purchasing_doc_no = $1 AND reference_no = $2 ORDER BY created_at DESC, id DESC LIMIT 1`;
  const result = await poolQuery({ client, query: q, values: [purchasing_doc_no, reference_no] });
  return result[0] || null;
};

// SDBG SUBMISSION BY VENDOR (a new BG, or a rejected BG re-submitted with the same reference no)

const submitSDBG = async (req, res) => {
  let client;

  try {
    client = await poolClient();
    await client.query("BEGIN");

    const tokenData = req.tokenData;

    if (tokenData.user_type !== USER_TYPE_HSL && tokenData.user_type !== USER_TYPE_VENDOR) {
      await client.query("ROLLBACK");
      return resSend(res, false, 200, Message.LOGIN_AS_VALID_USER, null, null);
    }

    const submitter = await resolveSubmitter(client, tokenData, req.body?.purchasing_doc_no);

    if (!submitter.success) {
      await client.query("ROLLBACK");
      return resSend(res, false, 200, submitter.message, null, null);
    }

    let payload = {
      ...req.body,
      vendor_code: submitter.vendorCode,
      created_by_id: tokenData.vendor_code,
      created_by: tokenData.vendor_code,
      created_at: getEpochTime(),
      updated_by: submitter.onBehalf ? "HSL" : "VENDOR",
      action_by: tokenData.vendor_code,
      assigned_from: tokenData.vendor_code,
      remarks: submitter.onBehalf ? req.body?.remarks || "Submitted by Dealing Officer on behalf of vendor" : req.body?.remarks,
    };

    const resubmitRef = String(req.body?.reference_no || "").trim();
    let reference_no;

    if (resubmitRef) {
      // A BG rejected by the Dealing Officer or Finance comes back to the vendor with the same reference no
      const previous = await getLatestSdbg(client, payload.purchasing_doc_no, resubmitRef);
      if (!previous || previous.vendor_code !== submitter.vendorCode) {
        await client.query("ROLLBACK");
        return resSend(res, false, 200, "BG reference not found for this PO.", null, null);
      }
      if (previous.status !== REJECTED) {
        await client.query("ROLLBACK");
        return resSend(res, false, 200, "Only a rejected BG can be re-submitted.", null, null);
      }
      reference_no = resubmitRef;
      payload.action_type = previous.action_type;
      payload.status = RE_SUBMITTED;
    } else {
      const actionType = String(payload.action_type || "").trim();

      if (!actionType) {
        await client.query("ROLLBACK");
        return resSend(res, false, 400, "Action type is required.", null, null);
      }

      reference_no = create_reference_no(actionType.substring(0, 2).toUpperCase(), submitter.vendorCode);
      payload.status = SUBMITTED;
    }

    payload.reference_no = reference_no;

    const poDetails = await getPoDetails(client, { ebeln: payload.purchasing_doc_no }, "ernam");

    payload.action_on = poDetails?.ernam;
    payload.assigned_to = poDetails?.ernam;
    payload.check_list_reference = reference_no;
    payload.check_list_date = getEpochTime();

    // BG type is not required
    delete payload.bg_type;

    const sdbgPayload1 = sdbgPayloadVendor(payload, "");
    const sdbgPayload2 = sdbgEntryPayload(payload, "");

    // Validate both payloads
    if (!sdbgPayload1.success || !sdbgPayload2.success) {
      await client.query("ROLLBACK");

      const message = (!sdbgPayload1.success ? sdbgPayload1 : sdbgPayload2).message || Message.VALIDATION_UNSUCCESSFULL;
      return resSend(res, false, 400, message, { sdbgPayload1, sdbgPayload2 }, null);
    }

    // Insert SDBG master
    const qb1 = generateQuery(INSERT, SDBG, sdbgPayload1.data);

    await poolQuery({
      client,
      query: qb1.q,
      values: qb1.val,
    });

    // Insert SDBG entry (re-submission replaces the rejected entry of the same reference no)
    const qb2 = resubmitRef
      ? generateQuery(UPDATE, SDBG_ENTRY, sdbgPayload2.data, { purchasing_doc_no: payload.purchasing_doc_no, reference_no })
      : generateQuery(INSERT, SDBG_ENTRY, sdbgPayload2.data);

    await poolQuery({
      client,
      query: qb2.q,
      values: qb2.val,
    });

    await client.query("COMMIT");

    // BG amount warning
    const warning = await getBgAmountWarning(client, payload.purchasing_doc_no, payload.bg_ammount);

    // Notification
    if (submitter.onBehalf) {
      notifyOnBehalf(BG_SUBMITTED_ON_BEHALF, payload.purchasing_doc_no, payload);
    } else {
      handelEmail(payload, tokenData);
    }

    return resSend(
      res,
      true,
      200,
      Message.DATA_SEND_SUCCESSFULL,
      {
        reference_no,
        warning,
      },
      null,
    );
  } catch (error) {
    console.error("submitSDBG ERROR:", {
      message: error.message,
      code: error.code,
      detail: error.detail,
      column: error.column,
      constraint: error.constraint,
      table: error.table,
      stack: error.stack,
    });

    if (client) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("ROLLBACK ERROR:", rollbackError.message);
      }
    }

    return resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, null, null);
  } finally {
    if (client) {
      client.release();
    }
  }
};

const getSDBGData = async (req, res) => {
  try {
    if (!req.query.poNo) {
      return resSend(res, true, 200, "Please send PO Number.", null, null);
    }

    const Q = `SELECT * FROM ${SDBG} WHERE purchasing_doc_no = $1 order by created_at DESC`;
    const result = await getQuery({
      query: Q,
      values: [req.query.poNo],
    });

    return resSend(res, true, 200, "data fetch successfully.", result, null);
  } catch (error) {
    return resSend(res, false, 400, "Data not fetch!!", error, null);
  }
};

const getSdbgEntry = async (req, res) => {
  try {
    const tokenData = { ...req.tokenData };

    if (!req.query.poNo) {
      return resSend(res, true, 200, "Please send PO Number.", null, null);
    }
    const { poNo, reference_no } = req.query;

    const qb1 = new QueryBuilder("sdbg_entry AS t1");
    qb1.select(["t1.*", "t2.reference_no"]);
    qb1.joinTable("LEFT", " sdbg AS t2", "t2.reference_no= t1.reference_no");
    qb1.where("t1.purchasing_doc_no", "=", poNo);
    qb1.where("t2.reference_no", "=", reference_no);

    const dealingOfficer = await checkIsDealingOfficer(poNo, tokenData.vendor_code);

    if (tokenData.department_id === USER_TYPE_HSL_FINANCE && tokenData.internal_role_id === ASSIGNER) {
      qb1.where("t2.status", "=", FORWARD_TO_FINANCE);
    } else if (tokenData.department_id === USER_TYPE_HSL_FINANCE) {
      qb1.where("t2.status", "=", ASSIGNED);
      qb1.where("t2.assigned_to", "=", tokenData.vendor_code);
    } else if (dealingOfficer !== 1) {
      return resSend(res, false, 200, "You are not authorized.", null, null);
    }
    const getSdbgEntryQuery = qb1.toJSON();
    const result = await getQuery({ query: getSdbgEntryQuery.sql, values: getSdbgEntryQuery.params });

    resSend(res, true, 200, Message.DATA_FETCH_SUCCESSFULL, result[0], null);
  } catch (error) {
    console.error("GET SDBG ENTRY ERROR", error.message, error);
    resSend(res, false, 400, Message.DATA_FETCH_ERROR, null, null);
  }
};

/**
 * Finance Officer the nodal point assigned this BG reference to (latest ASSIGNED row).
 * Falls back to the old PO-level assignment rows (reference_no "SDBG ASSIGNED").
 */
const getAssignedFinanceOfficer = async (client, purchasing_doc_no, reference_no) => {
  const q = `SELECT assigned_to FROM ${SDBG}
             WHERE purchasing_doc_no = $1 AND status = $3 AND last_assigned = 1 AND reference_no IN ($2, 'SDBG ASSIGNED')
             ORDER BY (reference_no = $2) DESC, created_at DESC LIMIT 1`;
  const result = await poolQuery({ client, query: q, values: [purchasing_doc_no, reference_no, ASSIGNED] });
  return result[0]?.assigned_to || null;
};

const checkIsDealingOfficer = async (purchasing_doc_no, vendor_code) => {
  const query = `SELECT COUNT(EBELN) AS man_no FROM ${EKKO} WHERE EBELN = $1 AND ERNAM = $2`;
  const result = await getQuery({
    query: query,
    values: [purchasing_doc_no, vendor_code],
  });
  return result[0].man_no;
};

const sdbgSubmitByDealingOfficer = async (req, res) => {
  try {
    const client = await poolClient();
    try {
      const tokenData = { ...req.tokenData };

      const { ...obj } = req.body;

      if (
        !obj ||
        typeof obj !== "object" ||
        !Object.keys(obj).length ||
        !obj.purchasing_doc_no ||
        obj.purchasing_doc_no == "" ||
        !obj.reference_no ||
        obj.reference_no == "" ||
        !obj.status ||
        !obj.remarks ||
        obj.remarks == ""
      ) {
        return resSend(res, false, 200, "INVALID PAYLOAD", null, null);
      }

      if (obj.status != FORWARD_TO_FINANCE && obj.status != REJECTED) {
        return resSend(res, false, 200, "PLEASE SEND A VALID STATUS", null, null);
      }
      const isDO = await checkIsDealingOfficer(obj.purchasing_doc_no, tokenData.vendor_code);

      if (isDO === 0) {
        return resSend(res, false, 200, "Please Login as dealing officer.", null, null);
      }

      // Once forwarded to Finance (or rejected / accepted) the Dealing Officer can no longer act
      const latest = await getLatestSdbg(client, obj.purchasing_doc_no, obj.reference_no);
      if (!DO_ACTIONABLE.includes(latest?.status)) {
        return resSend(res, false, 200, `This BG is ${latest?.status || "not found"}. No action is pending with the Dealing Officer.`, null, null);
      }
      if (obj.status === REJECTED && !String(obj.reject_reason || "").trim()) {
        return resSend(res, false, 200, "Please give the reason for rejecting the BG.", null, null);
      }
      const financeOfficer = obj.status === FORWARD_TO_FINANCE ? await getAssignedFinanceOfficer(client, obj.purchasing_doc_no, obj.reference_no) : null;
      if (obj.status === FORWARD_TO_FINANCE) {
        if (
          !obj.bank_addr1 ||
          obj.bank_addr1 == "" ||
          !obj.bank_city ||
          obj.bank_city == "" ||
          !obj.bank_name ||
          obj.bank_name == "" ||
          !obj.bank_email ||
          obj.bank_email == "" ||
          !obj.bank_pin_code ||
          obj.bank_pin_code == "" ||
          !obj.bg_ammount ||
          obj.bg_ammount == null ||
          !obj.bg_date ||
          obj.bg_date == null ||
          !obj.bg_no ||
          obj.bg_no == "" ||
          !obj.bg_recived_date ||
          obj.bg_recived_date == null ||
          !obj.bg_type ||
          obj.bg_type == null ||
          !obj.bg_mode ||
          !obj.currency ||
          !obj.claim_priod ||
          obj.claim_priod == "" ||
          !obj.validity_date ||
          obj.validity_date == null
        ) {
          return resSend(res, false, 200, `INVALID PAYLOAD WHEN ${FORWARD_TO_FINANCE}`, null, null);
        }
        // Bank PIN code and BG amount are numeric
        if (!/^[1-9]\d{5}$/.test(String(obj.bank_pin_code).trim())) {
          return resSend(res, false, 200, "Bank Pincode must be a 6-digit number.", null, null);
        }
        if (!/^\d+(\.\d{1,2})?$/.test(String(obj.bg_ammount).trim()) || !(Number(obj.bg_ammount) > 0)) {
          return resSend(res, false, 200, "BG Amount must be a number greater than 0.", null, null);
        }
        const detailsError = bgBankDetailsError(obj) || bgDatesError(obj.validity_date, obj.claim_priod);
        if (detailsError) {
          return resSend(res, false, 200, detailsError, null, null);
        }
        let sdbgQueryInsert = await insertSdbgEntrySave(SDBG_ENTRY, obj, tokenData);
        if (!sdbgQueryInsert) {
          return resSend(res, false, 201, "Data not insert in sdbg Entry table!!", null, null);
        }

        // BG_ENTRY_BY_DO
        const deleteSdbgSaveQuery = `DELETE FROM ${SDBG_SAVE} WHERE reference_no = $1`;
        await poolQuery({
          client,
          query: deleteSdbgSaveQuery,
          values: [obj.reference_no],
        });
        handelEmail({ ...obj, assigned_to: financeOfficer }, tokenData);
      }

      const Q = `SELECT file_name,file_path,action_type,vendor_code,bg_no FROM ${SDBG} WHERE purchasing_doc_no = $1 AND reference_no = $2 ORDER BY created_at DESC LIMIT 1`;
      let sdbgResult = await poolQuery({
        client,
        query: Q,
        values: [obj.purchasing_doc_no, obj.reference_no],
      });
      let sdbgDataResult = sdbgResult[0];
      // Forwarded BGs go to the Finance nodal point, who assigns a Finance Officer once;
      // a re-submitted BG goes straight back to the officer already assigned
      const forwardTo = financeOfficer || FINANCE_NODAL;
      const insertPayloadForSdbg = {
        reference_no: obj.reference_no,
        purchasing_doc_no: obj.purchasing_doc_no,
        ...sdbgDataResult,
        remarks: obj.status === REJECTED ? `Rejected by Dealing Officer: ${String(obj.reject_reason).trim()}` : `BG entry forwarded to Finance.`,
        status: obj.status,
        assigned_from: tokenData.vendor_code,
        assigned_to: obj.status == REJECTED ? sdbgDataResult?.vendor_code : forwardTo,
        created_at: getEpochTime(),
        created_by_name: "Dealing officer",
        created_by_id: tokenData.vendor_code,
        updated_by: "HSL",
        action_by: tokenData.vendor_code,
        action_on: obj.status == REJECTED ? sdbgDataResult?.vendor_code : forwardTo,
      };

      let insertsdbg_q = generateQuery(INSERT, SDBG, insertPayloadForSdbg);
      let sdbgQuery = await poolQuery({
        client,
        query: insertsdbg_q["q"],
        values: insertsdbg_q["val"],
      });

      if (obj.status === REJECTED) {
        await poolQuery({
          client,
          query: `UPDATE ${SDBG_ENTRY} SET status = $1 WHERE purchasing_doc_no = $2 AND reference_no = $3`,
          values: [REJECTED, obj.purchasing_doc_no, obj.reference_no],
        });
        handelEmail({ ...insertPayloadForSdbg }, tokenData);
      }

      let msg =
        obj.status === REJECTED
          ? `This BG is Rejected and returned to the vendor.`
          : financeOfficer
          ? `Forwarded to Finance Officer ${financeOfficer} successfully!`
          : `Forwarded to Finance nodal point successfully!`;
      const warning = obj.status === FORWARD_TO_FINANCE ? await getBgAmountWarning(client, obj.purchasing_doc_no, obj.bg_ammount) : null;
      return resSend(res, true, 200, msg, { ...sdbgQuery[0], warning }, null);
    } catch (error) {
      console.error(error);
      return resSend(res, false, 201, "Data not insert!!", error, null);
    } finally {
      client.release();
    }
  } catch (error) {
    console.error("[error]", error);
    resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, null);
  }
};

const sdbgUpdateByFinance = async (req, res) => {
  const tokenData = { ...req.tokenData };
  const { ...obj } = req.body;
  let client;
  try {
    client = await poolClient();
    if (!obj.purchasing_doc_no || obj.purchasing_doc_no == "" || !obj.remarks || obj.remarks == "" || !obj.status || obj.status == "") {
      return resSend(res, false, 200, "please send a valid payload!", null, null);
    }

    if (tokenData.department_id != FINANCE) {
      return resSend(res, false, 200, "please login as finance!", null, null);
    }
    if (!obj.reference_no) {
      return resSend(res, false, 200, "please send a valid reference no!", null, null);
    }
    const isNodal = tokenData.internal_role_id == ASSIGNER;

    // Finance nodal point assigns the forwarded BG to a Finance Officer
    if (obj.status == ASSIGNED) {
      if (!isNodal) {
        return resSend(res, false, 200, "Only the Finance nodal point can assign a BG.", null, null);
      }
      if (!obj.assigned_to) {
        return resSend(res, false, 200, "Please choose a Finance Officer to assign.", null, null);
      }
      const forwarded = await poolQuery({
        client,
        query: `SELECT file_name, file_path, action_type, vendor_code, bg_no FROM ${SDBG} WHERE purchasing_doc_no = $1 AND reference_no = $2 AND status = $3 ORDER BY created_at DESC LIMIT 1`,
        values: [obj.purchasing_doc_no, obj.reference_no, FORWARD_TO_FINANCE],
      });
      if (!forwarded.length) {
        return resSend(res, false, 200, "This BG is not forwarded to Finance yet.", null, null);
      }
      // A BG is assigned to one Finance Officer only, once
      const currentOfficer = await getAssignedFinanceOfficer(client, obj.purchasing_doc_no, obj.reference_no);
      if (currentOfficer) {
        return resSend(res, false, 200, `The BG is already assigned to ${currentOfficer}. It can't be reassigned.`, null, null);
      }
      const latest = await getLatestSdbg(client, obj.purchasing_doc_no, obj.reference_no);
      if (latest?.status !== FORWARD_TO_FINANCE) {
        return resSend(res, false, 200, `This BG is ${latest?.status || "not found"}. Only a BG forwarded to Finance can be assigned.`, null, null);
      }

      await client.query("BEGIN");
      await poolQuery({
        client,
        query: `UPDATE ${SDBG} SET last_assigned = 0 WHERE purchasing_doc_no = $1 AND reference_no = $2`,
        values: [obj.purchasing_doc_no, obj.reference_no],
      });
      const assignPayload = {
        ...forwarded[0],
        purchasing_doc_no: obj.purchasing_doc_no,
        reference_no: obj.reference_no,
        status: ASSIGNED,
        remarks: obj.remarks,
        assigned_from: tokenData.vendor_code,
        assigned_to: obj.assigned_to,
        action_by: tokenData.vendor_code,
        action_on: obj.assigned_to,
        last_assigned: 1,
        created_at: getEpochTime(),
        created_by_name: "finance nodal point",
        created_by_id: tokenData.vendor_code,
        updated_by: "HSL",
      };
      const assignQuery = generateQuery(INSERT, SDBG, assignPayload);
      await poolQuery({ client, query: assignQuery.q, values: assignQuery.val });
      await client.query("COMMIT");

      handelEmail(assignPayload, tokenData);
      return resSend(res, true, 200, `The BG is ASSIGNED successfully.`, null, null);
    }

    // Accept / reject / hold / return: the assigned Finance Officer (or the nodal point)
    if (!isNodal) {
      const assignedOfficer = await getAssignedFinanceOfficer(client, obj.purchasing_doc_no, obj.reference_no);
      if (assignedOfficer !== tokenData.vendor_code) {
        return resSend(res, false, 200, "This BG is not assigned to you!", null, null);
      }
    }
    if (![APPROVED, REJECTED, RETURN_TO_DO, HOLD].includes(obj.status)) {
      return resSend(res, false, 200, "Please send a valid status.", null, null);
    }
    // Only a BG pending with Finance can be acted on; a held BG can only be received
    const latest = await getLatestSdbg(client, obj.purchasing_doc_no, obj.reference_no);
    if (!FINANCE_ACTIONABLE.includes(latest?.status)) {
      return resSend(res, false, 200, `This BG is ${latest?.status || "not found"}. No action is pending with Finance.`, null, null);
    }
    if (latest.status === HOLD && obj.status != APPROVED) {
      return resSend(res, false, 200, `YOU CAN ONLY RECIVED WHEN BG IS HOLD.`, null, null);
    }

    await client.query("BEGIN");
    const get_sdbg_entry_query = `SELECT * FROM ${SDBG_ENTRY} WHERE purchasing_doc_no = $1 AND reference_no = $2`;
    let get_sdbg_entry_data = await poolQuery({
      client,
      query: get_sdbg_entry_query,
      values: [obj.purchasing_doc_no, obj.reference_no],
    });

    const star = `file_name,file_path,vendor_code,action_type,bg_no`;

    const get_sdbg_query = `SELECT ${star} FROM ${SDBG} WHERE purchasing_doc_no = $1 AND reference_no = $2`;
    const action_type_with_vendor_code = await poolQuery({
      client,
      query: get_sdbg_query,
      values: [obj.purchasing_doc_no, obj.reference_no],
    });

    const check_it_forward_to_finance = `SELECT COUNT(status) AS count_val FROM ${SDBG} WHERE purchasing_doc_no = $1 AND status = $2`;

    const result = await poolQuery({
      client,
      query: check_it_forward_to_finance,
      values: [obj.purchasing_doc_no, FORWARD_TO_FINANCE],
    });

    if (result[0].count_val == 0) {
      return resSend(res, true, 200, "This po is not forward to finance.Please contact with dealing officer.", null, null);
    }

    // Unique BG Tracking Number is system-generated on acceptance (APPROVED/HOLD),
    // never taken from the client. Re-use one already generated during an earlier HOLD.
    let uFile;
    if (obj.status === RETURN_TO_DO) {
      uFile = null;
    } else if (obj.status === APPROVED || obj.status === "HOLD") {
      uFile = get_sdbg_entry_data[0]?.bg_file_no || create_reference_no("BGT", tokenData.vendor_code);
    } else {
      uFile = get_sdbg_entry_data[0]?.bg_file_no || null;
    }

    // Rejected BGs go back to the vendor, returned ones to the Dealing Officer
    const nextOn =
      obj.status === REJECTED
        ? action_type_with_vendor_code[0]?.vendor_code
        : obj.status === RETURN_TO_DO
        ? (await getPoDetails(client, { ebeln: obj.purchasing_doc_no }, "ernam"))?.ernam
        : null;
    const insertPayloadForSdbg = {
      reference_no: obj.reference_no,
      purchasing_doc_no: obj.purchasing_doc_no,
      remarks: obj.remarks,
      status: obj.status,
      assigned_from: tokenData.vendor_code,
      assigned_to: nextOn,
      action_by: tokenData.vendor_code,
      action_on: nextOn,
      action_type: action_type_with_vendor_code[0]?.action_type,
      vendor_code: action_type_with_vendor_code[0]?.vendor_code,
      file_name: action_type_with_vendor_code[0]?.file_name,
      file_path: action_type_with_vendor_code[0]?.file_path,
      last_assigned: 0,
      created_at: getEpochTime(),
      created_by_name: "finance dept",
      created_by_id: tokenData.vendor_code,
      updated_by: "HSL",
      bg_no: action_type_with_vendor_code[0]?.bg_no,
    };
    const insertsdbg_q = generateQuery(INSERT, SDBG, insertPayloadForSdbg);

    let sdbgQuery = await poolQuery({
      client,
      query: insertsdbg_q["q"],
      values: insertsdbg_q["val"],
    });

    // bg_file_no and the bank fields are email-only fields, not sdbg table columns
    handelEmail(
      {
        ...insertPayloadForSdbg,
        bg_file_no: uFile,
        bank_email: get_sdbg_entry_data[0]?.bank_email,
        confirm_bank_email: get_sdbg_entry_data[0]?.confirm_bank_email,
        bank_name: get_sdbg_entry_data[0]?.bank_name,
      },
      tokenData,
    );
    const whereCondition = {
      purchasing_doc_no: obj.purchasing_doc_no,
      reference_no: obj.reference_no,
    };

    const { q, val } = generateQuery(UPDATE, SDBG_ENTRY, { status: obj.status, bg_file_no: uFile }, whereCondition);

    await poolQuery({
      client,
      query: q,
      values: val,
    });
    if (obj.status === RETURN_TO_DO) {
      await client.query("COMMIT");
      return resSend(res, true, 200, "this is return to do.", null, null);
    }

    if (
      insertPayloadForSdbg.status == APPROVED &&
      (action_type_with_vendor_code[0]?.action_type == ACTION_SDBG ||
        action_type_with_vendor_code[0]?.action_type == ACTION_IB ||
        action_type_with_vendor_code[0]?.action_type == ACTION_DD)
    ) {
      const actual_subminission = await setActualSubmissionDate(insertPayloadForSdbg, MID_SDBG, tokenData, SUBMITTED);
      if (actual_subminission === false) {
        return resSend(res, false, 200, `error into data insertion taable ${ACTUAL_SUBMISSION_DB} `, null, null);
      }
    }

    if (insertPayloadForSdbg.status == APPROVED || insertPayloadForSdbg.status == "HOLD") {
      try {
        const get_po_date_query = `SELECT aedat FROM ${EKKO} WHERE EBELN = $1`;
        let get_po_date_data = await poolQuery({
          client,
          query: get_po_date_query,
          values: [obj.purchasing_doc_no],
        });

        get_sdbg_entry_data[0].po_date = getDateString(get_po_date_data[0].aedat);
        if (insertPayloadForSdbg.status == "HOLD") {
          get_sdbg_entry_data[0].confirmation = `No`;
        }

        await client.query("COMMIT");
      } catch (error) {
        console.error(error.message);
      }
    }

    return resSend(res, true, 200, `This BG is ${obj.status}.`, sdbgQuery, null);
  } catch (error) {
    console.error(error);
    return resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, error, null);
  } finally {
    client.release();
  }
};

// Finance Officers the nodal point can assign a BG to
const assigneeList = async (req, res) => {
  try {
    const tokenData = { ...req.tokenData };

    // Finance Nodal Point validation
    if (Number(tokenData.department_id) !== Number(FINANCE) || Number(tokenData.internal_role_id) !== Number(ASSIGNER)) {
      return resSend(res, false, 403, "Please Login as Finance nodal point.", null, null);
    }

    // Fetch Finance STAFF list
    const result = await getAssigneeList(FINANCE, STAFF);

    return resSend(res, true, 200, "SDBG assigneeList fetch successfully!", result || [], null);
  } catch (error) {
    console.error("Assignee List Error:", error);

    return resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, null);
  }
};

// Finance Officer currently assigned to a BG reference
const getCurrentAssignee = async (req, res) => {
  let client;
  try {
    if (!req.query.poNo || !req.query.reference_no) {
      return resSend(res, true, 200, "Please send PO Number and reference no.", null, null);
    }
    client = await poolClient();
    const assigned_to = await getAssignedFinanceOfficer(client, req.query.poNo, req.query.reference_no);
    resSend(res, true, 200, assigned_to ? "assigne fetched successfully" : "not assigend.", { assigned_to }, null);
  } catch (error) {
    console.error("Error executing the query:", error.message);
    resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, null);
  } finally {
    if (client) client.release();
  }
};

/**
 * PO BG terms (from SAP) for the BG screens: expected BG amount, Finance Officer,
 * warranty expiry and PO closure (shown to the DO when recommending a release).
 */
const getPoBgTermsDetails = async (req, res) => {
  let client;
  try {
    if (!req.query.poNo) {
      return resSend(res, false, 200, "Please send PO Number.", null, null);
    }
    client = await poolClient();
    const terms = await getPoBgTerms(client, req.query.poNo);
    const warning = req.query.bg_amount ? await getBgAmountWarning(client, req.query.poNo, req.query.bg_amount) : null;
    resSend(res, true, 200, Message.DATA_FETCH_SUCCESSFULL, { ...terms, warning }, null);
  } catch (error) {
    console.error("getPoBgTermsDetails error", error.message, error);
    resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, null);
  } finally {
    if (client) client.release();
  }
};

async function handelEmail(payload, tokenData) {
  let emailUserDetailsQuery;
  let emailUserDetails;
  let dataObj = payload;
  if (tokenData.user_type === USER_TYPE_VENDOR && (payload.status == SUBMITTED || payload.status == RE_SUBMITTED)) {
    // BG_UPLOAD_BY_VENDOR
    emailUserDetailsQuery = getUserDetailsQuery("do", "$1");
    emailUserDetails = await getQuery({
      query: emailUserDetailsQuery,
      values: [payload.purchasing_doc_no],
    });
    const emailUserDetails2 = await getQuery({
      query: getUserDetailsQuery("vendor_by_po", "$1"),
      values: [payload.purchasing_doc_no],
    });
    dataObj = { ...dataObj, vendor_name: emailUserDetails2[0]?.u_name };
    await sendMail(BG_UPLOAD_BY_VENDOR, dataObj, { users: emailUserDetails }, BG_UPLOAD_BY_VENDOR);
  }
  if (tokenData.dept_id != USER_TYPE_VENDOR && (payload.status == APPROVED || payload.status == REJECTED)) {
    // BG_RECEIVED -> notifies both Dealing Officer and Vendor that Finance has acted on the BG
    emailUserDetailsQuery = getUserDetailsQuery("vendor_and_do", "$1");
    emailUserDetails = await getQuery({
      query: emailUserDetailsQuery,
      values: [payload.purchasing_doc_no],
    });
    const vendorDetail = emailUserDetails.find((u) => u.u_type === "vendor");
    dataObj = { ...dataObj, vendor_name: vendorDetail?.u_name };
    await sendMail(BG_RECEIVED, dataObj, { users: emailUserDetails }, BG_RECEIVED);

    // On acceptance only, send the confirmation to the issuing and confirming banks, copying Vendor, Dealing Officer and Finance Officer
    if (payload.status == APPROVED && payload.bank_email) {
      const fiOfficerDetails = await getQuery({
        query: getUserDetailsQuery("bg_assignee", "$1"),
        values: [tokenData.vendor_code],
      });
      const fiOfficer = fiOfficerDetails.map((u) => ({ ...u, u_type: "finance_officer" }));
      await sendMail(
        BG_APPROVED_BANK_CONFIRM,
        dataObj,
        { users: [...bankMailUsers(payload), ...emailUserDetails, ...fiOfficer] },
        BG_APPROVED_BANK_CONFIRM,
      );
    }
  }
  if (tokenData.dept_id != USER_TYPE_VENDOR && payload.status == ASSIGNED) {
    emailUserDetails = await getQuery({
      query: getUserDetailsQuery("bg_assignee", "$1"),
      values: [payload.assigned_to],
    });
    await sendMail(BG_ASSIGN, dataObj, { users: emailUserDetails }, BG_ASSIGN);
  }
  if (tokenData.dept_id != USER_TYPE_VENDOR && payload.status == RETURN_TO_DO) {
    // BG_ACCEPT_REJECT
    emailUserDetailsQuery = getUserDetailsQuery("do", "$1");
    emailUserDetails = await getQuery({
      query: emailUserDetailsQuery,
      values: [payload.purchasing_doc_no],
    });
    await sendMail(BG_RETURN_TO_DO, dataObj, { users: emailUserDetails }, BG_RETURN_TO_DO);
  }
  if (tokenData.dept_id != USER_TYPE_VENDOR && payload.status == FORWARD_TO_FINANCE) {
    emailUserDetails = await getQuery({ query: getUserDetailsQuery("finance_nodal") });
    await sendMail(BG_ENTRY_BY_DO, dataObj, { users: emailUserDetails }, BG_ENTRY_BY_DO);
    // A re-submitted BG goes back to the Finance Officer already assigned
    if (payload.assigned_to && payload.assigned_to !== FINANCE_NODAL) {
      const officer = await getQuery({ query: getUserDetailsQuery("bg_assignee", "$1"), values: [payload.assigned_to] });
      await sendMail(BG_ASSIGN, dataObj, { users: officer }, BG_ASSIGN);
    }
  }
}

// eslint-disable-next-line no-unused-vars
async function sendBgToSap(payload, id) {
  let status = false;

  try {
    const host = `${process.env.SAP_HOST_URL}` || " ";
    const postUrl = `${host}/sap/bc/zobps_sdbg_ent`;
    let modified = await zfi_bgm_1_Payload(payload);
    const postResponse = await makeHttpRequest(postUrl, "POST", modified);

    if (postResponse.statusCode && postResponse.statusCode >= 200 && postResponse.statusCode <= 226) {
      status = true;
    }
    console.log("POST Response from the server:", postResponse);
  } catch (error) {
    console.error("Error making the request:", error);
  } finally {
    return status;
  }
}

// NOTE: BG Extension and Release are now handled end-to-end by bgExtensionController.js
// (table sdbg_extension) rather than here. The old, never-routed draft of that workflow
// that used to live in this file (BGextensionRelease/recommendationBGextensionRelease/
// UpdateBGextensionRelease + sdbg_recommendation) has been removed.

async function GetspecificBG(req, res) {
  const { reference_no, purchasing_doc_no } = req.body;

  if (reference_no && purchasing_doc_no) {
    try {
      let filterdata = `SELECT * FROM sdbg_entry WHERE reference_no = $1 AND purchasing_doc_no = $2`;
      const { rows } = await query({
        query: filterdata,
        values: [reference_no, purchasing_doc_no],
      });

      resSend(res, true, 200, "BG fetched successfully", rows, null);
    } catch (error) {
      console.error("Error executing the query:", error.message);
      return resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, null);
    }
  } else {
    return resSend(res, false, 400, "reference_no and purchasing_doc_no are required", null, null);
  }
}

async function insertSdbgSave(req, res) {
  let client;
  try {
    client = await poolClient();
    const tokenData = { ...req.tokenData };

    const { ...obj } = req.body;

    if (
      !obj ||
      typeof obj !== "object" ||
      !Object.keys(obj).length ||
      !obj.purchasing_doc_no ||
      obj.purchasing_doc_no == "" ||
      !obj.reference_no ||
      obj.reference_no == "" ||
      !obj.status ||
      !obj.remarks ||
      obj.remarks == ""
    ) {
      return resSend(res, false, 200, "INVALID PAYLOAD", null, null);
    }
    if (obj.status != SAVED) {
      return resSend(res, false, 200, "PLEASE SEND A VALID STATUS", null, null);
    }
    const isDO = await checkIsDealingOfficer(obj.purchasing_doc_no, tokenData.vendor_code);

    if (isDO === 0) {
      return resSend(res, false, 200, "Please Login as dealing officer.", null, null);
    }

    const latest = await getLatestSdbg(client, obj.purchasing_doc_no, obj.reference_no);
    if (!DO_ACTIONABLE.includes(latest?.status)) {
      return resSend(res, false, 200, `This BG is ${latest?.status || "not found"}. No action is pending with the Dealing Officer.`, null, null);
    }

    let sdbgEntryQuery = await insertSdbgEntrySave(SDBG_SAVE, obj, tokenData);

    if (sdbgEntryQuery.error) {
      return resSend(res, false, 201, "BG has been saved successfully.", sdbgEntryQuery.error, null);
    }

    resSend(res, true, 200, `The BG has been saved.`, sdbgEntryQuery, null);
  } catch (error) {
    console.error("error", error);
    resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, null);
  } finally {
    if (client) client.release();
  }
}

async function getSdbgSave(req, res) {
  try {
    const tokenData = req.tokenData;

    if (!req.query.reference_no) {
      return resSend(res, false, 200, "Please send valid reference_no!.", null, null);
    }
    if (tokenData.user_type === USER_TYPE_VENDOR) {
      return resSend(res, false, 200, "Please login as valid user!.", null, null);
    }

    const getSSdbgSaveQuery = `SELECT * FROM ${SDBG_SAVE} WHERE reference_no = $1 AND man_no = $2`;
    const resgetSdbgSave = await getQuery({
      query: getSSdbgSaveQuery,
      values: [req.query.reference_no, tokenData.vendor_code],
    });

    resSend(res, true, 200, "BG saved data fetched successfully.", resgetSdbgSave, null);
  } catch (err) {
    console.error("data not fetched", err);
    resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, null, null);
  }
}

async function getingFileNo(req, res) {
  try {
    const tokenData = req.tokenData;

    if (!req.query.reference_no || !req.query.poNo) {
      return resSend(res, false, 200, "Please send valid payload!.", null, null);
    }
    if (tokenData.user_type === USER_TYPE_VENDOR) {
      return resSend(res, false, 200, "Please login as valid user!.", null, null);
    }

    const getFileQuery = `SELECT bg_file_no FROM ${SDBG_ENTRY} WHERE reference_no = $1 AND purchasing_doc_no = $2`;
    const resgetSdbgSave = await getQuery({
      query: getFileQuery,
      values: [req.query.reference_no, req.query.poNo],
    });
    let data;
    let msg;
    if (resgetSdbgSave.length > 0 && resgetSdbgSave[0].bg_file_no != null) {
      data = resgetSdbgSave[0].bg_file_no;
      msg = "BG File fetched successfully.";
    } else {
      data = null;
      msg = "No File found.";
    }
    resSend(res, true, 200, msg, data, null);
  } catch (err) {
    console.error("data not fetched", err);
    resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, null, null);
  }
}

async function update_in_all_obps_sdbgs_table(payload) {
  let client;
  try {
    client = await poolClient();
    if (payload.FILE_NO && payload.REF_NO && payload.PO_NUMBER) {
      const status = payload.RELEASE_DATE && parseInt(payload.RELEASE_DATE) ? "RELEASE" : "EXTENTION";
      let whereCondition;

      const sdbg_entry_payload = {
        extension_date1: sapToGetEpochTime(payload.EXTENTION_DATE1),
        extension_date2: sapToGetEpochTime(payload.EXTENTION_DATE2),
        extension_date3: sapToGetEpochTime(payload.EXTENTION_DATE3),
        extension_date4: sapToGetEpochTime(payload.EXTENTION_DATE4),
        extension_date5: sapToGetEpochTime(payload.EXTENTION_DATE5),
        extension_date6: sapToGetEpochTime(payload.EXTENTION_DATE6),
        release_date: sapToGetEpochTime(payload.RELEASE_DATE),
        status: status,
      };
      whereCondition = {
        purchasing_doc_no: payload.PO_NUMBER,
        reference_no: payload.REF_NO,
        bg_file_no: payload.FILE_NO,
      };
      const sdbg_entry_query = generateQuery(UPDATE, SDBG_ENTRY, sdbg_entry_payload, whereCondition);
      await poolQuery({
        client,
        query: sdbg_entry_query["q"],
        values: sdbg_entry_query["val"],
      });
      const sdbg_recommendation_payload = {
        status: status,
      };
      const SdbgRecommendationQuery = generateQuery(UPDATE, SDBG_RECOMMENDATION, sdbg_recommendation_payload, whereCondition);
      await poolQuery({
        client,
        query: SdbgRecommendationQuery["q"],
        values: SdbgRecommendationQuery["val"],
      });
      const Q = `SELECT file_name,file_path,action_type,vendor_code FROM ${SDBG} WHERE purchasing_doc_no = $1 AND reference_no = $2`;
      let sdbgResult = await poolQuery({
        client,
        query: Q,
        values: [payload.PO_NUMBER, payload.REF_NO],
      });
      let sdbgDataResult = sdbgResult[0];
      const insertPayloadForSdbg = {
        reference_no: payload.REF_NO,
        purchasing_doc_no: payload.PO_NUMBER,
        ...sdbgDataResult,
        remarks: `This BG is ${status} from SAP.`,
        status: status,
        created_at: getEpochTime(),
        created_by_name: "SAP Finaance.",
        created_by_id: `600200`,
        updated_by: "HSL",
      };

      let insertsdbg_q = generateQuery(INSERT, SDBG, insertPayloadForSdbg);
      await poolQuery({
        client,
        query: insertsdbg_q["q"],
        values: insertsdbg_q["val"],
      });
    }
  } catch (err) {
    console.error("data not fetched", err);
  } finally {
    if (client) client.release();
  }
}

async function checkIsDEO(req, res) {
  try {
    const tokenData = req.tokenData;

    if (!req.query.manNo) {
      return resSend(res, false, 200, "Please send valid Man No!.", null, null);
    }
    if (tokenData.user_type === USER_TYPE_VENDOR) {
      return resSend(res, false, 200, "Please login as valid user!.", null, null);
    }

    const checkDEO = `SELECT COUNT(*) AS check FROM ${EMPLAYEE_MASTER_PA0002} WHERE persg = $1 AND pernr = $2`;
    const resCheckDEO = await getQuery({
      query: checkDEO,
      values: ["DE", req.query.manNo],
    });
    let resData;

    if (resCheckDEO && resCheckDEO[0].check === "0") {
      resData = false;
    } else {
      resData = true;
    }

    resSend(res, true, 200, "BG saved data fetched successfully.", resData, null);
  } catch (err) {
    console.error("data not fetched", err);
    resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, null, null);
  }
}

module.exports = {
  submitSDBG,
  getSdbgEntry,
  getPoBgTermsDetails,
  assigneeList,
  getCurrentAssignee,
  sdbgSubmitByDealingOfficer,
  sdbgUpdateByFinance,
  checkIsDealingOfficer,
  getAssignedFinanceOfficer,
  getSDBGData,
  GetspecificBG,
  insertSdbgSave,
  getSdbgSave,
  getingFileNo,
  update_in_all_obps_sdbgs_table,
  checkIsDEO,
};
