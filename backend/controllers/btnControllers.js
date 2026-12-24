/* eslint-disable no-undef */
/* eslint-disable no-unsafe-finally */
const { getQuery, poolClient, poolQuery } = require("../config/pgDbConfig");
const { makeHttpRequest } = require("../config/sapServerConfig");
const {
  INSERT,
  USER_TYPE_VENDOR,
  UPDATE,
  MID_SDBG,
  MID_ILMS,
  MID_QAP,
  MID_DRAWING,
  USER_TYPE_HSL_FINANCE,
  ACTION_DD,
  ACTION_IB,
  INVOICE_ENTRY_MANUAL,
  INVOICE_ENTRY_EXTRACT,
  PAYMENT_MODE_REGULAR,
  PAYMENT_MODE_TREDS,
  BILL_MODE_SIMPLE,
  BILL_MODE_ADVANCE,
  ASSIGNER,
  FINANCE_ACTION_APPROVE,
  FINANCE_ACTION_RETURN,
  BTN_DEDUCTION_TYPES,
} = require("../lib/constant");
const {
  BTN_RETURN_DO,
  BTN_FORWORD_FINANCE,
  BTN_UPLOAD_CHECKLIST,
  BTN_ASSIGN_TO_STAFF,
  BTN_REJECT,
  BTN_SUBMITTED_ON_BEHALF,
  BTN_FINANCE_APPROVED,
  BTN_REFORWARDED_FINANCE,
} = require("../lib/event");
const { resolveSubmitter, notifyOnBehalf, isDealingOfficer } = require("../services/onBehalf.services");
const { notifyPoUsers } = require("../services/poMail.services");
const { getSelectedGrns, listPoGrns, toStoredGrns, isGrnValueMatched, parseGrnNos } = require("../services/grnSelection.services");
const { getDeductionDefaults, validateDeductions, saveDeductions, getDeductions, getPoMaxLd } = require("../services/btnDeduction.services");
const { getBgRetention } = require("../services/btnRetention.services");
const { getBgInterest, lockBgInterest, bgInterestRow } = require("../services/btnBgInterest.services");
const {
  gstPercent,
  validateNotes,
  computeBillAmounts,
  checkNotesGst,
  noteRetention,
  checkBillGst,
  saveNotes,
  getNotes,
  saveNotesGstResult,
  getBillNotes,
} = require("../services/btnNotes.services");
const { postBillToSap, reverseSapDocument, SAP_ZFBC_PENDING } = require("../services/sapZfbc.services");
const { calculateMaterialLd } = require("../services/ldCalculation.services");
const { resSend } = require("../lib/resSend");
const {
  SUBMITTED,
  FORWARD_TO_FINANCE,
  REJECTED,
  ASSIGNED,
  STATUS_RECEIVED,
  SUBMIT_BY_DO,
  SUBMITTED_BY_DO,
  SUBMITTED_BY_VENDOR,
  F_STATUS_FORWARDED_TO_FINANCE,
  BTN_STATUS_BANK,
  BTN_STATUS_HOLD_TEXT,
  BTN_STATUS_PROCESS,
  BTN_STATUS_NOT_SUBMITTED,
  BTN_STATUS_DRETURN,
  SUBMITTED_BY_CAUTHORITY,
  BTN_STATUS_PAYMENT_DONE_TEXT,
  RETURN_TO_DO,
  APPROVED,
  BTN_STATUS_REVERSED,
} = require("../lib/status");
const { BTN_MATERIAL, BTN_LIST, BTN_MATERIAL_DO, BTN_ASSIGN } = require("../lib/tableName");
const { getEpochTime, getYyyyMmDd, generateQuery, generateInsertUpdateQuery } = require("../lib/utils");
const { sendMail } = require("../services/mail.services");
const { create_btn_no } = require("../services/po.services");
const {
  getSDBGApprovedFiles,
  getPBGApprovedFiles,
  fetchBTNListByPOAndBTNNum,
  getSDFiles,
  // updateInvoiceDate,
  calculateTotalGrnValue,
} = require("../utils/btnUtils");
const { convertToEpoch } = require("../utils/dateTime");
const { getUserDetailsQuery } = require("../utils/mailFunc");
const { checkTypeArr } = require("../utils/smallFun");
const Message = require("../utils/messages");
const { getGateEntryDetails, getGrnDetails, getIcgrnDetails, getAssociatePoList, checkInoiceFiles, getReturnedGrnDetails } = require("../services/btn.services");
const { getQueryForbtnSaveToSap } = require("../services/sap.btn.services");
const {
  // checkInvoice,
  findLiveBtnByVendorInvoice,
  getContractualDates,
  setContractualDateIntoPayload,
  getAactualDates,
  setAactualDateIntoPayload,
  materialBtnFinalPayload,
  materialBtnAssignPayload,
  materialBtnForwordToFinacePayload,
  materialBtnInitialPayload,
  updateMaterialBtn,
} = require("../services/btnMaterial.services");
// testing...
const { extractInvoiceData, ExtractionNotConfiguredError } = require("../services/invoice/invoiceExtraction.service");
const { verifyGSTRecord } = require("../services/invoice/gstVerification.service");
const { processExtractedInvoice } = require("../services/invoice/invoiceProcessing.service");

const fetchBTNByNum = async (req, res) => {
  const { id, btn_num } = req.query;
  if (!id || !btn_num) {
    return resSend(res, false, 200, "PO number or BTN number is missing, please refresh and retry!", null, null);
  }

  // Gate entry invoice date when the invoice no. is on a gate entry, else the date entered on the bill
  let btnQ = `SELECT btn.*, COALESCE(ge_d.inv_date::text, btn.invoice_date::text) as invoice_date FROM btn as btn
    LEFT JOIN LATERAL (
      SELECT inv_date FROM zmm_gate_entry_d
       WHERE ebeln = btn.purchasing_doc_no AND invno = btn.invoice_no AND inv_date IS NOT NULL
       LIMIT 1
    ) as ge_d ON TRUE
    WHERE purchasing_doc_no = $1 and btn_num = $2`;

  let result = await getQuery({
    query: btnQ,
    values: [id, btn_num],
  });

  result = result.map((el) => {
    if (el.icgrn_nos) {
      try {
        el.icgrn_nos = JSON.parse(el.icgrn_nos);
      } catch (error) {
        console.error("el.icgrn_nos parsing error", error);
      }
    }
    return el;
  });

  return resSend(res, true, 200, "ALL data from BTNs", result, null);
};

const fetchBTNByNumForDO = async (req, res) => {
  const { btn_num } = req.query;
  if (!btn_num) {
    return resSend(res, false, 200, "BTN number is missing, please refresh and retry!", null, null);
  }

  let btnDOQ = `SELECT * FROM ${BTN_MATERIAL_DO} WHERE btn_num = $1`;

  let doRes = await getQuery({
    query: btnDOQ,
    values: [btn_num],
  });

  return resSend(res, true, 200, "ALL data from BTNs", doRes, null);
};

const getBTNData = async (req, res) => {
  try {
    const { id } = req.query;
    // GET Contractual Dates from other Table
    let c_sdbg_date;
    let c_drawing_date;
    let c_qap_date;
    let c_ilms_date;
    let c_sdbg_date_q = `SELECT mid, plan_date as "PLAN_DATE", mtext as "MTEXT" FROM zpo_milestone WHERE ebeln = $1`;
    let c_dates = await getQuery({
      query: c_sdbg_date_q,
      values: [id],
    });
    checkTypeArr(c_dates) &&
      c_dates.forEach((item) => {
        if (Number(item.mid) === Number(MID_SDBG)) {
          c_sdbg_date = item.PLAN_DATE;
        } else if (Number(item.mid) === Number(MID_DRAWING)) {
          c_drawing_date = item.PLAN_DATE;
        } else if (Number(item.mid) === Number(MID_QAP)) {
          c_qap_date = item.PLAN_DATE;
        } else if (Number(item.mid) === Number(MID_ILMS)) {
          c_ilms_date = item.PLAN_DATE;
        }
      });

    // GET Actual Dates from other Table
    let a_sdbg_date;
    let a_drawing_date;
    let a_qap_date;
    let a_ilms_date;
    let a_sdbg_date_q = `SELECT milestoneid, actualsubmissiondate AS "PLAN_DATE", milestonetext AS "MTEXT" FROM actualsubmissiondate WHERE purchasing_doc_no = $1`;
    let a_dates = await getQuery({
      query: a_sdbg_date_q,
      values: [id],
    });
    checkTypeArr(a_dates) &&
      a_dates.forEach((item) => {
        if (Number(item.milestoneid) === Number(MID_SDBG)) {
          a_sdbg_date = item.PLAN_DATE;
        } else if (Number(item.milestoneid) === Number(MID_DRAWING)) {
          a_drawing_date = item.PLAN_DATE;
        } else if (Number(item.milestoneid) === Number(MID_QAP)) {
          a_qap_date = item.PLAN_DATE;
        } else if (Number(item.milestoneid) === Number(MID_ILMS)) {
          a_ilms_date = item.PLAN_DATE;
        }
      });

    let obj = {
      c_sdbg_date,
      c_drawing_date,
      c_qap_date,
      c_ilms_date,
      a_sdbg_date,
      a_drawing_date,
      a_qap_date,
      a_ilms_date,
    };

    // GET Approved SDBG by PO Number
    let sdbg_filename_result = await getSDBGApprovedFiles(id);

    if (checkTypeArr(sdbg_filename_result)) {
      obj = { ...obj, sdbg_filename: sdbg_filename_result };
    }
    let ib_filename = await getSDFiles(id, ACTION_IB);
    let dd_filename = await getSDFiles(id, ACTION_DD);

    obj = {
      ...obj,
      ib_filename,
      dd_filename,
    };

    // GET Approved SDBG by PO Number
    let pbg_filename_result = await getPBGApprovedFiles(id);

    if (checkTypeArr(pbg_filename_result)) {
      obj = { ...obj, pbg_filename: pbg_filename_result };
    }

    resSend(res, true, 200, "Succesfully fetched all data!", obj, null);
  } catch (error) {
    console.error(error);
    resSend(res, false, 200, "Something went wrong when fetching the dates!", null, null);
  }
};

const addToBTNList = async (data, status, client) => {
  let payload = {
    btn_num: data?.btn_num,
    purchasing_doc_no: data?.purchasing_doc_no,
    net_claim_amount: data?.net_claim_amount,
    net_payable_amount: data?.net_payable_amount,
    vendor_code: data?.vendor_code,
    created_at: data?.created_at,
    btn_type: data?.btn_type,
    assign_by: data?.assign_by || data?.vendor_code,
    assign_to: data?.assign_to,
    status: status,
    ...(data?.remarks ? { remarks: data.remarks } : {}),
  };
  let { q, val } = generateQuery(INSERT, BTN_LIST, payload);
  let res;
  if (!client) {
    res = await getQuery({ query: q, values: val });
  } else {
    res = await poolQuery({ client, query: q, values: val });
  }
  if (res?.length > 0) {
    return { status: true, data: res };
  }
  return { status: false, data: null };
};

// eslint-disable-next-line no-unused-vars
const insertUpdateToBTNList = async (client, data, status, isInserted) => {
  let payload = {
    btn_num: data?.btn_num,
    purchasing_doc_no: data?.purchasing_doc_no,
    net_claim_amount: data?.net_claim_amount,
    net_payable_amount: data?.net_payable_amount,
    vendor_code: data?.vendor_code,
    created_at: data?.created_at,
    btn_type: data?.btn_type,
    status: status,
    assign_by: data?.created_by,
    assign_to: data?.assign_to,
    remarks: data?.remarks,
  };

  let assign_q = generateQuery(INSERT, BTN_LIST, payload);

  let res = await poolQuery({
    client,
    query: assign_q.q,
    values: assign_q.val,
  });

  if (!res.error) {
    return { status: true, data: res };
  } else {
    return { status: false, data: null };
  }
};

const fetchBTNList = async (req, res) => {
  try {
    const { id } = req.query;
    if (!id) {
      return resSend(res, false, 200, "PO number is missing, please refresh and retry!", null, null);
    }

    let btn_list_q = `SELECT 
        LIST.BTN_NUM,
        LIST.PURCHASING_DOC_NO,
        LIST.NET_CLAIM_AMOUNT,
        LIST.NET_PAYABLE_AMOUNT,
        LIST.VENDOR_CODE,
        LIST.BTN_TYPE,
        LIST.STATUS,
        LIST.REMARKS,
        LIST.CREATED_AT,
        LIST.assign_by,
        LIST.assign_to,
        LIST.CREATED_AT,
        SERVICE_BTN.BILL_CERTIFING_AUTHORITY,
        SERVICE_BTN.DELEGATE_TO,
        SERVICE_BTN.DELEGATE_ACTION_BY,
        BTN_DO.SAP_MIRO_NO,
        BTN_DO.SAP_MIRO_FISCAL_YEAR,
        BTN_DO.SAP_F41_DOC,
        BTN_DO.SAP_F41_FISCAL_YEAR,
        BTN_DO.MIRO_REVERSAL_STATUS,
        BTN_DO.F41_REVERSAL_STATUS,
        BTN_DO.SAP_MIRO_REVERSAL_DOC_NO,
        BTN_DO.SAP_MIRO_REVERSAL_FISCAL_YEAR,
        BTN_DO.SAP_F41_REVERSAL_DOC_NO,
        BTN_DO.SAP_F41_REVERSAL_FISCAL_YEAR,
        COALESCE(BTN.INVOICE_NO, SERVICE_BTN.INVOICE_NO, btn_jcc.INVOICE_NO, btn_pbg.INVOICE_NO, btn_any_other_claim.letter_reference_no, btn_adv_bill_against_bg.INVOICE_NO) AS invoice_no,
        COALESCE(NULLIF(T_ASSIGN_BY.CNAME, ''), V_ASSIGN_BY.name) AS ASSIGN_BY_NAME,
        COALESCE(NULLIF(T_ASSIGN_TO.CNAME, ''), V_ASSIGN_TO.name) AS ASSIGN_TO_NAME,
        V_ASSIGN_BY.name AS V_ASSIGN_BY_NAME,
        V_ASSIGN_TO.name AS V_ASSIGN_TO_NAME
    FROM 
        BTN_LIST AS LIST
    LEFT JOIN 
        BTN AS BTN ON (LIST.BTN_NUM = BTN.BTN_NUM)
    LEFT JOIN 
      BTN_SERVICE_HYBRID AS SERVICE_BTN ON (LIST.BTN_NUM = SERVICE_BTN.BTN_NUM)
    LEFT JOIN 
      btn_jcc AS btn_jcc ON (LIST.BTN_NUM = btn_jcc.BTN_NUM)
    LEFT JOIN 
      btn_pbg AS btn_pbg ON (LIST.BTN_NUM = btn_pbg.BTN_NUM)
    LEFT JOIN 
      btn_any_other_claim AS btn_any_other_claim ON (LIST.BTN_NUM = btn_any_other_claim.BTN_NUM)
    LEFT JOIN 
      btn_adv_bill_against_bg AS btn_adv_bill_against_bg ON (LIST.BTN_NUM = btn_adv_bill_against_bg.BTN_NUM)
    LEFT JOIN
      BTN_DO AS BTN_DO ON (LIST.BTN_NUM = BTN_DO.BTN_NUM AND LIST.PURCHASING_DOC_NO = BTN_DO.PURCHASING_DOC_NO)
    LEFT JOIN 
        PA0002 AS T_ASSIGN_BY ON (T_ASSIGN_BY.PERNR::CHARACTER varying = LIST.ASSIGN_BY)
    LEFT JOIN 
        PA0002 AS T_ASSIGN_TO ON (T_ASSIGN_TO.PERNR::CHARACTER varying = LIST.ASSIGN_TO)
    LEFT JOIN 
        lfa1 AS V_ASSIGN_BY ON (V_ASSIGN_BY.lifnr::CHARACTER varying = LIST.ASSIGN_BY)
    LEFT JOIN 
        lfa1 AS V_ASSIGN_TO ON (V_ASSIGN_TO.lifnr::CHARACTER varying = LIST.ASSIGN_TO)
    WHERE 
        LIST.PURCHASING_DOC_NO = $1`;

    let btn_list = await getQuery({
      query: btn_list_q,
      values: [id],
    });
    if (btn_list.length > 0) {
      return resSend(res, true, 200, "BTN list has been fetched succesfully!", btn_list, null);
    } else {
      return resSend(res, true, 200, "No btn found", btn_list, null);
    }
  } catch (error) {
    console.error("[ERROR] fetch btn list", error);
    resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, null, null);
  }
};

