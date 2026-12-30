/* eslint-disable no-undef */
/**
 * Material bill posting to SAP when Finance approves the bill (BillsMaterialHybridEdit).
 *
 *   1. MIRO  - SAP_MIRO_API_URL (default http://10.100.2.45:50100/sap/bc/zovms_miro?sap-client=200)
 *              header (invoice date, invoice no, GST status, Finance remarks), the bill's GRN lines (po_items)
 *              and one GL line per deduction (gl_items; account from btn_deduction_gl -> gl_records),
 *              TDS included, plus the tax type / code of each TDS (withholding_tax).
 *   2. ZFBC  - SAP_ZFBC_API_URL (default http://10.100.2.45:50100/sap/bc/zovms_zfbc?sap-client=200)
 *              with the MIRO no. / fiscal year returned by MIRO.
 *
 * Both must answer status "SUCCESS"; otherwise the approval is rolled back and SAP's own error messages
 * (messages[].message) are sent back as sap_error to show in a popup.
 * The MIRO no. is saved outside the approval transaction, so a retry after a ZFBC failure posts ZFBC only
 * and SAP never gets a duplicate MIRO document.
 *
 * SAP is called only on the production LAN server (NODE_ENV=prod and SERVER_ENV=LAN). Elsewhere (dev) the
 * bill is approved and marked SAP pending. Finance actions are LAN-only by route, so NIC never gets here.
 * Calls use their own SAP basic-auth user (SAP_MIRO_AUTH_USERNAME / SAP_MIRO_AUTH_PASSWORD, default OVMS1).
 */
const { poolQuery, getQuery } = require("../config/pgDbConfig");
const { makeHttpRequest } = require("../config/sapServerConfig");
const { getEpochTime } = require("../lib/utils");
const { LAN_SERVER } = require("../lib/constant");
const { parseGrnNos } = require("./grnSelection.services");
const { checkGstCompliance, toInvoiceYmd } = require("./btnRetention.services");

const SAP_ZFBC_PENDING = "PENDING";
const SAP_ZFBC_SENT = "SENT";
const SAP_NOT_CONNECTED = "SAP is not connected";
const DEFAULT_MIRO_URL = "http://10.100.2.45:50100/sap/bc/zovms_miro?sap-client=200";
const DEFAULT_ZFBC_URL = "http://10.100.2.45:50100/sap/bc/zovms_zfbc?sap-client=200";
const DEFAULT_MIRO_REVERSAL_URL = "http://10.100.2.45:50100/sap/bc/zovms_miro_rev?sap-client=200";
const SAP_TIMEOUT_MS = 60000;
/** MIRO / ZFBC have their own SAP basic-auth user (not the SAP_API_AUTH_* user of the other SAP calls) */
const sapMiroAuth = () => ({
  username: process.env.SAP_MIRO_AUTH_USERNAME || "OVMS1",
  password: process.env.SAP_MIRO_AUTH_PASSWORD || "OVMS123",
});

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/** SAP is posted only from the production LAN server */
const isSapLive = () => process.env.NODE_ENV === "prod" && process.env.SERVER_ENV === LAN_SERVER;

/** Indian date of today -> 'YYYY' */
const currentYear = () => toInvoiceYmd(Date.now()).slice(0, 4);

/** Load the bill (btn), the Dealing Officer entries (btn_do) and the PO vendor */
async function loadBill(client, btn_num, purchasing_doc_no) {
  const [bill] = await poolQuery({
    client,
    query: `SELECT btn.btn_num, btn.purchasing_doc_no, btn.vendor_code, btn.invoice_no, btn.invoice_date, btn.gst_no,
                   btn.net_claim_amount, btn.net_with_gst, btn.cgst, btn.sgst, btn.igst, btn.grn_nos,
                   d.ld_amount, d.total_deduction, d.bg_retention_amt, d.other_deduction,
                   d.any_other_deduction_amount, d.any_other_retension_amount,
                   d.sap_miro_no, d.sap_miro_fiscal_year, d.miro_reversal_status, d.f41_reversal_status,
                   ekko.lifnr
              FROM btn
              LEFT JOIN btn_do d ON d.btn_num = btn.btn_num AND d.purchasing_doc_no = btn.purchasing_doc_no
              LEFT JOIN ekko ON ekko.ebeln = btn.purchasing_doc_no
             WHERE btn.btn_num = $1 AND btn.purchasing_doc_no = $2`,
    values: [btn_num, purchasing_doc_no],
  });
  return bill || null;
}

