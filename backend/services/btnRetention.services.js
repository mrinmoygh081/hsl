/**
 * Retentions on material bills.
 *
 *  GST compliance: an invoice is GST-compliant when gst_records has a row for the same
 *    invoice no + supplier GSTIN + financial year (Apr-Mar, from the invoice date) with
 *    GSTR-1 filing status = 'Y' and GSTR-3B filing status = 'Y'. Otherwise (no row, or not 'Y')
 *    the GST on the bill (net with GST - net basic) is retained ("GST not paid by vendor").
 *
 *  BG retention: when the BG is not submitted and approved (no actual SDBG submission date,
 *    set when the SDBG is APPROVED), ekko.bg_value % (the BG percentage) of the bill's Net Basic
 *    amount (invoice basic + debit - credit, excl. GST) is retained.
 */
const { poolQuery } = require("../config/pgDbConfig");
const { ACTUAL_SUBMISSION_DB } = require("../lib/tableName");
const { MID_SDBG } = require("../lib/constant");

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const IST_OFFSET_MS = 330 * 60000;

/** epoch seconds / ms, 'YYYY-MM-DD', 'dd/mm/yyyy' or Date -> 'YYYY-MM-DD' (Indian calendar date) or null */
function toInvoiceYmd(v) {
  if (v === null || v === undefined || v === "") return null;
  let ms = null;
  if (v instanceof Date) ms = v.getTime();
  else if (/^\d+$/.test(String(v).trim())) {
    const n = Number(v);
    ms = n < 1e11 ? n * 1000 : n;
  } else {
    const s = String(v).trim();
    const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
    if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
    const ymd = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (ymd) return `${ymd[1]}-${ymd[2]}-${ymd[3]}`;
    ms = new Date(s).getTime();
  }
  if (!Number.isFinite(ms)) return null;
  const d = new Date(ms + IST_OFFSET_MS);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

/** 'YYYY-MM-DD' -> starting year of the Indian financial year (Apr-Mar) */
function financialYearStart(ymd) {
  const [y, m] = ymd.split("-").map(Number);
  return m >= 4 ? y : y - 1;
}

/** Supplier GSTIN of the PO vendor (lfa1.gstin_no), falling back to the one read from the invoice */
async function getVendorGstin(client, purchasing_doc_no, fallback) {
  const rows = await poolQuery({
    client,
    query: `SELECT t2.gstin_no FROM ekko t1 LEFT JOIN lfa1 t2 ON t1.lifnr = t2.lifnr WHERE t1.ebeln = $1 LIMIT 1`,
    values: [purchasing_doc_no],
  });
  return String(rows[0]?.gstin_no || fallback || "").trim().toUpperCase() || null;
}

/**
 * @param {object} client pg client
 * @param {{purchasing_doc_no:string, invoice_no:string, invoice_date:any, gst_no?:string, net_claim_amount?:number, net_with_gst?:number}} p
 * @returns {Promise<{filed:boolean, gstin:string|null, invoice_no:string, financial_year:string|null, record:object|null, reason:string|null, gst_amount:number, retention_amount:number}>}
 */
async function checkGstCompliance(client, p) {
  const invoice_no = String(p.invoice_no || "").trim();
  const ymd = toInvoiceYmd(p.invoice_date);
  const gstin = await getVendorGstin(client, p.purchasing_doc_no, p.gst_no);
  const gst_amount = round2(Math.max(0, Number(p.net_with_gst || 0) - Number(p.net_claim_amount || 0)));
  const fy = ymd ? financialYearStart(ymd) : null;
  const result = {
    filed: false,
    gstin,
    invoice_no,
    financial_year: fy ? `${fy}-${String((fy + 1) % 100).padStart(2, "0")}` : null,
    record: null,
    reason: null,
    gst_amount,
    retention_amount: gst_amount,
  };
  if (!invoice_no || !ymd || !gstin) {
    result.reason = !gstin ? "Vendor GSTIN not found" : "Invoice no. / date missing";
    return result;
  }

  const rows = await poolQuery({
    client,
    query: `SELECT gstrec_id, gstin, invoice_number, invoice_date, invoice_value, taxable_value,
                   integrated_tax, central_tax, state_tax, cess,
                   gstr1_filing_status, gstr1_filing_date, gstr1_filing_period, gstr3b_filing_status
              FROM gst_records
             WHERE UPPER(TRIM(gstin)) = $1
               AND UPPER(TRIM(invoice_number)) = UPPER($2)
               AND (CASE WHEN EXTRACT(MONTH FROM invoice_date) >= 4 THEN EXTRACT(YEAR FROM invoice_date)::int
                         ELSE EXTRACT(YEAR FROM invoice_date)::int - 1 END) = $3
             ORDER BY gstrec_id DESC
             LIMIT 1`,
    values: [gstin, invoice_no, fy],
  });
  const record = rows[0] || null;
  result.record = record;
  if (!record) {
    result.reason = "Invoice not found in GST returns";
    return result;
  }
  const isY = (v) => String(v || "").trim().toUpperCase() === "Y";
  result.filed = isY(record.gstr1_filing_status) && isY(record.gstr3b_filing_status);
  if (result.filed) result.retention_amount = 0;
  else result.reason = `GSTR-1: ${record.gstr1_filing_status || "--"}, GSTR-3B: ${record.gstr3b_filing_status || "--"}`;
  return result;
}

/**
 * BG retention: ekko.bg_value % of the bill's Net Basic while the BG is not submitted and approved.
 * @param {number|string|null} netBasic bill Net Basic; without it only the percentage / BG status are returned
 */
async function getBgRetention(client, purchasing_doc_no, netBasic = null) {
  const [po, sdbg] = await Promise.all([
    poolQuery({ client, query: `SELECT bg_value FROM ekko WHERE ebeln = $1 LIMIT 1`, values: [purchasing_doc_no] }),
    poolQuery({
      client,
      query: `SELECT milestoneid, actualsubmissiondate FROM ${ACTUAL_SUBMISSION_DB} WHERE purchasing_doc_no = $1`,
      values: [purchasing_doc_no],
    }),
  ]);
  const sdbgRow = sdbg.find((r) => Number(r.milestoneid) === Number(MID_SDBG) && r.actualsubmissiondate);
  // a percentage: kept within 0-100 so the retention never exceeds the Net Basic
  const bg_percent = Math.min(100, Math.max(0, po[0]?.bg_value != null ? Number(po[0].bg_value) || 0 : 0));
  const bg_approved = Boolean(sdbgRow);
  // percentage actually applied to the bill (0 once the BG is approved)
  const bg_retention_percent = bg_approved ? 0 : bg_percent;
  return {
    bg_percent,
    bg_approved,
    bg_approved_date: sdbgRow?.actualsubmissiondate || null,
    bg_retention_percent,
    bg_retention_amt: netBasic === null || netBasic === undefined ? null : round2((Number(netBasic) || 0) * bg_retention_percent / 100),
  };
}

module.exports = { checkGstCompliance, getBgRetention, toInvoiceYmd };