//         // INSERT Data into btn List table

//       // INITIAL PAYLOAD VALIDATE AND SET INITIAL PAYLOAD

//         /**
//          * CALCULATION :
//          * GST AMT
//          * NET CLAIM AMOUNT
//          * NET WITH GST
//          */

//         // GET Contractual/actual Dates from other Table

//         // GET Actual Dates from other Table

//         // ASSAMBLE MORE DATA IN PAYLOAD DATA

//           net_claim_amount,
//           net_with_gst,

//           declaration1,
//           declaration2,
//           associated_po,

//         /**--------------------------DATA SAVING STARTED--------------------------- */

const submitBTN = async (req, res) => {
  let client; // Declare client outside so finally block can see it
  try {
    let {
      purchasing_doc_no,
      invoice_no,
      invoice_date,
      invoice_type,
      invoice_value,
      cgst,
      sgst,
      igst,
      associated_po,
      gst_no,
      company_name,
      grn_nos,
      invoice_entry_mode,
      bill_mode,
    } = req.body;

    const tokenData = req.tokenData;
    // SIMPLE: vendor uploads the invoice only, the DO selects GRNs. ADVANCE: vendor selects GRNs, values must match.
    const isAdvance = bill_mode === BILL_MODE_ADVANCE;
    const declaration1 = "I hereby declare that all the entries are correct";
    const declaration2 = "Whether HSN code, GSTIN, Tax rate is as per PO";

    // 1. START MANUAL TRANSACTION
    client = await poolClient();

    // 2. WHO SUBMITS: the vendor, or the PO's Dealing Officer on the vendor's behalf (LAN)
    const submitter = await resolveSubmitter(client, tokenData, purchasing_doc_no);
    if (!submitter.success) {
      return resSend(res, false, 200, submitter.message, null, null);
    }
    // BTN rows are always owned by the PO vendor; created_by_id keeps the actual user
    const ownerTokenData = { ...tokenData, vendor_code: submitter.vendorCode };

    // 3. INITIAL VALIDATION
    const initialPayload = materialBtnInitialPayload({ ...req.body, status: SUBMITTED_BY_VENDOR }, ownerTokenData);
    if (!initialPayload.success) {
      return resSend(res, false, 200, Message.INVALID_PAYLOAD, {}, initialPayload.errors);
    }
    const noteCheck = validateNotes(req.body.debit_credit_notes);
    if (!noteCheck.success) return resSend(res, false, 200, noteCheck.message, null, null);
    if (noteCheck.rows.length && !req.body.debit_credit_filename) {
      return resSend(res, false, 200, "Please upload the Debit/Credit Note file.", null, null);
    }

    await client.query("BEGIN");

    // 4. DUPLICATE CHECK: same vendor + same invoice number on any PO (unless rejected)
    const liveBtn = await findLiveBtnByVendorInvoice(client, invoice_no, submitter.vendorCode);
    if (liveBtn) {
      await client.query("ROLLBACK");
      return resSend(res, false, 200, `Invoice number ${invoice_no} is already used in BTN ${liveBtn.btn_num} (PO ${liveBtn.purchasing_doc_no}).`, null, null);
    }

    // 5. ADVANCE: selected GRNs (may span gate entries) and GRN total must equal the invoice basic value.
    //    SIMPLE: no GRNs yet - the Dealing Officer selects them before forwarding.
    let resICGRN = { grns: [], gate_entry_no: "", gate_entry_date: "" };
    if (isAdvance) {
      const selectedGrns = await getSelectedGrns(client, purchasing_doc_no, grn_nos);
      if (!selectedGrns.success) {
        await client.query("ROLLBACK");
        return resSend(res, false, 200, selectedGrns.message, null, null);
      }
      resICGRN = selectedGrns.data;
      if (!isGrnValueMatched(invoice_value, resICGRN.total_price)) {
        await client.query("ROLLBACK");
        return resSend(res, false, 200, `Invoice value (${invoice_value}) does not match the selected GRN value (${resICGRN.total_price}).`, null, null);
      }
    }

    if (!invoice_date) {
      await client.query("ROLLBACK");
      return resSend(res, false, 200, `Invoice date missing`, null, null);
    }

    // INVOICE DATE CONVERT TO EPOCH TIME
    const inv_date = new Date(invoice_date).getTime();
    // 4. CALCULATIONS
    // The invoice carries its GST %; each Debit / Credit note carries its own GST amounts
    const totalGST = gstPercent({ cgst, sgst, igst });
    const amounts = computeBillAmounts(invoice_value, totalGST, noteCheck.rows);
    const { net_with_gst } = amounts;
    if (amounts.net_claim_amount < 0 || net_with_gst < 0) {
      await client.query("ROLLBACK");
      return resSend(res, false, 200, "Credit note value cannot exceed Basic value + Debit note.", null, null);
    }
    const net_claim_amount = amounts.net_claim_amount.toFixed(4);

    // 4b. RETENTIONS: GST of the invoice and of each Debit note that is not GST-compliant (GSTR-1 and GSTR-3B = Y in
    //     gst_records), and ekko.bg_value % of the Net Basic while the BG is not submitted and approved
    const gstCheck = await checkBillGst(
      client,
      { purchasing_doc_no, invoice_no, invoice_date, gst_no, invoice_value, cgst, sgst, igst, net_claim_amount, net_with_gst },
      noteCheck.rows,
    );
    const bgRetention = await getBgRetention(client, purchasing_doc_no, net_claim_amount);
    const gstRetentionAmt = gstCheck.retention_amount;
    const payableAmt = parseFloat((Number(net_with_gst) - gstRetentionAmt - bgRetention.bg_retention_amt).toFixed(2));

    // 5. FETCH DATA SEQUENTIALLY
    const getDoQuery = getUserDetailsQuery("do", "$1");
    const c_dates = await getContractualDates(client, purchasing_doc_no);
    const a_dates = await getAactualDates(client, purchasing_doc_no);
    const btn_num = await create_btn_no(client);
    const doDetails = await poolQuery({
      client,
      query: getDoQuery,
      values: [purchasing_doc_no],
    });

    // Validate milestones
    const checkMissingMilestone = checkActualDates(c_dates, a_dates);
    if (!checkMissingMilestone.success) {
      await client.query("ROLLBACK"); // <-- Crucial: Rollback before early return!
      return resSend(res, false, 200, "milestone missing", null, null);
    }

    // 6. ASSEMBLE FINAL PAYLOAD
    const contractualDatesData = setContractualDateIntoPayload(c_dates);
    const actualDatesData = setAactualDateIntoPayload(a_dates);

    let payload = {
      ...initialPayload.data,
      ...contractualDatesData,
      ...actualDatesData,
      btn_num,
      vendor_code: submitter.vendorCode,
      invoice_entry_mode: invoice_entry_mode === INVOICE_ENTRY_EXTRACT ? INVOICE_ENTRY_EXTRACT : INVOICE_ENTRY_MANUAL,
      bill_mode: isAdvance ? BILL_MODE_ADVANCE : BILL_MODE_SIMPLE,
      invoice_type,
      invoice_date: inv_date,
      gate_entry_no: resICGRN?.gate_entry_no || "",
      gate_entry_date: resICGRN?.gate_entry_date || "",
      grn_nos: toStoredGrns(resICGRN.grns),
      icgrn_nos: JSON.stringify([]),
      icgrn_total: invoice_value,
      net_claim_amount,
      net_with_gst,
      debit_note: String(amounts.debit_basic),
      credit_note: String(amounts.credit_basic),
      declaration1,
      declaration2,
      associated_po,
      gst_no: gst_no || gstCheck.gstin,
      company_name,
      gst_filed: gstCheck.filed,
      gst_retention_percent: gstCheck.filed ? 0 : totalGST,
      gst_retention_amt: gstRetentionAmt,
      bg_retention_amt: bgRetention.bg_retention_amt,
      payable_amt: payableAmt,
      created_at: getEpochTime(),
    };

    const materialBtnFinalPayloadData = {
      ...materialBtnFinalPayload(payload, tokenData),
      updated_by: submitter.onBehalf ? "HSL" : "VENDOR",
    };
    const { q, val } = generateQuery(INSERT, BTN_MATERIAL, materialBtnFinalPayloadData);

    // 7. EXECUTE DATABASE WRITES
    await poolQuery({ client, query: q, values: val });
    await saveNotes(client, { btn_num, purchasing_doc_no, created_by: tokenData.vendor_code }, gstCheck.notes);

    // Lands with the DO for deductions (6.15); never auto-forwarded to Finance
    const btnListTablePayload = {
      ...materialBtnFinalPayloadData,
      assign_to: doDetails[0]?.u_id || null,
      assign_by: tokenData.vendor_code,
      remarks:
        [submitter.onBehalf && "Submitted by Dealing Officer on behalf of vendor", !isAdvance && "Simple bill - GRNs to be selected by Dealing Officer"]
          .filter(Boolean)
          .join(". ") || undefined,
    };
    await addToBTNList(btnListTablePayload, SUBMITTED_BY_VENDOR, client);

    // 8. ASSOCIATED POs - commented out with GRN based billing (To-Be 6.14), kept for reference
    // if (associated_po && associated_po !== "") {
    //   try {
    //     const parsedAssociatedPo = JSON.parse(associated_po);
    //     for (const item of parsedAssociatedPo) {
    //       if (item && item?.a_po !== "") {
    //         payload.purchasing_doc_no = item.a_po;

    //         await addToBTNList(
    //           { ...payload, assign_to: doDetails[0]?.u_id },
    //           SUBMITTED_BY_VENDOR,
    //           client,
    //         );
    //         const associatePoQuery = generateQuery(
    //           INSERT,
    //           BTN_MATERIAL,
    //           payload,
    //         );
    //         await poolQuery({
    //           client,
    //           query: associatePoQuery.q,
    //           values: associatePoQuery.val,
    //         });
    //       }
    //     }
    //   } catch (parseError) {
    //     console.error("associated_po parse error", parseError);
    //   }
    // }

    // 9. COMMIT TRANSACTION IF EVERYTHING SUCCEEDED
    await client.query("COMMIT");

    // Post-commit actions (emails, responses)
    handelMail(tokenData, { ...payload, status: SUBMITTED });
    if (submitter.onBehalf) notifyOnBehalf(BTN_SUBMITTED_ON_BEHALF, purchasing_doc_no, payload);
    return resSend(res, true, 200, `BTN ${btn_num} is generated and saved successfully!`, null, null);
  } catch (error) {
    console.error("[ERROR] submitBTN", error);
    if (client) await client.query("ROLLBACK"); // Safety net for unexpected code crashes
    return resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, null, null);
  } finally {
    if (client) client.release(); // Always release connection back to pool
  }
};
// const submitBTN22 = async (req, res) => {
//   let client; // Declare client outside so finally block can see it
//   try {
//     let {
//       purchasing_doc_no,
//       invoice_type,
//       invoice_no,
//       invoice_date,
//       invoice_value,
//       cgst,
//       sgst,
//       igst,
//       debit_note,
//       credit_note,
//       associated_po,
//       gst_no,
//       company_name,
//       gst_retention_percent,
//       gst_retention_amt,
//       payable_amt,
//     } = req.body;

//     const tokenData = req.tokenData;
//     const declaration1 = "I hereby declare that all the entries are correct";
//     const declaration2 = "Whether HSN code, GSTIN, Tax rate is as per PO";

//     // 1. INITIAL VALIDATION (Before DB connection even opens)
//     const initialPayload = materialBtnInitialPayload({ ...req.body, status: SUBMITTED_BY_VENDOR }, tokenData);
//     console.log(101, initialPayload); //gst amount details need to be there only
//     if (!initialPayload.success) {
//       return resSend(res, false, 200, Message.INVALID_PAYLOAD, {}, initialPayload.errors);
//     }

//     // 2. START MANUAL TRANSACTION
//     client = await poolClient();
//     await client.query("BEGIN");

//     // 3. CHECK INVOICE
//     let check_invoice = await checkInvoice(client, invoice_no, purchasing_doc_no);

//     if (checkTypeArr(check_invoice) && check_invoice.length > 0 && check_invoice[0].status !== REJECTED) {
//       await client.query("ROLLBACK"); // <-- Crucial: Rollback before early return!
//       return resSend(res, false, 200, "BTN is already created under the invoice number.", null, null);
//     }

//     let resICGRN = await getGRNICGRNsValue(client, {
//       purchasing_doc_no,
//       invoice_no,
//     });
//     if (!resICGRN) {
//       await client.query("ROLLBACK"); // <-- Crucial: Rollback before early return!
//       return resSend(res, false, 200, `Invoice number is not valid!`, null, null);
//     }
//     console.log(112, resICGRN);
//     console.log(103, invoice_date);
//     if (!invoice_date) {
//       await client.query("ROLLBACK"); // <-- Crucial: Rollback before early return!
//       return resSend(res, false, 200, `Invoice date missing`, null, null);
//     }