/** GRN lines of the bill (101 receipts not reversed by 102), one per GRN + PO line */
async function buildPoItems(client, bill) {
  const grnNos = parseGrnNos(bill.grn_nos);
  if (!grnNos.length) return [];
  const rows = await poolQuery({
    client,
    query: `SELECT m.ebeln, m.ebelp, m.mblnr, m.mjahr, m.meins, m.erfme,
                   SUM(COALESCE(NULLIF(m.dmbtr, 0), 0)) AS amount,
                   SUM(COALESCE(NULLIF(m.menge, 0), m.erfmg, 0)) AS quantity
              FROM mseg m
             WHERE m.bwart = '101' AND m.ebeln = $1 AND m.mblnr = ANY($2)
               AND NOT EXISTS (SELECT 1 FROM mseg c WHERE c.bwart = '102' AND c.lfbnr = m.mblnr)
             GROUP BY m.ebeln, m.ebelp, m.mblnr, m.mjahr, m.meins, m.erfme
             ORDER BY m.mblnr, m.ebelp`,
    values: [bill.purchasing_doc_no, grnNos],
  });
  return rows.map((r) => ({
    po_number: String(r.ebeln),
    po_item: String(Number(r.ebelp)),
    item_amount: round2(r.amount),
    quantity: Number(r.quantity) || 0,
    po_unit: r.meins || r.erfme || "",
    ref_doc: String(r.mblnr),
    ref_doc_year: String(r.mjahr),
    item_text: "",
  }));
}

/** Deductions of the bill as [{key, amount}] (DO entries from btn_do + Finance statutory deductions) */
function collectDeductions(bill, statutoryRows) {
  const list = [];
  const retentionKeys = new Set(["BG_INTEREST", "BG_RETENTION", "ANY_OTHER_RETENTION", "GST_NOT_PAID", "SECURITY_DEPOSIT_CONTRACTORS"]);
  const retentionBlocked = bill.miro_reversal_status === "Y" && bill.f41_reversal_status !== "Y";
  const add = (key, amount) => {
    if (retentionBlocked && retentionKeys.has(key)) return;
    if (round2(amount) > 0) list.push({ key, amount: round2(amount) });
  };

  const ld = Number(bill.ld_amount) || 0;
  const bg = Number(bill.bg_retention_amt ?? bill.other_deduction) || 0;
  const anyDed = Number(bill.any_other_deduction_amount) || 0;
  const anyRet = Number(bill.any_other_retension_amount) || 0;
  // DO total = LD + estimated penalty (drawing / QAP / ILMS, capped) + BG retention + any other deduction / retention
  const penalty = Math.max(0, (Number(bill.total_deduction) || 0) - ld - bg - anyDed - anyRet);
  add("LD", ld);
  add("PENALTY", penalty);
  add("BG_RETENTION", bg);
  add("ANY_OTHER_DEDUCTION", anyDed);
  add("ANY_OTHER_RETENTION", anyRet);

  const interState = (Number(bill.igst) || 0) > 0;
  (statutoryRows || []).forEach((d) => {
    const amount = round2(d.amount);
    if (d.deduction_type === "TDS") {
      add(d.gl_key, amount);
    } else if (d.deduction_type === "GST_TDS") {
      if (interState) add("GST_TDS_IGST", amount);
      else {
        const cgst = round2(amount / 2);
        add("GST_TDS_CGST", cgst);
        add("GST_TDS_SGST", amount - cgst);
      }
    } else if (d.deduction_type === "OTHER_RECOVERY") {
      const type = String(d.remarks || "")
        .split(" - ")[0]
        .trim()
        .toUpperCase();
      add(type === "WATER" ? "OTHER_RECOVERY_WATER" : type === "ELECTRICITY" ? "OTHER_RECOVERY_ELECTRICITY" : "OTHER_RECOVERY", amount);
    } else {
      add(d.deduction_type, amount);
    }
  });
  return list;
}

