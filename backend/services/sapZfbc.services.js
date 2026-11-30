/* eslint-disable no-undef */
/**
 * Material bill posting to SAP (ZFBC) when Finance submits the bill.
 * Endpoint: SAP_ZFBC_API_URL in the env file (full URL). Called with the SAP basic-auth credentials
 * (SAP_API_AUTH_USERNAME / SAP_API_AUTH_PASSWORD) through makeHttpRequest.
 * The SAP API is not ready yet (2026-11-30): while the URL is empty the bill is approved and marked
 * SAP pending. The payload below is provisional - align the field names once SAP shares the ZFBC structure.
 */
const { poolQuery } = require("../config/pgDbConfig");
const { makeHttpRequest } = require("../config/sapServerConfig");
const { getYyyyMmDd, getEpochTime } = require("../lib/utils");

const SAP_ZFBC_PENDING = "PENDING";
const SAP_ZFBC_SENT = "SENT";

const amt = (v) => (Number(v) || 0).toFixed(2);

async function buildZfbcPayload(client, { btn_num, purchasing_doc_no, deductions, statutory_deduction, final_net_payable, finance_by, remarks }) {
  const [bill] = await poolQuery({
    client,
    query: `SELECT btn.btn_num, btn.purchasing_doc_no, btn.vendor_code, btn.invoice_no, btn.invoice_date, btn.net_claim_amount, btn.net_with_gst,
                   btn.cgst, btn.sgst, btn.igst, btn_do.total_deduction, btn_do.net_payable_amount
              FROM btn
              LEFT JOIN btn_do ON btn_do.btn_num = btn.btn_num AND btn_do.purchasing_doc_no = btn.purchasing_doc_no
             WHERE btn.btn_num = $1 AND btn.purchasing_doc_no = $2`,
    values: [btn_num, purchasing_doc_no],
  });
  return {
    ZBTNO: btn_num,
    EBELN: purchasing_doc_no,
    LIFNR: bill?.vendor_code || "",
    ZVBNO: bill?.invoice_no || "",
    ZVBDT: bill?.invoice_date ? String(bill.invoice_date).slice(0, 10) : "",
    BASICAMT: amt(bill?.net_claim_amount),
    TOT_AMT: amt(bill?.net_with_gst),
    CGST: String(bill?.cgst ?? "0"),
    SGST: String(bill?.sgst ?? "0"),
    IGST: String(bill?.igst ?? "0"),
    DO_DED: amt(bill?.total_deduction),
    STAT_DED: amt(statutory_deduction),
    NET_PAY: amt(final_net_payable),
    DEDUCTIONS: (deductions || []).map((d) => ({
      DTYPE: d.deduction_type,
      BASE: d.base_amount != null ? amt(d.base_amount) : "",
      RATE: d.rate != null ? String(d.rate) : "",
      AMOUNT: amt(d.amount),
      REMARKS: d.remarks || "",
    })),
    FPERNR: finance_by || "",
    FRERDAT: getYyyyMmDd(getEpochTime()),
    ZRMK1: remarks || "",
  };
}

/**
 * @returns {{configured:boolean, success:boolean, status:string, response?:string, message?:string}}
 */
async function postBillToZfbc(client, data) {
  const url = process.env.SAP_ZFBC_API_URL;
  if (!url) return { configured: false, success: true, status: SAP_ZFBC_PENDING, message: "SAP ZFBC API not configured yet" };

  const payload = await buildZfbcPayload(client, data);
  try {
    const res = await makeHttpRequest(url, "POST", payload);
    const ok = res?.statusCode >= 200 && res?.statusCode <= 226;
    const response = JSON.stringify(res?.data ?? res ?? null).slice(0, 4000);
    return ok
      ? { configured: true, success: true, status: SAP_ZFBC_SENT, response }
      : { configured: true, success: false, status: null, response, message: `SAP ZFBC rejected the bill (HTTP ${res?.statusCode}).` };
  } catch (error) {
    console.error("[ERROR] postBillToZfbc", error.message);
    return { configured: true, success: false, status: null, message: "SAP ZFBC is not reachable. Please try again." };
  }
}

module.exports = { postBillToZfbc, buildZfbcPayload, SAP_ZFBC_PENDING, SAP_ZFBC_SENT };