//     // INVOICE DATE CONVERT TO EPOCH TIME
//     const inv_date = new Date(invoice_date).getTime();
//     // 4. CALCULATIONS
//     let net_claim_amount = parseFloat(invoice_value) + parseFloat(debit_note) - parseFloat(credit_note);
//     net_claim_amount = net_claim_amount.toFixed(4);

//     const totalGST = parseFloat(cgst) + parseFloat(sgst) + parseFloat(igst);
//     let net_with_gst = net_claim_amount;

//     if (totalGST > 0) {
//       net_with_gst = net_claim_amount * (1 + totalGST / 100);
//       net_with_gst = parseFloat(net_with_gst.toFixed(2));
//     }

//     // 5. FETCH DATA SEQUENTIALLY
//     const getDoQuery = getUserDetailsQuery("do", "$1");
//     const c_dates = await getContractualDates(client, purchasing_doc_no);
//     const a_dates = await getAactualDates(client, purchasing_doc_no);
//     const btn_num = await create_btn_no(client);
//     const doDetails = await poolQuery({
//       client,
//       query: getDoQuery,
//       values: [purchasing_doc_no],
//     });
//     console.log(105, getDoQuery);
//     console.log(106, c_dates);
//     console.log(107, a_dates);
//     console.log(108, btn_num);
//     console.log(109, doDetails);
//     // Validate milestones
//     const checkMissingMilestone = checkActualDates(c_dates, a_dates);
//     console.log(110, checkMissingMilestone);

//     if (!checkMissingMilestone.success) {
//       await client.query("ROLLBACK"); // <-- Crucial: Rollback before early return!
//       return resSend(res, false, 200, "milestone missing", null, null);
//     }

//     // 6. ASSEMBLE FINAL PAYLOAD
//     const contractualDatesData = setContractualDateIntoPayload(c_dates);
//     const actualDatesData = setAactualDateIntoPayload(a_dates);

//     console.log(111, contractualDatesData, actualDatesData);

//     let payload = {
//       ...initialPayload.data,
//       ...contractualDatesData,
//       ...actualDatesData,
//       btn_num,
//       vendor_code: tokenData.vendor_code,
//       invoice_type,
//       invoice_date: inv_date,
//       gate_entry_no: resICGRN?.gate_entry_no || "",
//       gate_entry_date: resICGRN?.gate_entry_date || "",
//       grn_nos: JSON.stringify(resICGRN.grn_nos),
//       icgrn_nos: JSON.stringify(resICGRN.icgrn_nos),
//       icgrn_total: invoice_value,
//       net_claim_amount,
//       net_with_gst,
//       declaration1,
//       declaration2,
//       associated_po,

//       gst_no,
//       company_name,
//       gst_retention_percent,
//       gst_retention_amt,
//       payable_amt,
//       created_at: getEpochTime(),
//     };
//     const materialBtnFinalPayloadData = materialBtnFinalPayload(payload, tokenData);

//     console.log(120, payload);

//     const { q, val } = generateQuery(INSERT, BTN_MATERIAL, materialBtnFinalPayloadData);

//     // 7. EXECUTE DATABASE WRITES
//     await poolQuery({ client, query: q, values: val });

//     const btnListTablePayload = {
//       ...materialBtnFinalPayloadData,
//       assign_to: doDetails[0]?.u_id || null,
//       assign_by: tokenData.vendor_code,
//     };
//     await addToBTNList(btnListTablePayload, SUBMITTED_BY_VENDOR, client);

//     await updateInvoiceDate(client, { inv_date: invoice_date }, { ...resICGRN, purchasing_doc_no, invoice_no });

//     // 8. HANDLE ASSOCIATED POs (Using sequential loop to prevent connection errors)
//     if (associated_po && associated_po !== "") {
//       try {
//         const parsedAssociatedPo = JSON.parse(associated_po);
//         for (const item of parsedAssociatedPo) {
//           if (item && item?.a_po !== "") {
//             payload.purchasing_doc_no = item.a_po;

//             await addToBTNList({ ...payload, assign_to: doDetails[0]?.u_id }, SUBMITTED_BY_VENDOR, client);
//             const associatePoQuery = generateQuery(INSERT, BTN_MATERIAL, payload);
//             await poolQuery({
//               client,
//               query: associatePoQuery.q,
//               values: associatePoQuery.val,
//             });
//           }
//         }
//       } catch (parseError) {
//         console.error("associated_po parse error", parseError);
//       }
//     }

//     // 9. COMMIT TRANSACTION IF EVERYTHING SUCCEEDED
//     await client.query("COMMIT");

//     // Post-commit actions (emails, responses)
//     handelMail(tokenData, { ...payload, status: SUBMITTED });
//     return resSend(res, true, 200, `BTN ${btn_num} is generated and saved successfully!`, null, null);
//   } catch (error) {
//     console.error("[ERROR] submitBTN", error);
//     if (client) await client.query("ROLLBACK"); // Safety net for unexpected code crashes
//     return resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, null, null);
//   } finally {
//     if (client) client.release(); // Always release connection back to pool
//   }
// };

const submitBTNByDO = async (req, res) => {
  let client;
  try {
    const { btn_num, purchasing_doc_no, net_payable_amount, assign_to, status } = req.body;
    const tokenData = req.tokenData;

    // 1. FAIL-FAST VALIDATIONS
    if (!btn_num || typeof btn_num !== "string") {
      return resSend(res, false, 200, "BTN number is missing!", "No BTN number", null);
    }

    if (status !== REJECTED && (!net_payable_amount || Number(net_payable_amount) <= 0)) {
      return resSend(res, false, 200, "Net payable is missing or invalid.", null, null);
    }

    // Initialize base payload
    // eslint-disable-next-line no-unused-vars
    const { deductions, ...doBody } = req.body;
    let payload = {
      ...doBody,
      created_by: tokenData.vendor_code,
      created_at: getEpochTime(),
    };

    // 2. DATABASE TRANSACTION INITIALIZATION
    client = await poolClient();
    await client.query("BEGIN");

    // 3. BUSINESS VALIDATION
    if (!(await isDealingOfficer(client, purchasing_doc_no, tokenData.vendor_code))) {
      await client.query("ROLLBACK");
      return resSend(res, false, 200, "Only the Dealing Officer of this PO can act on the bill.", null, null);
    }
    const btnCurrentStatus = await btnCurrentDetailsCheck(client, { btn_num });

    console.log(22, btnCurrentStatus);
    if (btnCurrentStatus.isInvalid) {
      await client.query("ROLLBACK"); // Prevent dangling transaction transaction leaks
      return resSend(res, false, 200, `BTN ${btn_num} ${btnCurrentStatus.message}`, btn_num, null);
    }

    // 4. HANDLE REJECTED STATUS BRANCH
    if (status === REJECTED) {
      const getVendorQuery = getUserDetailsQuery("vendor_by_po", "$1");
      const vendorDetails = await getQuery({
        query: getVendorQuery,
        values: [purchasing_doc_no],
      });

      payload.assign_to = vendorDetails[0]?.u_id;

      await btnReject(payload, tokenData, client);
      await client.query("COMMIT");

      handelMail(tokenData, { btn_num, status: REJECTED }, BTN_REJECT);
      return resSend(res, true, 200, "Rejected successfully !!", null, null);
    }

    // 5. HANDLE SUBMIT/APPROVE FLOW (Non-Rejected)
    const btnListTableData = await fetchBTNListByPOAndBTNNum(btn_num, purchasing_doc_no);
    console.log(15, btnListTableData);
    if (!btnListTableData?.status) {
      await client.query("ROLLBACK");
      return resSend(res, false, 200, btnListTableData?.message, null, null);
    }

    const btnListPayload = btnListTableData?.data || {};

    // 5a. GRNs: the DO selects them for SIMPLE bills (and may correct them); value must match the invoice
    const btnRow = (
      await poolQuery({
        client,
        query: `SELECT bill_mode, grn_nos, invoice_value FROM ${BTN_MATERIAL} WHERE btn_num = $1 AND purchasing_doc_no = $2`,
        values: [btn_num, purchasing_doc_no],
      })
    )[0];
    let billGrnNos = btnRow ? parseGrnNos(btnRow.grn_nos) : [];
    if (btnRow && checkTypeArr(req.body.grn_nos)) {
      const selected = await getSelectedGrns(client, purchasing_doc_no, req.body.grn_nos, btn_num);
      if (!selected.success) {
        await client.query("ROLLBACK");
        return resSend(res, false, 200, selected.message, null, null);
      }
      if (!isGrnValueMatched(btnRow.invoice_value, selected.data.total_price)) {
        await client.query("ROLLBACK");
        return resSend(res, false, 200, `Invoice value (${btnRow.invoice_value}) does not match the selected GRN value (${selected.data.total_price}).`, null, null);
      }
      billGrnNos = selected.data.grns.map((g) => String(g.grn_no));
      await updateMaterialBtn(client, btn_num, {
        grn_nos: toStoredGrns(selected.data.grns),
        gate_entry_no: selected.data.gate_entry_no,
        gate_entry_date: selected.data.gate_entry_date,
      });
    } else if (btnRow && !parseGrnNos(btnRow.grn_nos).length) {
      await client.query("ROLLBACK");
      return resSend(res, false, 200, "Please select the GRNs against this invoice.", null, null);
    }

    // 5a-2. LD per GRN line from SAP dates (PO line EINDT vs GRN document date); the DO cannot change the
    //       contractual date, so LD fields always come from the server calculation.
    if (btnRow) {
      // Max LD comes from the PO terms (5% when none); the DO does not choose it
      payload.max_ld = String(await getPoMaxLd(client, purchasing_doc_no));
      const ld = await calculateMaterialLd(client, purchasing_doc_no, billGrnNos, payload.max_ld);
      if (Math.abs(Number(payload.ld_amount || 0) - ld.total) > 1) {
        await client.query("ROLLBACK");
        return resSend(res, false, 200, `LD amount has changed to ${ld.total}. Please refresh the page and check the LD again.`, null, null);
      }
      payload.ld_amount = ld.total;
      payload.contractual_ld = ld.contractual_ld;
      payload.ld_ge_date = ld.ld_ge_date;
      payload.ld_details = JSON.stringify(ld.lines);
    }

    // 5b. ROUTING: first forward goes to the chosen Finance Nodal Officer; after a return with observations
    //     the rectified bill goes straight back to the Finance Officer who returned it.
    const isReforward = btnCurrentStatus.currentStatus === RETURN_TO_DO;
    let nextStatus = SUBMITTED_BY_DO;
    if (isReforward) {
      const returnedBy = await getLastActionBy(client, btn_num, purchasing_doc_no, RETURN_TO_DO);
      if (!returnedBy) {
        await client.query("ROLLBACK");
        return resSend(res, false, 200, "Could not find the Finance Officer who returned this bill.", null, null);
      }
      payload.assign_to = returnedBy;
      payload.remarks = payload.remarks ? `Rectified and re-forwarded: ${payload.remarks}` : "Rectified and re-forwarded by Dealing Officer";
      nextStatus = STATUS_RECEIVED;
    } else if (!(await isFinanceNodalOfficer(client, assign_to))) {
      await client.query("ROLLBACK");
      return resSend(res, false, 200, "Please choose a Finance Nodal Officer.", null, null);
    }

    // BG retention: ekko.bg_value % of the bill's Net Basic while the BG is not submitted and approved (not entered by the DO)
    const bgRetention = await getBgRetention(client, purchasing_doc_no, btnListPayload?.net_claim_amount);
    if (Math.abs(Number(payload.bg_retention_amt || 0) - bgRetention.bg_retention_amt) > 1) {
      await client.query("ROLLBACK");
      return resSend(res, false, 200, `BG retention has changed to ${bgRetention.bg_retention_amt}. Please refresh the page.`, null, null);
    }
    payload.bg_retention_amt = bgRetention.bg_retention_amt;
    payload.other_deduction = bgRetention.bg_retention_amt;
    payload.o_ret_per = String(bgRetention.bg_retention_percent);

    payload.net_claim_amount = btnListPayload?.net_claim_amount;
    payload.btn_type = btnListPayload?.btn_type;
    payload.net_payable_amount = net_payable_amount;
    payload.ld_ge_date = payload.ld_ge_date ? convertToEpoch(new Date(payload.ld_ge_date)) : null;
    console.log(450, payload);

    // SAVE DATA ONE BY ONE BECAUSE OF TRANSITION QUERY

    /** btn_assign table inserted (first forward only: a re-forward keeps the Finance assignment) */
    if (!isReforward) {
      const btnAssignPayload = materialBtnAssignPayload({
        ...payload,
        assign_by: tokenData.vendor_code,
      });
      const assignQuery = await generateInsertUpdateQuery(btnAssignPayload, BTN_ASSIGN, ["btn_num", "purchasing_doc_no"]);
      await poolQuery({
        client,
        query: assignQuery.q,
        values: assignQuery.val,
      });
    }
    console.log(5555555);
    /** btn_do table inserted */
    const btnDoPayload = materialBtnForwordToFinacePayload({ ...payload });
    const btnDoQuery = await generateInsertUpdateQuery(btnDoPayload, BTN_MATERIAL_DO, ["btn_num", "purchasing_doc_no"]);

    console.log(3333333);

    await poolQuery({ client, query: btnDoQuery.q, values: btnDoQuery.val });

    // Statutory deductions (btn_deduction) are entered by Finance (financeActionBtn), not by the DO.

    /** btn_list table inserted */
    await insertUpdateToBTNList(client, payload, nextStatus);

    /** btn status update*/
    await updateMaterialBtn(client, btn_num, { status: nextStatus });

    // 6. EXTERNAL SAP INTEGRATION
    // const isSapSynced = await btnSubmitByDo(
    //   { btn_num, purchasing_doc_no, assign_to },
    //   tokenData,
    // );
    // if (!isSapSynced) {
    //   await client.query("ROLLBACK");
    //   return resSend(res, false, 200, "SAP not connected.", null, null);
    // }

    // 7. TRANSACTION SUCCESS COMMIT
    await client.query("COMMIT");

    if (isReforward) {
      notifyPoUsers(BTN_REFORWARDED_FINANCE, purchasing_doc_no, { ...payload, status: nextStatus }, "finance_staff", payload.assign_to);
    } else {
      handelMail(tokenData, {
        ...payload,
        assign_to,
        status: SUBMIT_BY_DO,
      });
    }

    return resSend(res, true, 200, isReforward ? "BTN re-forwarded to the Finance Officer." : "BTN forwarded to the Finance Nodal Officer.", null, null);
  } catch (error) {
    console.error("[ERROR] submitBTNByDO:", error);
    if (client) await client.query("ROLLBACK");
    return resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, error.message, null);
  } finally {
    if (client) client.release();
  }
};