/** withholding_tax: SAP tax type / code of each TDS chosen by Finance */
const buildWithholdingTax = (statutoryRows) =>
  (statutoryRows || []).filter((d) => d.deduction_type === "TDS").map((d) => ({ wi_tax_type: d.tax_type, wi_tax_code: d.tax_code }));

/** gl_items: GL account and text from btn_deduction_gl -> gl_records */
async function buildGlItems(client, deductions) {
  if (!deductions.length) return { items: [], missing: [] };
  const rows = await poolQuery({
    client,
    query: `SELECT m.deduction_key, m.account_no, g.description
              FROM btn_deduction_gl m
              LEFT JOIN gl_records g ON TRIM(g.account_no) = TRIM(m.account_no)
             WHERE m.deduction_key = ANY($1)`,
    values: [deductions.map((d) => d.key)],
  });
  const byKey = new Map(rows.map((r) => [r.deduction_key, r]));
  const items = [];
  const missing = [];
  deductions.forEach((d) => {
    const gl = byKey.get(d.key);
    if (!gl?.account_no) return missing.push(d.key);
    items.push({ gl_account: String(gl.account_no).trim(), item_amount: d.amount, item_text: gl.description || "", costcenter: "", WBS_ELEM: "" });
  });
  return { items, missing };
}

/** POST to SAP; returns the parsed JSON body or throws */
async function callSap(url, payload) {
  const res = await makeHttpRequest(url, "POST", payload, SAP_TIMEOUT_MS, sapMiroAuth());
  const raw = typeof res?.data === "string" ? res.data : JSON.stringify(res?.data ?? null);
  let body = null;
  try {
    body = JSON.parse(raw);
  } catch {
    body = null;
  }
  return { statusCode: res?.statusCode, body, raw: String(raw || "").slice(0, 4000) };
}

