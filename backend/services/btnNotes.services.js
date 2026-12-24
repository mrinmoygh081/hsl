/**
 * Debit / Credit notes on vendor bills (material and service), one btn_debit_credit_note row per note.
 *
 *   Net Basic        = invoice basic + debit note basic - credit note basic
 *   Net with GST     = invoice basic + invoice GST (%) + debit note totals - credit note totals
 *   GST of a note    = checked in gst_records with the note's own number and date, like an invoice.
 *                      Not filed: the GST of a DEBIT note is retained. A CREDIT note is always cut in full.
 *
 * Older bills have only btn.debit_note / credit_note values and no rows here; they keep their earlier calculation.
 */
const { poolQuery, getQuery } = require("../config/pgDbConfig");
const { INSERT, UPDATE } = require("../lib/constant");
const { APPROVED } = require("../lib/status");
const { BTN_DEBIT_CREDIT_NOTE } = require("../lib/tableName");
const { generateQuery, getEpochTime } = require("../lib/utils");
const { checkGstCompliance } = require("./btnRetention.services");

const DEBIT_NOTE = "DEBIT_NOTE";
const CREDIT_NOTE = "CREDIT_NOTE";
const MAX_NOTES = 50;

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const sum = (list, fn) => round2(list.reduce((s, r) => s + fn(r), 0));
const gstPercent = (b) => (Number(b?.cgst) || 0) + (Number(b?.sgst) || 0) + (Number(b?.igst) || 0);
const noteGst = (n) => round2(Number(n.cgst_amount) + Number(n.sgst_amount) + Number(n.igst_amount));

/** real calendar date 'YYYY-MM-DD' */
const isYmd = (v) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
};

/**
 * Validate the note rows sent by the bill screens (array, or a JSON string from a multipart form).
 * Total is always worked out here.
 * @returns {{success:boolean, message?:string, rows?:object[]}}
 */
function validateNotes(input) {
  let list = input;
  if (typeof list === "string") {
    try {
      list = list.trim() ? JSON.parse(list) : [];
    } catch {
      return { success: false, message: "Invalid Debit/Credit note details." };
    }
  }
  if (list === undefined || list === null) list = [];
  if (!Array.isArray(list)) return { success: false, message: "Invalid Debit/Credit note details." };
  if (list.length > MAX_NOTES) return { success: false, message: `At most ${MAX_NOTES} Debit/Credit notes can be added to a bill.` };

  const rows = [];
  const seen = new Set();
  for (const [i, n] of list.entries()) {
    const at = `Debit/Credit note row ${i + 1}`;
    if (![DEBIT_NOTE, CREDIT_NOTE].includes(n?.note_type)) return { success: false, message: `${at}: please choose Debit Note or Credit Note.` };
    const original_invoice_no = String(n.original_invoice_no || "").trim();
    const note_no = String(n.note_no || "").trim();
    const note_date = String(n.note_date || "").slice(0, 10);
    if (!original_invoice_no || original_invoice_no.length > 50) return { success: false, message: `${at}: please enter the Original Invoice Number (up to 50 characters).` };
    if (!note_no || note_no.length > 50) return { success: false, message: `${at}: please enter the Credit/Debit Note number (up to 50 characters).` };
    if (!isYmd(note_date)) return { success: false, message: `${at}: please enter the DN/CN Date.` };
    const key = `${n.note_type}|${note_no.toUpperCase()}`;
    if (seen.has(key)) return { success: false, message: `${at}: note number ${note_no} is entered twice.` };
    seen.add(key);

    const amounts = {};
    for (const f of ["basic_amount", "cgst_amount", "sgst_amount", "igst_amount"]) {
      const v = n[f] === "" || n[f] === null || n[f] === undefined ? 0 : Number(n[f]);
      if (!Number.isFinite(v) || v < 0) return { success: false, message: `${at}: amounts must be 0 or more.` };
      amounts[f] = round2(v);
    }
    if (!(amounts.basic_amount > 0)) return { success: false, message: `${at}: Basic must be more than 0.` };
    if (amounts.igst_amount > 0 && (amounts.cgst_amount > 0 || amounts.sgst_amount > 0)) {
      return { success: false, message: `${at}: use either IGST or CGST + SGST, not both.` };
    }
    if (amounts.cgst_amount !== amounts.sgst_amount) return { success: false, message: `${at}: CGST and SGST must be equal.` };
    rows.push({ sl_no: i + 1, note_type: n.note_type, original_invoice_no, note_no, note_date, ...amounts, total_amount: round2(amounts.basic_amount + noteGst(amounts)) });
  }
  return { success: true, rows };
}

/** Amounts of a bill from its invoice basic value, GST % and notes */
function computeBillAmounts(invoice_value, gstPct, rows) {
  const basic = Number(invoice_value) || 0;
  const debits = rows.filter((r) => r.note_type === DEBIT_NOTE);
  const credits = rows.filter((r) => r.note_type === CREDIT_NOTE);
  const debit_basic = sum(debits, (r) => Number(r.basic_amount));
  const credit_basic = sum(credits, (r) => Number(r.basic_amount));
  const invoice_gst = round2((basic * gstPct) / 100);
  return {
    debit_basic,
    credit_basic,
    invoice_gst,
    net_claim_amount: round2(basic + debit_basic - credit_basic),
    net_with_gst: round2(basic + invoice_gst + sum(debits, (r) => Number(r.total_amount)) - sum(credits, (r) => Number(r.total_amount))),
  };
}