//     /**
//      * DO ACTIVITY SAVE IF BTN STATUS NOT REJECTED
//      */

//     //*** BTN DO SET DATA ***//

//     /**
//      * BTN LIST TABLE INSERT &
//      * BTN DO TABLE INSERT/UPDATE
//      * BTN TABLE UPDATE
//   */

//     // ** SAP DATA SEND **//

/**
 * BTN DATA SEND TO SAP SERVER WHEN BTN SUBMIT BY FINNANCE AUTHRITY
 * @param {Object} btnPayload
 * @param {Object} tokenData
 */

// eslint-disable-next-line no-unused-vars
async function btnSaveToSap(btnPayload, tokenData) {
  let status = false;
  try {
    let vendorQuery = await getQueryForbtnSaveToSap(btnPayload);
    let btnDetails = await getQuery({
      query: vendorQuery,
      values: [btnPayload.assign_to_fi, btnPayload.btn_num],
    });

    // CALCULATION
    let basic_ammount = parseFloat(btnDetails[0]?.net_claim_amount) || 0;
    const cgst = parseFloat(btnDetails[0]?.cgst) || 0;
    const igst = parseFloat(btnDetails[0]?.igst) || 0;
    const sgst = parseFloat(btnDetails[0]?.sgst) || 0;

    let cgst_ammount = "0";
    let igst_ammount = "0";
    let sgst_ammount = "0";

    if (basic_ammount && basic_ammount >= 0) {
      basic_ammount = basic_ammount?.toFixed(3);
    }

    if (cgst && basic_ammount) {
      cgst_ammount = parseFloat(basic_ammount * (cgst / 100)).toFixed(3);
    }
    if (igst && basic_ammount) {
      igst_ammount = parseFloat(basic_ammount * (igst / 100)).toFixed(3);
    }
    if (sgst && basic_ammount) {
      sgst_ammount = parseFloat(basic_ammount * (sgst / 100)).toFixed(3);
    }

    const btn_payload = {
      ZBTNO: btnPayload?.btn_num || "", // BTN Number
      // ERDAT: getYyyyMmDd(getEpochTime()), // BTN Create Date
      // ERZET: timeInHHMMSS(), // 134562,  // BTN Create Time
      // ERNAM: tokenData?.vendor_code || "", // Created Person Name
      // LAEDA: "", // Not Needed
      STCD3: btnDetails[0]?.stcd3 || "",
      AENAM: btnDetails[0]?.vendor_name || "", // Vendor Name
      LIFNR: btnDetails[0]?.vendor_code || "", // Vendor Codebtn_v2
      ZVBNO: btnDetails[0]?.invoice_no || "", // Invoice Number
      EBELN: btnDetails[0]?.purchasing_doc_no || "", // PO Number
      ACC: btnDetails[0]?.yard || "", // yard number
      FSTATUS: F_STATUS_FORWARDED_TO_FINANCE, // sap deparment forword status
      // ZRMK1: "Forwared To Finance", // REMARKS
      CGST: cgst_ammount,
      IGST: igst_ammount,
      SGST: sgst_ammount,
      BASICAMT: basic_ammount,
      TOT_AMT: btnDetails[0]?.net_with_gst || "0",
      // TOT_AMT: btnDetails[0]?.net_payable_amount || "0", // changed as discuss with Mr. Naskar and Rana
      ACTIVITY: btnPayload.activity || "", // activity
      FRERDAT: getYyyyMmDd(getEpochTime()),
      FRERZET: timeInHHMMSS(),
      FRERNAM: btnDetails[0]?.assign_to || "", // SET BY DO FINACE AUTHIRITY  PERSON (DO SUBMIT)
      FPERNR1: btnPayload?.assign_to_fi || "", // assigned_to
      FPERNAM: btnDetails[0]?.finance_auth_name || "", // ASSINGEE NAME
    };

    const sapBaseUrl = process.env.SAP_HOST_URL || " ";
    const postUrl = `${sapBaseUrl}/sap/bc/zobps_out_api`;
    console.log("btnPayload", postUrl, btn_payload);
    const postResponse = await makeHttpRequest(postUrl, "POST", btn_payload);
    if (postResponse.statusCode && postResponse.statusCode >= 200 && postResponse.statusCode <= 226) {
      status = true;
    }
    console.log("POST Response from the server:", postResponse);
  } catch (error) {
    console.error("Error making the request:", error.message);
  } finally {
    return status;
  }
}

/**
 * BTN DATA SEND TO SAP SERVER WHEN BTN SUBMIT BY FINNANCE STAFF
 * @param {Object} btnPayload
 * @param {Object} tokenData
 */
// async function btnSubmitByDo(btnPayload, tokenData) {
//   let status = false;
//   try {
//     const vendorQuery = `WITH ranked_assignments AS (
//             SELECT
//                 btn_assign.*,
//                 ROW_NUMBER() OVER (PARTITION BY btn_assign.btn_num ORDER BY btn_assign.ctid DESC) AS rn
//             FROM
//                 btn_assign
//         )
//         SELECT
//           btn.btn_num,
//         	btn.purchasing_doc_no,
//         	btn.cgst,
//         	btn.sgst,
//         	btn.igst,
//         	btn.net_claim_amount,
//         	btn.invoice_no,
//         	btn.vendor_code,
//         	ged.invno,
//         	ged.inv_date as invoice_date,
//         	vendor.gstin_no,
//         	users.pernr as finance_auth_id,
//         	users.cname as finance_auth_name,
//         	vendor.name as vendor_name,
//         	assign_users.cname as assign_name,
//         	ranked_assignments.assign_by as assign_id

//         FROM
//             public.btn AS btn
//         LEFT JOIN
//             ranked_assignments
//             ON (btn.btn_num = ranked_assignments.btn_num
//             AND ranked_assignments.rn = 1)
//         LEFT JOIN zmm_gate_entry_d as ged
//         		ON( btn.purchasing_doc_no = ged.ebeln AND btn.invoice_no = ged.invno)
//         LEFT JOIN lfa1 as vendor
//         		ON(btn.vendor_code = vendor.lifnr)
//         LEFT JOIN pa0002 as users
//         		ON(users.pernr::character varying = $1)
//         LEFT JOIN pa0002 as assign_users
//         		ON(assign_users.pernr::character varying = ranked_assignments.assign_by)
//         WHERE
//             btn.btn_num = $2`;

//     let btnDetails = await getQuery({
//       query: vendorQuery,
//       values: [btnPayload.assign_to, btnPayload.btn_num],
//     });

//     let btn_payload = {
//       EBELN: btnPayload.purchasing_doc_no || btnDetails[0]?.purchasing_doc_no, // PO NUMBER
//       LIFNR: btnDetails[0]?.vendor_code, // VENDOR CODE
//       RERNAM: btnDetails[0]?.vendor_name, // REG CREATOR NAME --> VENDOR NUMBER
//       STCD3: btnDetails[0]?.stcd3, // VENDOR GSTIN NUMBER
//       ZVBNO: btnDetails[0]?.invno, // GATE ENTRY INVOCE NUMBER
//       VEN_BILL_DATE: getYyyyMmDd(new Date(btnDetails[0]?.invoice_date).getTime()), // GATE ENTRY INVOICE DATE
//       PERNR: tokenData.vendor_code, // DO ID
//       ZBTNO: btnPayload.btn_num, //  BTN NUMBER
//       ERDAT: btnPayload.btn_num.substring(0, 8), //getYyyyMmDd(getEpochTime()), // VENDOR BILL SUBMIT DATE
//       ERZET: timeInHHMMSS(), // VENDOR BILL SUBMIT TIME
//       RERDAT: btnPayload.btn_num.substring(0, 8), // getYyyyMmDd(getEpochTime()), //REGISTRATION NUMBER --- VENDOR BILL SUBMIT DATE
//       RERZET: timeInHHMMSS(), //REGISTRATION NUMBER --- VENDOR BILL SUBMIT TIME
//       DPERNR1: tokenData.vendor_code, // DO NUMBER
//       DRERDAT1: getYyyyMmDd(getEpochTime()), // DEPARTMETN RECECE DATE --> WHEN SUBMIT DO
//       DRERZET1: timeInHHMMSS(), // DEPARTMETN RECECE TIME --> WHEN SUBMIT DO
//       DRERNAM1: tokenData.name, // DEPARTMETN RECECE DO ID --> WHEN SUBMIT DO
//       DAERDAT: getYyyyMmDd(getEpochTime()), // DEPARTMENT APPROVAL DATE --> DO SUBMISSION DATE
//       DAERZET: timeInHHMMSS(), // DEPARTMENT APPROVAL DATE --> DO SUBMISSION TIME
//       DAERNAM: tokenData.name, // DEPARTMENT APPROVAL NAME --> DO NAME

//       // DEERDAT: "", // REJECTION DATE
//       // DEERZET: timeInHHMMSS(), // REJECTION TIME
//       // DEERNAM: "", // DO ( WHO REJECTED)
//       // ZRMK2: "", // "REJECTION REASON REMARKS / DO SUBMIT REMARKS"

//       DFERDAT: getYyyyMmDd(getEpochTime()), // DO SUBMIT DATE
//       DEFRZET: timeInHHMMSS(), // DO SUBMIT TIEM
//       DEFRNAM: tokenData.name || "", // DO SUBMIT NAME ( DO NAME)
//       DSTATUS: "4", // "4"
//       DPERNR: tokenData.vendor_code, //  (DO)

//       FPRNR1: btnPayload.assign_to || "", // FINACE AUTHIRITY ID ( )
//       FPRNAM1: btnDetails[0]?.assign_name || "", // FINANCE
//       FSTATUS: "", // BLANK STATUS
//     };

//     /**
//      * IF BTN REJECTED BY DO
//      */
//     // if (btnPayload.status === REJECTED) {
//     //   btn_payload = {
//     //     ...btn_payload,
//     //     DEERDAT: getYyyyMmDd(getEpochTime()), // REJECTION DATE
//     //     DEERZET: timeInHHMMSS(), // REJECTION TIME
//     //     DEERNAM: tokenData.name, // DO ( WHO REJECTED)
//     //     ZRMK2: btnPayload.rejectedMessage || "Rejeced by DO", // "REJECTION REASON REMARKS / DO SUBMIT REMARKS"
//     //     DSTATUS: "2", // rejected status
//     //   };
//     // }

//     // const sapBaseUrl = process.env.SAP_HOST_URL || " ";
//     // const postUrl = `${sapBaseUrl}/sap/bc/zobps_do_out`;
//     // console.log("btnPayload--", postUrl, btn_payload);
//     // const postResponse = await makeHttpRequest(postUrl, "POST", btn_payload);
//     // if (
//     //   postResponse.statusCode &&
//     //   postResponse.statusCode >= 200 &&
//     //   postResponse.statusCode <= 226
//     // ) {
//     //   status = true;
//     // }
//     // console.log("POST Response from the server:", postResponse);
//   } catch (error) {
//     console.error("Error making the request:", error.message);
//   } finally {
//     return status;
//   }
// }

/**
 * GET VALUE BY INVOICE NUMBER
 * LOGIC GE_D INVOICE_NO
 * -> JOIN(_D.ZMBLNR == MSEG.MBLNR)  // GRN DETAILS
 * -> JOIN (MSEG.MBLNR = QALS.MBLNR) // ICGRN DETAILS
 *
 * BOTH getGrnIcgrnByInvoice && getGRNICGRNsValue FUNCTION ARE SAME,
 * IF CHANGE ANY ONE OF THOSE FUNCTION, CHANGE BOTH
 *
 * @param {*} req
 * @param {*} res
 * @returns
 */

// ===============================
/**
 * Read Invoice No., Invoice Date and Amount from the uploaded invoice through the external
 * extraction API (To-Be bill flow, step 1). POST /po/btn/extractInvoice (multipart: file, po_no)
 */
const getExtractedData = async (req, res) => {
  try {
    if (!req.file) return resSend(res, false, 200, "Please upload the invoice file.", null, null);
    const poNo = req.body?.po_no;

    const data = await extractInvoiceData(req.file, poNo);

    if (data.po_no && poNo && String(data.po_no).trim() !== String(poNo).trim()) {
      return resSend(res, false, 400, `Uploaded invoice is for PO ${data.po_no}, not ${poNo}.`, data, null);
    }

    // const extractedGstNo = data.gst_no;

    // const gstQuery = `
    //     SELECT
    //       gstrec_id,
    //       gst_type,
    //       gstin,
    //       invoice_number,
    //       invoice_date,
    //       invoice_value,
    //       taxable_value,
    //       integrated_tax,
    //       central_tax,
    //       state_tax,
    //       cess,
    //       gstr1_filing_status,
    //       gstr1_filing_date,
    //       gstr1_filing_period,
    //       gstr3b_filing_status
    //     FROM gst_records
    //     WHERE gstin = $1;
    //   `;

    // const gstResult = await getQuery({
    //   query: gstQuery,
    //   values: [extractedGstNo],
    // });

    // if (gstResult.length === 0) {
    //   return resSend(
    //     res,
    //     false,
    //     400,
    //     `GSTIN (${extractedGstNo}) does not exist in GST records`,
    //     { gst_no: extractedGstNo },
    //   );
    // }

    // if (!data.invoice_date) {
    //   return resSend(
    //     res,
    //     false,
    //     200,
    //     "Invoice Date could not be read. Please use Manual Entry.",
    //     data,
    //     null,
    //   );
    // }
    if (!data.invoice_no || data.amount === null) {
      return resSend(res, false, 200, "Invoice No., Amount could not be read. Please check them or use Manual Entry.", data, null);
    }
    return resSend(res, true, 200, "Invoice details extracted.", data, null);
  } catch (error) {
    console.log(5011);
    if (error instanceof ExtractionNotConfiguredError) return resSend(res, false, 200, error.message, null, null);
    console.error("[ERROR] getExtractedData", error);
    return resSend(res, false, 200, error.message || Message.SOMTHING_WENT_WRONG, null, null);
  }
};