/** Reverse an SAP MIRO or F-41 document and mark its BTN reversal status only on SAP success. */
async function reverseSapDocument(client, { btn_num, purchasing_doc_no, type }) {
  const isMiro = type === "miro";
  const row = (await poolQuery({
    client,
    query: `SELECT sap_miro_no, sap_miro_fiscal_year, sap_f41_doc, sap_f41_fiscal_year, sap_miro_response,
                   miro_reversal_status, f41_reversal_status
              FROM btn_do WHERE btn_num = $1 AND purchasing_doc_no = $2 FOR UPDATE`,
    values: [btn_num, purchasing_doc_no],
  }))[0];
  if (!row) return { success: false, message: "BTN Dealing Officer record not found." };

  const statusColumn = isMiro ? "miro_reversal_status" : "f41_reversal_status";
  if (row[statusColumn] === "Y") return { success: true, alreadyReversed: true, message: "This SAP document has already been reversed." };

  // Some older BTN rows may have the F-41 year only in the stored MIRO response.
  // Recover and persist that SAP-provided year before building the reversal request.
  let f41FiscalYear = row.sap_f41_fiscal_year;
  if (!isMiro && !f41FiscalYear && row.sap_miro_response) {
    try {
      const savedMiroResponse = typeof row.sap_miro_response === "string"
        ? JSON.parse(row.sap_miro_response)
        : row.sap_miro_response;
      f41FiscalYear = pick(savedMiroResponse, ["f41FiscalYear", "f41_fiscal_year"]);
      if (f41FiscalYear) {
        f41FiscalYear = String(f41FiscalYear).trim();
        await poolQuery({
          client,
          query: `UPDATE btn_do SET sap_f41_fiscal_year = $1 WHERE btn_num = $2 AND purchasing_doc_no = $3`,
          values: [f41FiscalYear, btn_num, purchasing_doc_no],
        });
      }
    } catch (error) {
      console.warn("Could not recover F-41 fiscal year from saved SAP response:", error.message);
    }
  }

  const payload = isMiro
    ? { mirodocno: row.sap_miro_no, mirofiscalyear: String(row.sap_miro_fiscal_year || ""), f41doc: "", f41_fiscal_year: "" }
    : { mirodocno: "", mirofiscalyear: "", f41doc: row.sap_f41_doc, f41_fiscal_year: String(f41FiscalYear || "").trim() };
  if (isMiro && (!payload.mirodocno || !payload.mirofiscalyear)) {
    return { success: false, message: "MIRO document number or fiscal year is missing." };
  }
  if (!isMiro && (!payload.f41doc || !payload.f41_fiscal_year)) {
    return { success: false, message: "F-41 document number or fiscal year is missing." };
  }

  const result = await callSap(process.env.SAP_MIRO_REVERSAL_API_URL || DEFAULT_MIRO_REVERSAL_URL, payload);
  if (!isSuccess(result)) {
    const messages = sapMessages(result.body);
    const detail = messages.join("; ") || (result.body ? JSON.stringify(result.body) : result.raw) || `HTTP ${result.statusCode || "unknown"}`;
    return { success: false, message: `SAP reversal failed: ${detail}`, sapResponse: result.body || result.raw };
  }

  const reversalDoc = isMiro
    ? pick(result.body, ["mirorevdocno", "miro_rev_doc_no"])
    : pick(result.body, ["f41revdoc", "f41_rev_doc"]);
  const reversalYear = isMiro
    ? pick(result.body, ["mirorevfiscalyear", "miro_rev_fiscal_year"])
    : pick(result.body, ["f41revfiscalYear", "f41_rev_fiscal_year"]);
  const docColumn = isMiro ? "sap_miro_reversal_doc_no" : "sap_f41_reversal_doc_no";
  const yearColumn = isMiro ? "sap_miro_reversal_fiscal_year" : "sap_f41_reversal_fiscal_year";

  await poolQuery({
    client,
    query: `UPDATE btn_do SET ${statusColumn} = 'Y', ${docColumn} = $1, ${yearColumn} = $2
             WHERE btn_num = $3 AND purchasing_doc_no = $4`,
    values: [reversalDoc ? String(reversalDoc) : null, reversalYear ? String(reversalYear) : null, btn_num, purchasing_doc_no],
  });
  return {
    success: true,
    message: isMiro ? "MIRO reversed successfully." : "Retention (F-41) reversed successfully.",
    sapResponse: result.body,
  };
}

/** Value of the first key of obj that matches one of keys, case ignored (SAP sends invoiceDocNo, fiscalYear, ...) */
const pick = (obj, keys) => {
  if (!obj || typeof obj !== "object") return undefined;
  const wanted = keys.map((k) => k.toLowerCase());
  const found = Object.keys(obj).find((k) => wanted.includes(k.toLowerCase()));
  return found ? obj[found] : undefined;
};
const isSuccess = (r) => r.statusCode >= 200 && r.statusCode <= 226 && String(pick(r.body, ["status"]) || "").toUpperCase() === "SUCCESS";

/**
 * Every message of a MIRO / ZFBC answer ({messages:[{type, id, number, message}]}), in SAP's order, e.g.
 *   "Define a cost element category for account 40200050 (controlling area 1100) (KI 280)"
 *   "Quantity invoiced greater than goods receipt quantity (70.000 NOS)"   (type / id blank, number 0)
 * SAP pads values with spaces, so runs of spaces are collapsed. The SAP message class and number are
 * added only when SAP sends a class (id); blank messages and repeats are left out.
 */
function sapMessages(body) {
  const list = pick(body, ["messages", "message", "return"]);
  const rows = Array.isArray(list) ? list : list ? [list] : [];
  const clean = (v) =>
    String(v ?? "")
      .replace(/\s+/g, " ")
      .replace(/\(\s+/g, "(")
      .replace(/\s+\)/g, ")")
      .trim();
  const out = rows
    .map((m) => {
      if (typeof m === "string") return clean(m);
      if (!m || typeof m !== "object") return "";
      const text = clean(pick(m, ["message", "text"]));
      const id = clean(pick(m, ["id"]));
      const number = clean(pick(m, ["number"]));
      const code = id ? [id, Number(number) ? number : ""].filter(Boolean).join(" ") : "";
      return text && code ? `${text} (${code})` : text;
    })
    .filter(Boolean);
  return [...new Set(out)];
}