/** GST return check of every note; adds gst_filed, gst_reason and gst_retention_amt */
async function checkNotesGst(client, { purchasing_doc_no, gst_no }, rows) {
  const checked = [];
  for (const r of rows) {
    const gst = noteGst(r);
    const c = await checkGstCompliance(client, { purchasing_doc_no, gst_no, invoice_no: r.note_no, invoice_date: r.note_date });
    checked.push({ ...r, gst_filed: c.filed, gst_reason: c.reason, gst_retention_amt: r.note_type === DEBIT_NOTE && !c.filed ? gst : 0 });
  }
  return checked;
}

const noteRetention = (rows) => sum(rows, (r) => Number(r.gst_retention_amt));

/**
 * GST check of a bill: the invoice plus its notes.
 * filed / reason / record are the invoice's own; retention_amount = GST of the invoice and of the debit notes not filed.
 * @param {object} bill purchasing_doc_no, invoice_no, invoice_date, gst_no, invoice_value, cgst, sgst, igst, net_claim_amount, net_with_gst
 */
async function checkBillGst(client, bill, rows) {
  const { invoice_gst } = computeBillAmounts(bill.invoice_value, gstPercent(bill), rows);
  const invoice = await checkGstCompliance(
    client,
    // with note rows only the invoice's own GST belongs to the invoice
    rows.length ? { ...bill, net_claim_amount: 0, net_with_gst: invoice_gst } : bill,
  );
  const notes = await checkNotesGst(client, bill, rows);
  const note_gst_retention = noteRetention(notes);
  return { ...invoice, invoice_gst_retention: invoice.retention_amount, note_gst_retention, retention_amount: round2(invoice.retention_amount + note_gst_retention), notes };
}

async function saveNotes(client, { btn_num, purchasing_doc_no, created_by }, checkedRows) {
  const created_at = getEpochTime();
  for (const r of checkedRows) {
    // eslint-disable-next-line no-unused-vars
    const { gst_reason, ...row } = r;
    const { q, val } = generateQuery(INSERT, BTN_DEBIT_CREDIT_NOTE, { ...row, btn_num, purchasing_doc_no, created_by, created_at });
    await poolQuery({ client, query: q, values: val });
  }
}

const getNotes = (client, btn_num, purchasing_doc_no) =>
  poolQuery({
    client,
    query: `SELECT id, sl_no, note_type, original_invoice_no, note_no, note_date, basic_amount, cgst_amount, sgst_amount,
                   igst_amount, total_amount, gst_filed, gst_retention_amt
              FROM ${BTN_DEBIT_CREDIT_NOTE} WHERE btn_num = $1 AND purchasing_doc_no = $2 ORDER BY sl_no, id`,
    values: [btn_num, purchasing_doc_no],
  });

/** Keep the filing result the bill was settled with (Finance approval / certifying authority forward) */
async function saveNotesGstResult(client, checkedRows) {
  for (const r of checkedRows) {
    const { q, val } = generateQuery(UPDATE, BTN_DEBIT_CREDIT_NOTE, { gst_filed: r.gst_filed, gst_retention_amt: r.gst_retention_amt }, { id: r.id });
    await poolQuery({ client, query: q, values: val });
  }
}

/** Notes of a saved bill: checked live while the bill is open, as settled afterwards */
async function getBillNotes(client, btn_num, purchasing_doc_no) {
  const rows = await getNotes(client, btn_num, purchasing_doc_no);
  if (!rows.length) return { notes: [], note_gst_retention: 0 };
  const [bill] = await poolQuery({
    client,
    query: `SELECT (SELECT b.gst_no FROM btn b WHERE b.btn_num = $1 AND b.purchasing_doc_no = $2 LIMIT 1) AS gst_no,
                   (EXISTS (SELECT 1 FROM btn b WHERE b.btn_num = $1 AND b.purchasing_doc_no = $2 AND b.status = $3)
                    OR EXISTS (SELECT 1 FROM btn_service_certify_authority a WHERE a.btn_num = $1)) AS settled`,
    values: [btn_num, purchasing_doc_no, APPROVED],
  });
  const notes = bill?.settled ? rows : await checkNotesGst(client, { purchasing_doc_no, gst_no: bill?.gst_no }, rows);
  return { notes, note_gst_retention: noteRetention(notes) };
}

/**
 * CGST / SGST / IGST amounts of a bill that has notes, for the SAP bill entry.
 * null when the bill has none (the GST % of the net claim is then right).
 */
async function getBillGstAmounts(btn_num) {
  const rows = await getQuery({ query: `SELECT * FROM ${BTN_DEBIT_CREDIT_NOTE} WHERE btn_num = $1`, values: [btn_num] });
  if (!rows?.length) return null;
  const [bill] = await getQuery({
    query: `SELECT invoice_value, cgst, sgst, igst FROM btn WHERE btn_num = $1
            UNION ALL
            SELECT invoice_value, cgst, sgst, igst FROM btn_service_hybrid WHERE btn_num = $1 LIMIT 1`,
    values: [btn_num],
  });
  const amount = (key) =>
    round2(((Number(bill?.invoice_value) || 0) * (Number(bill?.[key]) || 0)) / 100 + sum(rows, (r) => (r.note_type === DEBIT_NOTE ? 1 : -1) * Number(r[`${key}_amount`])));
  return { cgst: amount("cgst"), sgst: amount("sgst"), igst: amount("igst") };
}

module.exports = {
  DEBIT_NOTE,
  CREDIT_NOTE,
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
  getBillGstAmounts,
};