const processInvoiceWithPenalty = async (req, res) => {
  let client;

  try {
    console.log("Processing invoice with penalty");

    const { temp_inv_id, continueWithPenalty } = req.body;

    // STEP 1: Validate request
    if (!temp_inv_id) {
      return res.status(400).json({
        success: false,
        message: "Temporary invoice ID is required.",
      });
    }

    if (typeof continueWithPenalty !== "boolean") {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid confirmation.",
      });
    }

    // STEP 2: Get database connection
    client = await poolClient();

    await client.query("BEGIN");

    // STEP 3: Fetch invoice draft
    const draftResult = await client.query(
      `
        SELECT *
        FROM temp_invoices
        WHERE temp_inv_id = $1
        FOR UPDATE
      `,
      [temp_inv_id],
    );

    if (draftResult.rowCount === 0) {
      await client.query("ROLLBACK");

      return res.status(404).json({
        success: false,
        message: "Invoice draft not found",
      });
    }

    const draft = draftResult.rows[0];

    // STEP 4: Validate draft status
    // if (draft.processing_status !== "GST_CONFIRMATION_REQUIRED") {
    //   await client.query("ROLLBACK");

    //   return res.status(409).json({
    //     success: false,
    //     message: "Invoice is not awaiting GST confirmation",
    //   });
    // }

    // STEP 5: Vendor declined penalty
    if (!continueWithPenalty) {
      await client.query(
        `
          UPDATE temp_invoices
          SET processing_status = 'CANCELLED',
              penalty_confirmed = FALSE
          WHERE temp_inv_id = $1
        `,
        [temp_inv_id],
      );

      await client.query("COMMIT");

      return res.status(200).json({
        success: true,
        requiresConfirmation: false,
        status: "CANCELLED",
        message: "Invoice processing cancelled",
      });
    }

    // STEP 6: Prepare invoice data
    const invoiceData = {
      company_name: draft.company_name,
      invoice_no: draft.invoice_no,
      invoice_date: draft.invoice_date,
      po_no: draft.po_no,
      gst_no: draft.gst_no,
      sub_total: Number(draft.sub_total),
    };

    // STEP 7: Recheck GST record
    const gstResult = await verifyGSTRecord(client, invoiceData.gst_no, invoiceData.invoice_date);

    console.log("GST Reverification Result:", gstResult);

    // STEP 8: Continue invoice verification with penalty
    const result = await processExtractedInvoice(client, invoiceData, invoiceData.invoice_date, gstResult, true);

    console.log("Final Invoice Processing Result:", result);

    // STEP 9: Update temporary invoice
    await client.query(
      `
        UPDATE temp_invoices
        SET processing_status = $2,
            penalty_confirmed = $3
        WHERE temp_inv_id = $1
      `,
      [temp_inv_id, result.status, result.success && result.amountDetails?.penaltyPercentage === 12],
    );

    // STEP 10: Commit transaction
    await client.query("COMMIT");

    // STEP 11: Return same response format
    return res.status(200).json(result);
  } catch (error) {
    if (client) {
      await client.query("ROLLBACK").catch(() => {});
    }

    console.error("processInvoiceWithPenalty:", error);

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  } finally {
    if (client) {
      client.release();
    }
  }
};

// const processInvoiceWithPenalty = async (req, res) => {
//   console.log(950, "ekhane esegeche");
//   let client;

//   try {
//     const { temp_inv_id } = req.body;
//     console.log(951, temp_inv_id);

//     if (!temp_inv_id) {
//       return res.status(400).json({
//         success: false,
//         message: "Temporary invoice ID is required.",
//       });
//     }

//     const { continueWithPenalty } = req.body;
//     console.log(123, temp_inv_id, continueWithPenalty);
//     if (typeof continueWithPenalty !== "boolean") {
//       return res.status(400).json({
//         success: false,
//         message: "Please provide a valid confirmation",
//       });
//     }

//     client = await poolClient();

//     await client.query("BEGIN");

//     const draftResult = await client.query(
//       `
//       SELECT *
//       FROM temp_invoices
//       WHERE temp_inv_id = $1
//       FOR UPDATE
//       `,
//       [temp_inv_id],
//     );

//     if (draftResult.rowCount === 0) {
//       await client.query("ROLLBACK");

//       return res.status(404).json({
//         success: false,
//         message: "Invoice draft not found",
//       });
//     }

//     const draft = draftResult.rows[0];

//     if (draft.processing_status !== "GST_CONFIRMATION_REQUIRED") {
//       await client.query("ROLLBACK");

//       return res.status(409).json({
//         success: false,
//         message: "Invoice is not awaiting GST confirmation",
//       });
//     }

//     if (!continueWithPenalty) {
//       await client.query(
//         `
//         UPDATE temp_invoices
//         SET processing_status = 'CANCELLED'
//         WHERE draft_id = $1
//         `,
//         [draftId],
//       );

//       await client.query("COMMIT");

//       return res.status(200).json({
//         success: true,
//         status: "CANCELLED",
//         message: "Invoice processing cancelled",
//       });
//     }

//     const invoiceData = {
//       company_name: draft.company_name,
//       invoice_no: draft.invoice_no,
//       invoice_date: draft.invoice_date,
//       po_no: draft.po_no,
//       gst_no: draft.gst_no,
//       sub_total: Number(draft.sub_total),
//     };

//     // Recheck GST and process GRN.
//     // A penalty applies only if GST is still unavailable.

//     const result = await processExtractedInvoice(client, invoiceData, true);

//     await client.query(
//       `
//       UPDATE temp_invoices
//       SET processing_status = $2,
//           penalty_confirmed = $3
//       WHERE draft_id = $1
//       `,
//       [
//         draftId,
//         result.status,
//         result.success && result.amountDetails.penaltyPercentage === 30,
//       ],
//     );

//     await client.query("COMMIT");

//     return res.status(200).json(result);
//   } catch (error) {
//     if (client) {
//       await client.query("ROLLBACK").catch(() => {});
//     }

//     console.error("continueInvoiceProcessing:", error);

//     return res.status(500).json({
//       success: false,
//       message: error.message,
//     });
//   } finally {
//     if (client) {
//       client.release();
//     }
//   }
// };

// ============================
// const getExtractedData = async (req, res) => {
//   let client;

//   try {
//     // --------------------------------------------------
//     // 1. Validate uploaded file
//     // --------------------------------------------------

//     if (!req.file) {
//       return res.status(400).json({
//         success: false,
//         message: "No PDF file uploaded",
//       });
//     }

//     const { invoice_date } = req.body;

//     console.log("File:", req.file.originalname);
//     console.log("Invoice Date:", invoice_date);

//     console.log("File received:", req.file.originalname);
//     console.log("Mimetype:", req.file.mimetype);
//     console.log("Size:", req.file.size);
//     console.log("Path:", req.file.path);

//     client = await poolClient();
//     // #################### Save uploaded file in database starts ####################

//     /*
//     Save with existing function
//     */
//     // #################### Save uploaded file in database Ends ######################

//     // --------------------------------------------------
//     // 2. Read uploaded file
//     // --------------------------------------------------

//     const fileBuffer = await fs.readFile(req.file.path);

//     // --------------------------------------------------
//     // 3. Call extraction API
//     // --------------------------------------------------
//     const formData = new FormData();

//     // Converting Buffer -> Blob
//     const fileBlob = new Blob([fileBuffer], {
//       type: req.file.mimetype || "application/pdf",
//     });

//     formData.append("File", fileBlob, req.file.originalname);

//     const response = await fetch("http://localhost:8000/extract", {
//       method: "POST",
//       body: formData,
//     });

//     const result = await response.json();

//     if (!result) {
//       console.error("Extraction API error:", error);
//       return resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, "");
//     }

//     // --------------------------------------------------
//     // 4. Get po & invoice number
//     // --------------------------------------------------
//     if (result.success === false) {
//       console.log(`Error:${result.error}`);
//       return resSend(res, result.success, result.code, result.message, result.data);
//     }

//     const poNumber = result.data.po_no;
//     const invoiceNo = result.data.invoice_no;

//     if (!poNumber) {
//       return res.status(400).json({
//         success: false,
//         message: "PO Number not found in extracted data",
//       });
//     }
//     if (!invoiceNo) {
//       return res.status(400).json({
//         success: false,
//         message: "Invoice number not found in extracted data",
//       });
//     }

//     // --------------------------------------------------
//     // 5. Rename uploaded file
//     // --------------------------------------------------

//     const oldPath = req.file.path;
//     const extension = path.extname(req.file.originalname).toLowerCase();

//     const normalizedInvoiceNo = String(invoiceNo).replace(/[^a-zA-Z0-9_-]/g, "_");

//     // Check if any file already exists with the same invoice_no prefix
//     const files = await fs.readdir(path.dirname(oldPath));

//     const existingFiles = files.filter((file) => {
//       return file.startsWith(`${normalizedInvoiceNo}-`);
//     });

//     if (existingFiles.length > 0) {
//       await Promise.all(existingFiles.map((file) => fs.unlink(path.join(path.dirname(oldPath), file))));
//     }

//     const uniqueId = `${Date.now()}-${Math.floor(performance.now() * 1000)}`;
//     const newFileName = `${normalizedInvoiceNo}-${uniqueId}${extension}`;

//     const newPath = path.join(path.dirname(oldPath), newFileName);

//     await fs.rename(oldPath, newPath);

//     console.log("New FileName:", newFileName);
//     console.log("Old file:", oldPath);
//     console.log("New file:", newPath);

//     // ###############  Save extracted Data in temp file Starts ##################
//     const query = `
//           INSERT INTO temp_invoices (
//             company_name,
//             invoice_no,
//             invoice_date,
//             po_no,
//             gst_no,
//             sub_total,
//             file_name,
//             file_path
//           )
//           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)

//           ON CONFLICT (invoice_no)
//           DO UPDATE SET
//             company_name = EXCLUDED.company_name,
//             invoice_date = EXCLUDED.invoice_date,
//             po_no = EXCLUDED.po_no,
//             gst_no = EXCLUDED.gst_no,
//             sub_total = EXCLUDED.sub_total,
//             file_name = EXCLUDED.file_name,
//             file_path = EXCLUDED.file_path

//           RETURNING *;
//         `;

//     const values = [
//       result.data.company_name || null,
//       result.data.invoice_no || null,
//       result.data.invoice_date || "2026-08-20",
//       result.data.po_no || null,
//       result.data.gst_no || null,
//       result.data.subtotal || null,
//       newFileName,
//       newPath,
//     ];

//     await client.query(query, values);

//     // ###############  Save extracted Data in temp file Ends ##################

//     // #################### validation checking with database table starts ####################

//     const gstNo = result.data.gst_no;
//     const invoiceDate = invoice_date;

//     if (!gstNo) {
//       return res.status(400).json({
//         success: false,
//         message: "GST number not found in extracted data",
//       });
//     }

//     if (!invoiceDate) {
//       return res.status(400).json({
//         success: false,
//         message: "Invoice date not found in extracted data",
//       });
//     }

//     //check extracted gstNo is in gst_records table

//     const gstQuery = `
//         SELECT
//           gstrec_id,
//           gst_no,
//           vendor_code,
//           vendor_name,
//           gstr_start_date,
//           gstr_end_date
//         FROM gst_records
//         WHERE gst_no = $1;
//       `;

//     const gstResult = await getQuery({ query: gstQuery, values: [gstNo] });

//     if (gstResult.length === 0) {
//       return resSend(res, false, 400, "GST number does not exist in GST records", { gst_no: gstNo });
//     }
//     if (gstResult.length > 0) {
//       /*
// one gst can have multiple row with different date range
// check if ok then find extracted gst_date >start_date and <end_date of table row record
//   if satisfied then -->Go forward
//   else return with message GST Return is out of date range

// */
//       const gstPeriodQuery = `
//       SELECT
//           gstrec_id,
//           gst_no,
//           vendor_code,
//           vendor_name,
//           gstr_start_date,
//           gstr_end_date
//         FROM gst_records
//         WHERE gst_no = $1
//           AND $2::date >= gstr_start_date
//           AND $2::date <= gstr_end_date
//         ORDER BY gstr_end_date DESC
//         LIMIT 1
//       `;

//       const gstPeriodResult = await getQuery({
//         query: gstPeriodQuery,
//         values: [gstNo, invoiceDate],
//       });

//       if (gstPeriodResult.length === 0) {
//         return res.status(400).json({
//           success: false,
//           message: "GST return is out of date range for invoice date",
//           gst_no: gstNo,
//           invoice_date: invoiceDate,
//           gst_records: gstPeriodResult,
//         });
//       }

//       const gstRecord = gstPeriodResult[0];

//       if (!gstRecord) {
//         return res.status(400).json({
//           success: false,
//           message: "GST record not found for invoice date",
//           gst_no: gstNo,
//           invoice_date: invoiceDate,
//         });
//       }

//       const grnData = await getGrnIcgrnByInvoiceService(
//         client,
//         // poNumber,
//         // invoiceNo,
//         "4700026721",
//         "302",
//       );

//       if (grnData.success === false) return resSend(res, false, 400, grnData.message);

//       const fechedGrnData = grnData?.data?.icgrn_nos;

//       let totalAmount = 0;

//       fechedGrnData.forEach((e) => {
//         totalAmount += Number(e.accepted_quantity) * Number(e.price);
//       });

//       if (totalAmount != 20000) {
//         return resSend(res, true, 200, "Total claimed amount is not matched with ICGRN report");
//       }
//       return resSend(res, true, 200, grnData.message, {
//         extractedData: result,
//         grnData,
//       });

//       /*
//        if gst records validation satisfied then check for amount matching
//       if amount does not match then return with error else go for btn submission
//       */
//     }

//     // #################### validation checking with database table Ends ######################
//   } catch (error) {
//     console.error("Error making the request:", error.message, error.stack);

//     return res.status(400).json({
//       success: false,
//       message: error.message,
//     });
//   } finally {
//     if (client) {
//       client.release();
//     }
//   }
// };
/**
 * PO figures for the DO deduction screen (To-Be 6.15). GET /po/btn/deductionDefaults?poNo=
 */
const getBtnDeductionDefaults = async (req, res) => {
  let client;
  try {
    if (!req.query.poNo) return resSend(res, false, 200, "Please send poNo", null, null);
    client = await poolClient();
    return resSend(res, true, 200, Message.DATA_FETCH_SUCCESSFULL, await getDeductionDefaults(client, req.query.poNo, req.query.btn_num || null), null);
  } catch (error) {
    console.error("[ERROR] getBtnDeductionDefaults", error);
    return resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, null, null);
  } finally {
    if (client) client.release();
  }
};

/**
 * GST compliance of a material bill invoice (invoice no + supplier GSTIN + financial year in gst_records,
 * GSTR-1 and GSTR-3B status = Y). GET /po/btn/gstCompliance?poNo=&btn_num=
 *   or, before the bill exists: ?poNo=&invoice_no=&invoice_date=&gst_no=&net_claim_amount=&net_with_gst=
 */