/** Text of a thrown SAP call error (connection refused, timeout, ...) */
const sapCallError = (error) => {
  const msg = error?.error?.message || error?.message || (typeof error === "string" ? error : "");
  return msg ? String(msg) : "";
};

/** Failed SAP step -> postBillToSap result; sap_error is sent to the page to show in a popup */
function sapFailure(stage, messages, extra = {}) {
  const list = messages.length ? messages : [SAP_NOT_CONNECTED];
  return {
    live: true,
    success: false,
    status: null,
    message: `SAP ${stage} failed: ${list.join("; ")}`,
    sap_error: { stage, messages: list },
    ...extra,
  };
}

/**
 * Post the approved bill to SAP (MIRO, then ZFBC).
 * @returns {Promise<{live:boolean, success:boolean, status:string|null, message?:string, miro_no?:string, fiscal_year?:string, response?:string}>}
 */
async function postBillToSap(client, { btn_num, purchasing_doc_no, deductions, remarks }) {
  // if (!isSapLive()) return { live: false, success: true, status: SAP_ZFBC_PENDING, message: "SAP posting skipped (not the production LAN server)" };

  const bill = await loadBill(client, btn_num, purchasing_doc_no);
  if (!bill) return { live: true, success: false, status: null, message: "Bill not found." };

  const gst = await checkGstCompliance(client, { ...bill, purchasing_doc_no });
  const gst_status = gst.filed ? "Filed" : "Not Filed";
  const invoiceYmd = toInvoiceYmd(bill.invoice_date);
  const vendor_no = String(bill.lifnr || bill.vendor_code || "");
  const miroWasReversed = bill.miro_reversal_status === "Y";
  const f41WasReversed = bill.f41_reversal_status === "Y";
  let mirorev_sts = 1;
  let f41_rev_sts = 1;
  if (miroWasReversed && !f41WasReversed) {
    f41_rev_sts = 0;
  } else if (!miroWasReversed && f41WasReversed) {
    mirorev_sts = 0;
  }

  // 1. MIRO (skipped when an earlier attempt already created the MIRO document)
  // A reversed MIRO must be posted again when Finance reprocesses the bill.
  let miro_no = bill.miro_reversal_status === "Y" ? null : bill.sap_miro_no || null;
  let fiscal_year = bill.sap_miro_fiscal_year || null;
  if (!miro_no) {
    const po_items = await buildPoItems(client, bill);
    if (!po_items.length) return { live: true, success: false, status: null, message: "No GRN lines found for this bill to post to SAP." };
    const gl = await buildGlItems(client, collectDeductions(bill, deductions));
    if (gl.missing.length) {
      return { live: true, success: false, status: null, message: `No GL account mapped for ${gl.missing.join(", ")} (btn_deduction_gl). Please contact IT.` };
    }
    const miroPayload = {
      header: {
        inv_date: invoiceYmd,
        ref_doc_no: bill.invoice_no,
        gst_status,
        header_txt: remarks || "",
        bline_date: invoiceYmd,
        mirorev_sts,
        f41_rev_sts,
      },
      po_items,
      gl_items: gl.items,
      withholding_tax: buildWithholdingTax(deductions),
    };
    let miro;
    console.log("miroPayload", miroPayload);
    try {
      miro = await callSap(process.env.SAP_MIRO_API_URL || DEFAULT_MIRO_URL, miroPayload);
    } catch (error) {
      console.error("[ERROR] SAP MIRO", error?.error?.message || error?.message || error);
      const detail = sapCallError(error);
      return sapFailure("MIRO", [detail ? `${SAP_NOT_CONNECTED} (${detail})` : SAP_NOT_CONNECTED]);
    }
    miro_no = pick(miro.body, ["invoiceDocNo", "mirono", "miro_no", "belnr", "invoicedocnumber"]);
    fiscal_year = pick(miro.body, ["fiscalYear", "fiscal_year", "gjahr"]) || currentYear();
    const f41_doc = pick(miro.body, ["f41Doc", "f41_doc"]);
    const f41_fiscal_year = pick(miro.body, ["f41FiscalYear", "f41_fiscal_year"]);
    if (!isSuccess(miro) || !miro_no) {
      console.error("[ERROR] SAP MIRO response", miro.statusCode, miro.raw);
      const messages = sapMessages(miro.body);
      if (!messages.length && isSuccess(miro)) messages.push("SAP did not return the MIRO document number.");
      // SAP can create the F-41 document even when MIRO reports a posting error. Keep those
      // returned identifiers outside the approval transaction so Finance can reverse them.
      if (f41_doc && f41_fiscal_year) {
        await getQuery({
          query: `UPDATE btn_do SET sap_f41_doc = $1, sap_f41_fiscal_year = $2, f41_reversal_status = 'N', sap_miro_response = $3, sap_miro_at = $4
                   WHERE btn_num = $5 AND purchasing_doc_no = $6`,
          values: [String(f41_doc), String(f41_fiscal_year), miro.raw, getEpochTime(), btn_num, purchasing_doc_no],
        });
      }
      return sapFailure("MIRO", messages, { response: miro.raw, f41_doc: f41_doc ? String(f41_doc) : null, f41_fiscal_year: f41_fiscal_year ? String(f41_fiscal_year) : null });
    }
    miro_no = String(miro_no);
    fiscal_year = String(fiscal_year);
    // Outside the approval transaction: kept even if ZFBC fails and the approval rolls back
    await getQuery({
      query: `UPDATE btn_do SET sap_miro_no = $1, sap_miro_fiscal_year = $2, miro_reversal_status = 'N',
                     f41_reversal_status = CASE WHEN $3::text IS NOT NULL THEN 'N' ELSE f41_reversal_status END,
                     sap_f41_doc = COALESCE($3::text, sap_f41_doc), sap_f41_fiscal_year = COALESCE($4::text, sap_f41_fiscal_year),
                     sap_miro_response = $5, sap_miro_at = $6
               WHERE btn_num = $7 AND purchasing_doc_no = $8`,
      values: [miro_no, fiscal_year, f41_doc ? String(f41_doc) : null, f41_fiscal_year ? String(f41_fiscal_year) : null, miro.raw, getEpochTime(), btn_num, purchasing_doc_no],
    });
  }

  // 2. ZFBC
  const zfbcPayload = { miro_no, fiscal_year: Number(fiscal_year), invoice_no: bill.invoice_no, vendor_no, gst_status };
  let zfbc;
  try {
    zfbc = await callSap(process.env.SAP_ZFBC_API_URL || DEFAULT_ZFBC_URL, zfbcPayload);
  } catch (error) {
    console.error("[ERROR] SAP ZFBC", error?.error?.message || error?.message || error);
    const detail = sapCallError(error);
    return sapFailure("ZFBC", [detail ? `${SAP_NOT_CONNECTED} (${detail})` : SAP_NOT_CONNECTED], { miro_no, fiscal_year });
  }
  if (!isSuccess(zfbc)) {
    console.error("[ERROR] SAP ZFBC response", zfbc.statusCode, zfbc.raw);
    return sapFailure("ZFBC", sapMessages(zfbc.body), { miro_no, fiscal_year, response: zfbc.raw });
  }
  return { live: true, success: true, status: SAP_ZFBC_SENT, miro_no, fiscal_year, response: zfbc.raw };
}

module.exports = {
  postBillToSap,
  reverseSapDocument,
  collectDeductions,
  buildWithholdingTax,
  buildPoItems,
  isSapLive,
  callSap,
  pick,
  isSuccess,
  sapMessages,
  sapCallError,
  SAP_ZFBC_PENDING,
  SAP_ZFBC_SENT,
  SAP_NOT_CONNECTED,
};