const getBtnGstCompliance = async (req, res) => {
  let client;
  try {
    const { poNo, btn_num } = req.query;
    if (!poNo) return resSend(res, false, 200, "Please send poNo", null, null);
    client = await poolClient();
    let params = { ...req.query, purchasing_doc_no: poNo };
    let notes = [];
    if (btn_num) {
      const row = (
        await poolQuery({
          client,
          query: `SELECT invoice_no, invoice_date, gst_no, invoice_value, cgst, sgst, igst, net_claim_amount, net_with_gst FROM ${BTN_MATERIAL} WHERE btn_num = $1 AND purchasing_doc_no = $2`,
          values: [btn_num, poNo],
        })
      )[0];
      if (!row) return resSend(res, false, 200, "Bill not found", null, null);
      params = { ...row, purchasing_doc_no: poNo };
      notes = await getNotes(client, btn_num, poNo);
    }
    return resSend(res, true, 200, Message.DATA_FETCH_SUCCESSFULL, await checkBillGst(client, params, notes), null);
  } catch (error) {
    console.error("[ERROR] getBtnGstCompliance", error);
    return resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, null, null);
  } finally {
    if (client) client.release();
  }
};

/**
 * GST return check of Debit / Credit notes being entered on a bill (each by its own number and date).
 * POST /po/btn/debitCreditNotesGst { poNo, gst_no, notes: [...] }
 */
const checkDebitCreditNotesGst = async (req, res) => {
  let client;
  try {
    const { poNo, gst_no, notes } = req.body;
    if (!poNo) return resSend(res, false, 200, "Please send poNo", null, null);
    const check = validateNotes(notes);
    if (!check.success) return resSend(res, false, 200, check.message, null, null);
    client = await poolClient();
    const rows = await checkNotesGst(client, { purchasing_doc_no: poNo, gst_no }, check.rows);
    return resSend(res, true, 200, Message.DATA_FETCH_SUCCESSFULL, { notes: rows, note_gst_retention: noteRetention(rows) }, null);
  } catch (error) {
    console.error("[ERROR] checkDebitCreditNotesGst", error);
    return resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, null, null);
  } finally {
    if (client) client.release();
  }
};

/** Debit / Credit notes of a saved material or service bill. GET /po/btn/debitCreditNotes?poNo=&btn_num= */
const getDebitCreditNotes = async (req, res) => {
  let client;
  try {
    const { poNo, btn_num } = req.query;
    if (!poNo || !btn_num) return resSend(res, false, 200, "Please send poNo and btn_num", null, null);
    client = await poolClient();
    return resSend(res, true, 200, Message.DATA_FETCH_SUCCESSFULL, await getBillNotes(client, btn_num, poNo), null);
  } catch (error) {
    console.error("[ERROR] getDebitCreditNotes", error);
    return resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, null, null);
  } finally {
    if (client) client.release();
  }
};

/**
 * LD of a material bill per GRN line (contractual date = ekpo.eindt, actual = GRN document date).
 * GET /po/btn/ldCalculation?poNo=&btn_num=&grn_nos=g1,g2&max_ld=
 *   grn_nos  GRNs being selected by the DO; without it the bill's saved GRNs are used
 */
const getBtnLdCalculation = async (req, res) => {
  let client;
  try {
    const { poNo, btn_num, grn_nos } = req.query;
    if (!poNo) return resSend(res, false, 200, "Please send poNo", null, null);
    client = await poolClient();
    let grnNos = String(grn_nos || "")
      .split(",")
      .map((g) => g.trim())
      .filter(Boolean);
    if (!grnNos.length && btn_num) {
      const row = (await poolQuery({ client, query: `SELECT grn_nos FROM ${BTN_MATERIAL} WHERE btn_num = $1 AND purchasing_doc_no = $2`, values: [btn_num, poNo] }))[0];
      grnNos = parseGrnNos(row?.grn_nos);
    }
    return resSend(res, true, 200, Message.DATA_FETCH_SUCCESSFULL, await calculateMaterialLd(client, poNo, grnNos, await getPoMaxLd(client, poNo)), null);
  } catch (error) {
    console.error("[ERROR] getBtnLdCalculation", error);
    return resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, null, null);
  } finally {
    if (client) client.release();
  }
};

/** Latest btn_list row of a BTN */
async function getLatestBtnListRow(client, btn_num, purchasing_doc_no) {
  const rows = await poolQuery({
    client,
    query: `SELECT * FROM ${BTN_LIST} WHERE btn_num = $1 AND purchasing_doc_no = $2 ORDER BY created_at DESC, id DESC LIMIT 1`,
    values: [btn_num, purchasing_doc_no],
  });
  return rows[0] || null;
}

/** Who performed the latest action with this status (btn_list.assign_by) */
async function getLastActionBy(client, btn_num, purchasing_doc_no, status) {
  const rows = await poolQuery({
    client,
    query: `SELECT assign_by FROM ${BTN_LIST} WHERE btn_num = $1 AND purchasing_doc_no = $2 AND status = $3 ORDER BY created_at DESC, id DESC LIMIT 1`,
    values: [btn_num, purchasing_doc_no, status],
  });
  return rows[0]?.assign_by || null;
}

/** Finance Nodal Officer = Finance department user with the assigner role */
async function isFinanceNodalOfficer(client, userCode) {
  if (!userCode) return false;
  const rows = await poolQuery({
    client,
    query: `SELECT 1 FROM auth WHERE vendor_code = $1 AND department_id = $2 AND internal_role_id = $3 AND (is_active IS NULL OR is_active = 1)`,
    values: [String(userCode), USER_TYPE_HSL_FINANCE, ASSIGNER],
  });
  return rows.length > 0;
}

/**
 * Finance acts on a material bill pending with the caller: the Dealing Finance Officer (status RECEIVED) or the
 * Finance Nodal Officer directly (status SUBMITTED_BY_DO, assigned to him by the DO).
 *   APPROVE - statutory deductions + remarks saved, final net payable = DO net payable - statutory deductions,
 *             bill posted to SAP: MIRO then ZFBC (prod LAN only; elsewhere marked SAP pending). Any SAP failure
 *             rolls the approval back with "SAP is not connected"; a MIRO already created is reused on retry.
 *   RETURN  - returned to the Dealing Officer with observations (remarks mandatory)
 * POST /po/btn/financeAction { btn_num, purchasing_doc_no, action, remarks, deductions: [{deduction_type, base_amount, rate, amount, remarks}] }
 */
const financeActionBtn = async (req, res) => {
  let client;
  try {
    const tokenData = req.tokenData;
    const { btn_num, purchasing_doc_no, action, remarks } = req.body;
    if (Number(tokenData.department_id) !== USER_TYPE_HSL_FINANCE) return resSend(res, false, 200, Message.YOU_ARE_UN_AUTHORIZED, null, null);
    if (!btn_num || !purchasing_doc_no) return resSend(res, false, 200, "Please send btn_num and purchasing_doc_no", null, null);
    if (![FINANCE_ACTION_APPROVE, FINANCE_ACTION_RETURN].includes(action)) return resSend(res, false, 200, "Action must be APPROVE or RETURN.", null, null);
    if (!String(remarks || "").trim()) {
      return resSend(res, false, 200, action === FINANCE_ACTION_RETURN ? "Please enter the observations." : "Please enter the remarks.", null, null);
    }
    const isReturn = action === FINANCE_ACTION_RETURN;
    const deductionCheck = isReturn ? null : validateDeductions(req.body.deductions);
    if (deductionCheck && !deductionCheck.success) return resSend(res, false, 200, deductionCheck.message, null, null);

    client = await poolClient();
    await client.query("BEGIN");
    const latest = await getLatestBtnListRow(client, btn_num, purchasing_doc_no);
    const isMine = String(latest?.assign_to) === String(tokenData.vendor_code);
    const wasReversed = latest?.status === BTN_STATUS_REVERSED;
    const pendingWithMe =
      isMine && (latest?.status === STATUS_RECEIVED || wasReversed || (latest?.status === SUBMITTED_BY_DO && (await isFinanceNodalOfficer(client, tokenData.vendor_code))));
    if (!pendingWithMe) {
      await client.query("ROLLBACK");
      return resSend(res, false, 200, "This bill is not pending with you.", null, null);
    }
    if (wasReversed && isReturn) {
      await client.query("ROLLBACK");
      return resSend(res, false, 200, "A reversed bill must be reprocessed by Finance and cannot be returned to the Dealing Officer.", null, null);
    }

    // A MIRO already posted in SAP (ZFBC failed) fixes the amounts: finish the SAP posting instead of returning the bill
    if (isReturn) {
      const miro = (
        await poolQuery({
          client,
          query: `SELECT sap_miro_no FROM ${BTN_MATERIAL_DO} WHERE btn_num = $1 AND purchasing_doc_no = $2`,
          values: [btn_num, purchasing_doc_no],
        })
      )[0];
      if (miro?.sap_miro_no) {
        await client.query("ROLLBACK");
        return resSend(res, false, 200, `MIRO ${miro.sap_miro_no} is already posted in SAP for this bill. Please Submit again to complete the SAP posting.`, null, null);
      }
    }
    const doUser = isReturn ? (await poolQuery({ client, query: `SELECT ernam FROM ekko WHERE ebeln = $1`, values: [purchasing_doc_no] }))[0]?.ernam : null;
    const status = isReturn ? RETURN_TO_DO : APPROVED;
    let listRemarks = remarks;
    let netPayable = latest.net_payable_amount;
    let sap = null;

    if (!isReturn) {
      const doRow = (
        await poolQuery({
          client,
          query: `SELECT net_payable_amount, f41_reversal_status FROM ${BTN_MATERIAL_DO} WHERE btn_num = $1 AND purchasing_doc_no = $2`,
          values: [btn_num, purchasing_doc_no],
        })
      )[0];
      if (!doRow) {
        await client.query("ROLLBACK");
        return resSend(res, false, 200, "Dealing Officer entries not found for this bill.", null, null);
      }
      // BG interest: Finance only ticks it; the amount is the one still pending on the PO
      const interestIndex = deductionCheck.rows.findIndex((d) => d.deduction_type === BTN_DEDUCTION_TYPES.BG_INTEREST);
      if (interestIndex >= 0) {
        await lockBgInterest(client, purchasing_doc_no);
        const interest = await getBgInterest(client, purchasing_doc_no, btn_num);
        if (!(interest.pending > 0) || Math.abs(interest.pending - deductionCheck.rows[interestIndex].amount) > 1) {
          await client.query("ROLLBACK");
          return resSend(res, false, 200, `BG interest to recover has changed to ${interest.pending}. Please refresh the page.`, null, null);
        }
        deductionCheck.rows = deductionCheck.rows.filter((d) => d.deduction_type !== BTN_DEDUCTION_TYPES.BG_INTEREST).concat(bgInterestRow(interest));
        deductionCheck.total = Math.round(deductionCheck.rows.reduce((s, d) => s + d.amount, 0) * 100) / 100;
      }
      const retentionTypes = new Set(["BG_INTEREST", "BG_RETENTION", "ANY_OTHER_RETENTION", "GST_NOT_PAID", "SECURITY_DEPOSIT_CONTRACTORS"]);
      if (wasReversed && doRow.f41_reversal_status !== "Y" && deductionCheck.rows.some((row) => retentionTypes.has(row.deduction_type))) {
        await client.query("ROLLBACK");
        return resSend(res, false, 200, "Retention deductions cannot be selected until the F-41 retention reversal is completed.", null, null);
      }
      const finalNet = Math.round((Number(doRow.net_payable_amount) - deductionCheck.total) * 100) / 100;
      if (!(finalNet > 0)) {
        await client.query("ROLLBACK");
        return resSend(res, false, 200, `Net payable after statutory deductions must be more than 0 (${finalNet}).`, null, null);
      }
      await saveDeductions(client, { btn_num, purchasing_doc_no, created_by: tokenData.vendor_code }, deductionCheck.rows);
      const notes = await getNotes(client, btn_num, purchasing_doc_no);
      if (notes.length) {
        const [bill] = await poolQuery({ client, query: `SELECT gst_no FROM ${BTN_MATERIAL} WHERE btn_num = $1 AND purchasing_doc_no = $2`, values: [btn_num, purchasing_doc_no] });
        await saveNotesGstResult(client, await checkNotesGst(client, { purchasing_doc_no, gst_no: bill?.gst_no }, notes));
      }

      sap = await postBillToSap(client, {
        btn_num,
        purchasing_doc_no,
        deductions: deductionCheck.rows,
        remarks,
      });
      if (!sap.success) {
        await client.query("ROLLBACK");
        return resSend(res, false, 200, sap.message, sap.sap_error ? { sap_error: sap.sap_error } : null, null);
      }

      const { q, val } = generateQuery(
        UPDATE,
        BTN_MATERIAL_DO,
        {
          statutory_deduction: String(deductionCheck.total),
          final_net_payable: String(finalNet),
          finance_remarks: remarks,
          finance_by: tokenData.vendor_code,
          finance_at: getEpochTime(),
          sap_zfbc_status: sap.status,
          sap_zfbc_response: sap.response || null,
        },
        { btn_num, purchasing_doc_no },
      );
      await client.query(q, val);
      netPayable = finalNet;
      if (sap.status === SAP_ZFBC_PENDING) listRemarks = `${remarks} [SAP posting pending]`;
      else if (sap.miro_no) listRemarks = `${remarks} [SAP MIRO ${sap.miro_no}/${sap.fiscal_year}]`;
    }

    await addToBTNListClient(
      client,
      {
        btn_num,
        purchasing_doc_no,
        net_claim_amount: latest.net_claim_amount,
        net_payable_amount: netPayable,
        vendor_code: latest.vendor_code,
        btn_type: latest.btn_type,
        created_at: getEpochTime(),
        assign_by: tokenData.vendor_code,
        assign_to: isReturn ? doUser : tokenData.vendor_code,
        remarks: listRemarks,
      },
      status,
    );
    await updateMaterialBtn(client, btn_num, { status });
    await client.query("COMMIT");

    notifyPoUsers(isReturn ? BTN_RETURN_DO : BTN_FINANCE_APPROVED, purchasing_doc_no, { btn_num, remarks, status }, isReturn ? "do" : "vendor_and_do");
    const message = isReturn
      ? "Bill returned to the Dealing Officer."
      : sap.status === SAP_ZFBC_PENDING
        ? "Bill submitted successfully. SAP posting is pending (SAP is posted from the production LAN server only)."
        : "Bill submitted successfully";
    return resSend(res, true, 200, message, null, null);
  } catch (error) {
    console.error("[ERROR] financeActionBtn", error);
    if (client) await client.query("ROLLBACK");
    return resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, null, null);
  } finally {
    if (client) client.release();
  }
};

/** Finance-only SAP reversal for the MIRO or retention (F-41) document. */
const reverseMaterialBillSapDocument = async (req, res) => {
  let client;
  try {
    if (Number(req.tokenData?.department_id) !== Number(USER_TYPE_HSL_FINANCE)) {
      return resSend(res, false, 403, Message.YOU_ARE_UN_AUTHORIZED, null, null);
    }
    const { btn_num, purchasing_doc_no, type } = req.body || {};
    if (!btn_num || !purchasing_doc_no || !["miro", "f41"].includes(type)) {
      return resSend(res, false, 400, "Please provide btn_num, purchasing_doc_no, and type (miro or f41).", null, null);
    }

    client = await poolClient();
    await client.query("BEGIN");
    const result = await reverseSapDocument(client, { btn_num, purchasing_doc_no, type });
    if (!result.success) {
      await client.query("ROLLBACK");
      return resSend(res, false, 400, result.message, result.sapResponse || null, null);
    }
    if (type === "miro" && !result.alreadyReversed) {
      const latest = await getLatestBtnListRow(client, btn_num, purchasing_doc_no);
      await poolQuery({
        client,
        query: `UPDATE ${BTN_MATERIAL} SET status = $1 WHERE btn_num = $2 AND purchasing_doc_no = $3`,
        values: [BTN_STATUS_REVERSED, btn_num, purchasing_doc_no],
      });
      const reversalDocNo = result.sapResponse?.mirorevdocno;
      const reversalYear = result.sapResponse?.mirorevfiscalyear;
      await addToBTNListClient(
        client,
        {
          ...latest,
          btn_num,
          purchasing_doc_no,
          created_at: getEpochTime(),
          assign_by: req.tokenData.vendor_code,
          assign_to: req.tokenData.vendor_code,
          remarks: `MIRO reversal completed${reversalDocNo ? ` (${reversalDocNo}${reversalYear ? `/${reversalYear}` : ""})` : ""}.`,
        },
        BTN_STATUS_REVERSED,
      );
    }
    await client.query("COMMIT");
    return resSend(res, true, 200, result.message, result.sapResponse || null, null);
  } catch (error) {
    if (client) await client.query("ROLLBACK");
    console.error("[ERROR] reverseMaterialBillSapDocument", error);
    return resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, null, null);
  } finally {
    if (client) client.release();
  }
};

/**
 * Finance flags a material bill's payment as REGULAR or through the TReDS platform (To-Be 6.16).
 * POST /po/btn/paymentMode { btn_num, purchasing_doc_no, payment_mode }
 */
const setBtnPaymentMode = async (req, res) => {
  let client;
  try {
    const tokenData = req.tokenData;
    const { btn_num, purchasing_doc_no, payment_mode } = req.body;
    if (Number(tokenData.department_id) !== USER_TYPE_HSL_FINANCE) return resSend(res, false, 200, Message.YOU_ARE_UN_AUTHORIZED, null, null);
    if (!btn_num || !purchasing_doc_no) return resSend(res, false, 200, "Please send btn_num and purchasing_doc_no", null, null);
    if (![PAYMENT_MODE_REGULAR, PAYMENT_MODE_TREDS].includes(payment_mode)) return resSend(res, false, 200, "Payment mode must be REGULAR or TREDS.", null, null);

    client = await poolClient();
    const { q, val } = generateQuery(
      UPDATE,
      BTN_MATERIAL,
      { payment_mode, payment_mode_by: tokenData.vendor_code, payment_mode_at: getEpochTime() },
      { btn_num, purchasing_doc_no },
    );
    const result = await client.query(q, val);
    if (!result.rowCount) return resSend(res, false, 200, "Material bill not found.", null, null);
    return resSend(res, true, 200, `Payment mode set to ${payment_mode}.`, null, null);
  } catch (error) {
    console.error("[ERROR] setBtnPaymentMode", error);
    return resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, null, null);
  } finally {
    if (client) client.release();
  }
};

/** Deductions saved by the DO for a BTN (To-Be 6.15). GET /po/btn/deductions?poNo=&btn_num= */
const getBtnDeductions = async (req, res) => {
  let client;
  try {
    const { poNo, btn_num } = req.query;
    if (!poNo || !btn_num) return resSend(res, false, 200, "Please send poNo and btn_num", null, null);
    client = await poolClient();
    return resSend(res, true, 200, Message.DATA_FETCH_SUCCESSFULL, await getDeductions(client, btn_num, poNo), null);
  } catch (error) {
    console.error("[ERROR] getBtnDeductions", error);
    return resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, null, null);
  } finally {
    if (client) client.release();
  }
};

/**
 * GRNs of a PO for bill submission. Already billed GRNs carry billed_btn.
 * GET /po/btn/grns?poNo=&unused=1&invoice_no=&btn_num=
 *   unused=1    only GRNs not linked to a live BTN
 *   invoice_no  GRNs whose SAP invoice no. (mkpf.bktxt) matches get matches_invoice and are listed first
 *   btn_num     the bill being edited by the DO: its own GRNs count as unused
 */
const getPoGrns = async (req, res) => {
  let client;
  try {
    const { poNo, unused, invoice_no, btn_num } = req.query;
    if (!poNo) return resSend(res, false, 200, "Please send poNo", null, null);
    client = await poolClient();
    const grns = await listPoGrns(client, poNo, {
      unusedOnly: unused === "1" || unused === "true",
      invoiceNo: invoice_no,
      excludeBtnNum: btn_num,
    });
    return resSend(res, true, 200, grns.length ? "GRN list fetched." : "No GRN found for this PO.", grns, null);
  } catch (error) {
    console.error("[ERROR] getPoGrns", error);
    return resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, null, null);
  } finally {
    if (client) client.release();
  }
};

const getGrnIcgrnByInvoice = async (req, res) => {
  let client;
  try {
    client = await poolClient();
    const { purchasing_doc_no, invoice_no } = req.body;
    let total_price = 0;
    let total_quantity = 0;
    let totalUnitPrice = 0;
    if (!purchasing_doc_no || !invoice_no) {
      return resSend(res, true, 200, "Please send a valid payload!", null, null);
    }
    let gate_entry_v = await getGateEntryDetails(client, [purchasing_doc_no, invoice_no]);

    if (!gate_entry_v.length) {
      return resSend(res, false, 200, "No record found under the invoice number!", { purchasing_doc_no, invoice_no }, null);
    }
    const grn_values = gate_entry_v.map((el) => el.grn_no);

    // CHECK IF VALUE NEED ONLY FROM GRN
    const grn_value = (await getGrnDetails(client, grn_values)) || [];
    if (!grn_value.length) {
      return resSend(res, false, 200, "Kindly complete the GRN for further processing of the BTN.", grn_value, gate_entry_v);
    }

    // FOR GET VALID GE IF SAME GE OF MULTIPLE INV NO
    let geDetails;
    for (const grn of grn_value) {
      const ge = gate_entry_v.find((gateentry) => gateentry.grn_no == grn.grn_no);
      if (ge) {
        geDetails = ge;
        break;
      }
    }

    if (geDetails) {
      gate_entry_v = geDetails;
    } else {
      gate_entry_v = gate_entry_v[0];
    }

    /// get total grn value///

    const onlyGrnItems = grn_value.filter((el) => el.grn_reqired == null || el.grn_reqired == "");
    const icgrnItems = grn_value.filter((el) => el.grn_reqired == "X");
    const icgrnNosArr = icgrnItems.map((igNo) => igNo.grn_no);
    const grnNosArr = grn_value.map((igNo) => igNo.grn_no);

    const icgrn_no = await getIcgrnDetails(client, icgrnNosArr, {
      EBELN: purchasing_doc_no,
    });
    if (icgrnItems.length && !icgrn_no.length) {
      return resSend(res, false, 200, "Kindly complete the ICGRN for further processing of the BTN.", { grn_value, icgrn_no });
    }

    if (icgrn_no.length !== icgrnItems.length) {
      return resSend(res, false, 200, "Plese check some item ICGRN pending!", {
        grn_value,
        icgrn_no,
      });
    }

    const associatePoList = await getAssociatePoList(client, [purchasing_doc_no, invoice_no]);

    if (icgrn_no.length) {
      const totals = calculateTotals(icgrn_no);
      total_price = totals.totalPrice || 0;
      total_quantity = totals.totalQuantity;
    }
    let CAPEX_IND = false;
    if (onlyGrnItems.length) {
      const totals = calculateTotalGrnValue(onlyGrnItems);
      CAPEX_IND = totals.totalPrice.toFixed(2) !== totals.totalUnitPrice.toFixed(2);
      totalUnitPrice = totals.totalUnitPrice.toFixed(2);
      total_price += totals.totalPrice || 0;
      total_quantity += totals.totalQuantity;
    }

    // HANDLE MOMENTYPE 122 AN 123
    const returnedGrns = await getReturnedGrnDetails(client, grnNosArr);
    if (returnedGrns.length) {
      const calcReturnGrnDetails = calculateTotalGrnValue(returnedGrns);
      total_price = total_price - calcReturnGrnDetails.totalReturnPrice;
      total_quantity = total_quantity - calcReturnGrnDetails.totalReturnQuantity;
    }

    gate_entry_v.total_price = parseFloat(total_price.toFixed(2));
    gate_entry_v.total_quantity = parseFloat(total_quantity.toFixed(2));
    gate_entry_v.icgrn_nos = icgrn_no;
    gate_entry_v.grn_nos = grn_value;
    gate_entry_v.returnedGrns = returnedGrns;
    gate_entry_v.associatePoList = associatePoList;
    gate_entry_v.CAPEX_IND = CAPEX_IND;
    gate_entry_v.totalUnitPrice = totalUnitPrice;

    resSend(res, true, 200, "Invoice details fetched.", gate_entry_v, null);
  } catch (error) {
    console.error("Error making the request:", error.message, error.stack);
    resSend(res, true, 400, "error!", error.message, null);
  } finally {
    if (client) {
      client.release();
    }
  }
};

/**
 * getGRNICGRNsValue FUNCTION TOTAL GRN ICGRN DETAILS
 *
 * BOTH getGrnIcgrnByInvoice && getGRNICGRNsValue FUNCTION ARE SAME
 * CHECK BEFORE CHANGES AND DO SAME FOR FUNCTION getGrnIcgrnByInvoice & getGRNICGRNsValue
 * @param {*} data
 * @returns
 */
// const getGRNICGRNsValue = async (client, data) => {
//   const { purchasing_doc_no, invoice_no } = data;
//   let total_price = 0;
//   let total_quantity = 0;
//   if (!purchasing_doc_no || !invoice_no) {
//     return null;
//   }
//   let gate_entry_v = await getGateEntryDetails(client, [purchasing_doc_no, invoice_no]);

//   console.log(66, gate_entry_v);
//   if (!gate_entry_v.length) {
//     return null;
//   }
//   const grn_values = gate_entry_v.map((el) => el.grn_no);
//   gate_entry_v = gate_entry_v[0];
//   console.log(67, grn_values);
//   // CHECK IF VALUE NEED ONLY FROM GRN
//   const grn_value = (await getGrnDetails(client, grn_values)) || [];
//   if (!grn_value.length) {
//     return null;
//   }

//   /// get total grn value///

//   const onlyGrnItems = grn_value.filter((el) => el.grn_reqired == null || el.grn_reqired == "");
//   // const icgrnItems = grn_value.filter((el) => el.grn_reqired == "X");

//   // const icgrnNosArr = icgrnItems.map((igNo) => igNo.grn_no);
//   // const icgrn_no = await getIcgrnDetails(client, icgrnNosArr, {
//   //   EBELN: purchasing_doc_no,
//   // });
//   // if (icgrnItems.length && !icgrn_no.length) {
//   //   return null;
//   // }

//   // if (icgrn_no.length !== icgrnItems.length) {
//   //   return null;
//   // }

//   const associatePoList = await getAssociatePoList(client, [purchasing_doc_no, invoice_no]);

//   // if (icgrn_no.length) {
//   //   const totals = calculateTotals(icgrn_no);
//   //   total_price = totals.totalPrice || 0;
//   //   total_quantity = totals.totalQuantity;
//   // }
//   if (onlyGrnItems.length) {
//     const totals = calculateTotalGrnValue(onlyGrnItems);
//     total_price += totals.totalUnitPrice || 0;
//     total_quantity += totals.totalQuantity;
//   }

//   // HANDLE MOMENTYPE 122 AN 123
//   const returnedGrns = await getReturnedGrnDetails(client, [purchasing_doc_no]);
//   if (returnedGrns.length) {
//     const calcReturnGrnDetails = calculateTotalGrnValue(returnedGrns);
//     total_price = total_price - calcReturnGrnDetails.totalReturnPrice;
//     total_quantity = total_quantity - calcReturnGrnDetails.totalReturnQuantity;
//   }

//   gate_entry_v.total_price = parseFloat(total_price.toFixed(2));
//   gate_entry_v.total_quantity = parseFloat(total_quantity.toFixed(2));
//   // gate_entry_v.icgrn_nos = icgrn_no;
//   gate_entry_v.grn_nos = grn_value;
//   gate_entry_v.associatePoList = associatePoList;
//   return gate_entry_v;
// };

const timeInHHMMSS = () => {
  const now = new Date();
  const hours = String(now.getHours()).padStart(2, "0");
  const minutes = String(now.getMinutes()).padStart(2, "0");
  const seconds = String(now.getSeconds()).padStart(2, "0");

  return hours + minutes + seconds;
};

// eslint-disable-next-line no-unused-vars
async function handelMail(tokenData, payload, event) {
  try {
    let emailUserDetailsQuery;
    let emailUserDetails;
    let dataObj = payload;

    if (tokenData.user_type == USER_TYPE_VENDOR && payload.status == SUBMITTED) {
      emailUserDetailsQuery = getUserDetailsQuery("vendor_and_do", "$1");

      emailUserDetails = await getQuery({
        query: emailUserDetailsQuery,
        values: [payload.purchasing_doc_no],
      });
      await sendMail(BTN_UPLOAD_CHECKLIST, dataObj, { users: emailUserDetails }, BTN_UPLOAD_CHECKLIST);
    }

    if (tokenData.user_type != USER_TYPE_VENDOR && payload.status == FORWARD_TO_FINANCE) {
      emailUserDetailsQuery = getUserDetailsQuery("venode_by_po");
      emailUserDetails = await getQuery({
        query: emailUserDetailsQuery,
        values: [payload.purchasing_doc_no],
      });
      await sendMail(BTN_FORWORD_FINANCE, dataObj, { users: emailUserDetails }, BTN_FORWORD_FINANCE);
    }
    if (tokenData.user_type != USER_TYPE_VENDOR && payload.status == STATUS_RECEIVED) {
      emailUserDetailsQuery = getUserDetailsQuery("finance_staff", "$1");
      emailUserDetails = await getQuery({
        query: emailUserDetailsQuery,
        values: [payload.assign_to_fi],
      });
      await sendMail(BTN_ASSIGN_TO_STAFF, dataObj, { users: emailUserDetails }, BTN_ASSIGN_TO_STAFF);
    }

    let buildQuery = "";

    if (tokenData.user_type != USER_TYPE_VENDOR && payload.status == REJECTED) {
      emailUserDetailsQuery = getUserDetailsQuery("vendor_by_btn", "$1");

      emailUserDetails = await getQuery({
        query: emailUserDetailsQuery,
        values: [payload.btn_num],
      });
      dataObj = { ...dataObj, vendor_name: emailUserDetails[0]?.u_name };
      await sendMail(BTN_REJECT, dataObj, { users: emailUserDetails }, BTN_REJECT);
    }
    if (tokenData.user_type != USER_TYPE_VENDOR && payload.status == ASSIGNED) {
      emailUserDetailsQuery = "SELECT * FROM (";
      buildQuery += getUserDetailsQuery("vendor_by_po", "$1");
      buildQuery += "UNION";
      buildQuery += getUserDetailsQuery("assingee", "$2");
      buildQuery += ") AS mail_info";

      emailUserDetails = await getQuery({
        query: emailUserDetailsQuery,
        values: [payload.purchasing_doc_no],
      });
      dataObj = { ...dataObj, vendor_name: emailUserDetails[0]?.u_name };
      await sendMail(BTN_RETURN_DO, dataObj, { users: emailUserDetails }, BTN_RETURN_DO);
    }
    if (tokenData.user_type != USER_TYPE_VENDOR && payload.status == SUBMIT_BY_DO) {
      emailUserDetailsQuery = "SELECT * FROM (";
      buildQuery += emailUserDetailsQuery;
      buildQuery += getUserDetailsQuery("vendor_by_po", "$1");
      buildQuery += "UNION";
      buildQuery += getUserDetailsQuery("finance_authority", "$2");
      buildQuery += ") AS mail_info";

      emailUserDetails = await getQuery({
        query: buildQuery,
        values: [payload.purchasing_doc_no, parseInt(payload.assign_to)],
      });
      dataObj = { ...dataObj, vendor_name: emailUserDetails[0]?.u_name };
      await sendMail(BTN_FORWORD_FINANCE, dataObj, { users: emailUserDetails }, BTN_FORWORD_FINANCE);
    }
  } catch (error) {
    console.error("handelMail btn", error.toString(), error.stack);
  }
}

const assignToFiStaffHandler = async (req, res) => {
  let client;
  try {
    const { btn_num, purchasing_doc_no, assign_to_fi } = req.body;
    const tokenData = { ...req.tokenData };

    client = await poolClient();
    await client.query("BEGIN");
    const btnCurrnetStatus = await btnCurrentDetailsCheck(client, {
      btn_num,
      status: STATUS_RECEIVED,
    });

    if (btnCurrnetStatus.isInvalid) {
      return resSend(res, false, 200, `BTN ${btn_num} ${btnCurrnetStatus.message}`, btn_num, null);
    }

    // Finance Nodal Officer assigns a Dealing Finance Officer, or himself to process the bill
    const latestRow = await getLatestBtnListRow(client, btn_num, purchasing_doc_no);
    if (![SUBMITTED_BY_DO, SUBMITTED_BY_CAUTHORITY].includes(latestRow?.status) || String(latestRow?.assign_to) !== String(tokenData.vendor_code)) {
      await client.query("ROLLBACK");
      return resSend(res, false, 200, "Only the Finance Nodal Officer holding this bill can assign it.", null, null);
    }

    if (!btn_num || btn_num === "" || !purchasing_doc_no || purchasing_doc_no === "" || !assign_to_fi || assign_to_fi === "") {
      return resSend(res, false, 200, "Assign To is the mandatory!", null, null);
    }

    const assign_q = `SELECT * FROM ${BTN_ASSIGN} WHERE btn_num = $1 and last_assign = $2`;
    let assign_fi_staff_v = await poolQuery({
      client,
      query: assign_q,
      values: [btn_num, true],
    });
    if (!checkTypeArr(assign_fi_staff_v)) {
      return resSend(res, false, 200, "You're not authorized to perform the action!", null, null);
    }

    const whereCon = {
      btn_num: btn_num,
    };
    const payload = {
      assign_by_fi: tokenData?.vendor_code,
      assign_to_fi: assign_to_fi,
      last_assign_fi: true,
    };

    let { q, val } = generateQuery(UPDATE, BTN_ASSIGN, payload, whereCon);
    await poolQuery({ client, query: q, values: val });

    let btn_list_q = ` SELECT * FROM btn_list WHERE btn_num = $1 
	                      AND purchasing_doc_no = $2
	                      AND (status = $3 or status = $4)
                        ORDER BY created_at DESC`;
    let btn_list = await poolQuery({
      client,
      query: btn_list_q,
      values: [btn_num, purchasing_doc_no, SUBMITTED_BY_DO, SUBMITTED_BY_CAUTHORITY],
    });

    if (btn_list.length < 0) {
      return resSend(res, false, 200, "Vendor have to submit BTN first.", btn_list, null);
    }

    let data = {
      btn_num,
      purchasing_doc_no,
      net_claim_amount: btn_list[0]?.net_claim_amount,
      net_payable_amount: btn_list[0]?.net_payable_amount,
      vendor_code: tokenData.vendor_code,
      created_at: getEpochTime(),
      btn_type: btn_list[0]?.btn_type,
      assign_by: tokenData?.vendor_code,
      assign_to: assign_to_fi,
    };

    await updateMaterialBtn(client, btn_num, { status: STATUS_RECEIVED });
    const result = await addToBTNListClient(client, data, STATUS_RECEIVED);

    if (result?.status) {
      handelMail(tokenData, {
        ...req.body,
        assign_to_fi,
        status: STATUS_RECEIVED,
      });
      // try {
      //   const sendSap = await btnSaveToSap(
      //     { ...req.body, ...payload },
      //     tokenData,
      //   );
      //   if (sendSap == false) {
      //     await client.query("ROLLBACK");

      //     return resSend(res, false, 200, `SAP not connected.`, null, null);
      //   } else if (sendSap == true) {
      await client.query("COMMIT");
      //   }
      // } catch (error) {
      //   console.error("[ERROR] btnSaveToSap", error.message);
      // }
      resSend(res, true, 200, "Finance Staff has been assigned!", null, null);
    } else {
      resSend(res, false, 200, "Something went wrong in BTN List", null, null);
    }
  } catch (error) {
    console.error("[ERROR] btn assingToStaff", error);
    if (client) await client.query("ROLLBACK");
    resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, null, null);
  } finally {
    if (client) client.release();
  }
};

/**
 * CHECK IF CONTRACTUAL SUBMISSION HAD
 * BUT ACTUCAL SUBMISSION DATE MISSING OR NOT SUBMIT
 * @param c_dates Array
 * @param a_dates Array
 * @returns Object
 */

function checkActualDates(c_dates, a_dates) {
  const arr = new Set([parseInt(MID_DRAWING), parseInt(MID_QAP), parseInt(MID_ILMS)]);
  const c_dates_filter = c_dates.filter((el) => arr.has(parseInt(el.MID)));
  const a_dates_filter = a_dates.filter((el) => arr.has(parseInt(el.MID)));
  const mtextObj = {
    [MID_SDBG]: "SDBG",
    [MID_DRAWING]: "Drawing",
    [MID_QAP]: "QAP",
    [MID_ILMS]: "ILMS",
  };
  for (const item of c_dates_filter) {
    const i = a_dates_filter.findIndex((el) => parseInt(el.MID) == parseInt(item.MID));
    if (i < 0) {
      return {
        success: false,
        msg: `Please submit ${mtextObj[item.MID]} to process BTN !`,
      };
    }
  }

  return { success: true, msg: "No milestone missing" };
}

async function btnReject(data, tokenData, client) {
  const obj = {
    btn_num: data.btn_num,
    remarks: data.remarks,
    assign_by: data.created_by,
    assign_to: data.assign_to,
  };

  await updateBtnListTable(client, obj);
  await updateMaterialBtn(client, data.btn_num, { status: REJECTED });
  // const sendSap = await btnSubmitByDo({ ...data, assign_to: null }, tokenData);

  if (!sendSap || sendSap == false) {
    console.log("sendSap", sendSap);
    throw new Error("Sap Not connented");
  }
  return { btn_num: data.btn_num };
}

const updateBtnListTable = async (client, data) => {
  const getLatestDataQuery = `
      SELECT 
          btn_num, 
          purchasing_doc_no, 
          net_claim_amount, 
          net_payable_amount, 
          vendor_code, 
          status, 
          btn_type,
          created_at
      FROM public.btn_list where btn_num = $1 ORDER BY created_at DESC LIMIT 1`;
  const lasBtnDetails = await poolQuery({
    client,
    query: getLatestDataQuery,
    values: [data.btn_num],
  });
  let btnListTablePaylod = { btn_num: data.btn_num };

  if (lasBtnDetails.length) {
    btnListTablePaylod = {
      ...lasBtnDetails[0],
      ...btnListTablePaylod,
      assign_by: data?.assign_by,
      assign_to: data?.assign_to,
      status: REJECTED,
      created_at: getEpochTime(),
    };
    if (data.remarks) {
      btnListTablePaylod.remarks = data.remarks;
    }
    const { q, val } = generateQuery(INSERT, "btn_list", btnListTablePaylod);
    await poolQuery({ client, query: q, values: val });
  }
};

async function btnCurrentDetailsCheck(client, data) {
  let btnstausCount = `SELECT btn_num, status  FROM btn_list WHERE 1 = 1`;
  const valueArr = [];
  let count = 0;
  if (data.btn_num) {
    btnstausCount += ` AND btn_num = $${++count}`;
    valueArr.push(data.btn_num);
  }

  const checkStatus = new Set([STATUS_RECEIVED, REJECTED, APPROVED, BTN_STATUS_BANK, BTN_STATUS_HOLD_TEXT, BTN_STATUS_PROCESS, SUBMIT_BY_DO, BTN_STATUS_PAYMENT_DONE_TEXT]);

  if (data.status === STATUS_RECEIVED) {
    checkStatus.add(BTN_STATUS_DRETURN);
    checkStatus.add(SUBMITTED_BY_VENDOR);
    checkStatus.delete(STATUS_RECEIVED);
    checkStatus.delete(SUBMIT_BY_DO);
  }

  btnstausCount += " ORDER BY created_at DESC";
  btnstausCount += " LIMIT 1";

  const result = await poolQuery({
    client,
    query: btnstausCount,
    values: valueArr,
  });
  let isInvalid = false;

  if (result.length) {
    const currentStatus = result.at(-1);
    if (checkStatus.has(currentStatus.status)) {
      isInvalid = true;
    }
    return {
      isInvalid,
      currentStatus: currentStatus.status,
      message: `already ${currentStatus.status}`,
    };
  }

  return {
    isInvalid: true,
    currentStatus: BTN_STATUS_NOT_SUBMITTED,
    message: `Current status ${BTN_STATUS_NOT_SUBMITTED}`,
  };
}

function calculateTotals(data) {
  let totalQuantity = 0;
  let totalPrice = 0;

  data.forEach((item) => {
    const quantity = item.quantity;
    const price = item.price;
    if (quantity && !isNaN(quantity)) {
      totalQuantity += parseFloat(quantity);
    }
    if (price && !isNaN(price) && quantity && !isNaN(quantity)) {
      totalPrice += parseFloat(price) * parseFloat(quantity);
    }
  });
  return {
    totalQuantity,
    totalPrice,
  };
}

const getFinanceEmpList = async (req, res) => {
  try {
    let q = `SELECT DISTINCT t1.pernr as userCode, t1.cname as empName, t3.name as role 
	FROM pa0002 
    	AS t1 
      LEFT JOIN 
      	auth 
       AS t2 
       ON 
       	t2.vendor_code = t1.PERNR :: character varying

	LEFT JOIN 
      	internal_role_master 
       AS t3 
       ON 
       	t3.id = t2.internal_role_id
	
        WHERE 
        t2.department_id = $1`;
    if (req.query.$select) {
      let select = req.query.$select;
      q = q.concat(` AND t2.internal_role_id = ${select}`);
    }

    const response = await getQuery({
      query: q,
      values: [USER_TYPE_HSL_FINANCE],
    });
    resSend(res, true, 200, "data fetched!", response, null);
  } catch (err) {
    console.error("data not fetched", err);
  }
};

const addToBTNListClient = async (client, data, status) => {
  let payload = {
    btn_num: data?.btn_num,
    purchasing_doc_no: data?.purchasing_doc_no,
    net_claim_amount: data?.net_claim_amount,
    net_payable_amount: data?.net_payable_amount,
    vendor_code: data?.vendor_code,
    created_at: data?.created_at,
    btn_type: data?.btn_type,
    assign_by: data?.assign_by,
    assign_to: data?.assign_to,
    status: status,
    ...(data?.remarks ? { remarks: data.remarks } : {}),
  };
  let { q, val } = generateQuery(INSERT, BTN_LIST, payload);
  let res = await poolQuery({ client, query: q, values: val });
  if (res.length > 0) {
    return { status: true, data: res };
  }
  return { status: false, data: null };
};

const checkInvoceFile = async (req, res) => {
  try {
    const queryParmas = req.query;
    const result = await checkInoiceFiles(queryParmas);
    if (result.length) {
      let finalReasponse = result[0] || {};
      finalReasponse = {
        ...finalReasponse,
        invoice_no: queryParmas?.invoice_no,
      };
      resSend(res, true, 200, "File fetched", finalReasponse, "");
    } else {
      resSend(res, false, 200, "File not present in OBPS system", {}, "");
    }
  } catch (error) {
    resSend(res, true, 500, "checkInvoceFile error!", error.message, null);
  }
};

module.exports = {
  getBtnGstCompliance,
  checkDebitCreditNotesGst,
  getDebitCreditNotes,
  getBtnLdCalculation,
  financeActionBtn,
  reverseMaterialBillSapDocument,
  setBtnPaymentMode,
  getBtnDeductionDefaults,
  getBtnDeductions,
  getPoGrns,
  fetchBTNList,
  getBTNData,
  submitBTN,
  submitBTNByDO,
  fetchBTNByNum,
  fetchBTNByNumForDO,
  getExtractedData,
  processInvoiceWithPenalty,
  getGrnIcgrnByInvoice,
  btnSaveToSap,
  timeInHHMMSS,
  assignToFiStaffHandler,
  getFinanceEmpList,
  addToBTNList,
  btnCurrentDetailsCheck,
  btnReject,
  insertUpdateToBTNList,
  updateBtnListTable,
  checkInvoceFile,
};
