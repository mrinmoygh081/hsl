/**
 * To-Be 6.15 statutory deductions on material bills, entered by the Dealing Officer.
 * Rows live in btn_deduction (one row per deduction type, OTHER_RECOVERY may repeat).
 */
const { poolQuery } = require("../config/pgDbConfig");
const { INSERT, BTN_DEDUCTION_TYPES, BTN_DEDUCTION_RATES, GST_TDS_PO_THRESHOLD, LD_RATE_PER_WEEK, LD_MATERIAL_GRACE_DAYS, LD_DEFAULT_MAX_PERCENT } = require("../lib/constant");
const { getBgRetention } = require("./btnRetention.services");
const { getBgInterest } = require("./btnBgInterest.services");
const { BTN_DEDUCTION } = require("../lib/tableName");
const { generateQuery, getEpochTime } = require("../lib/utils");

const ALLOWED = new Set(Object.values(BTN_DEDUCTION_TYPES));
const round2 = (n) => parseFloat((Number(n) || 0).toFixed(2));

/** Max LD % of the PO (zpo_milestone.ld_max), LD_DEFAULT_MAX_PERCENT when the PO has none */
async function getPoMaxLd(client, purchasing_doc_no) {
  const rows = await poolQuery({
    client,
    query: `SELECT MAX(NULLIF(ld_max, '')) AS ld_max FROM zpo_milestone WHERE ebeln = $1`,
    values: [purchasing_doc_no],
  });
  const v = parseFloat(rows[0]?.ld_max);
  return Number.isFinite(v) ? v : LD_DEFAULT_MAX_PERCENT;
}

/** PO figures the DO / Finance screens need to calculate deductions. btn_num: the bill being processed, if any */
async function getDeductionDefaults(client, purchasing_doc_no, btn_num = null) {
  const [po, milestone, bg, bgRetention, bgInterest] = await Promise.all([
    poolQuery({
      client,
      query: `SELECT COALESCE(SUM(NULLIF(netwr, '')::numeric), 0) AS po_value FROM ekpo WHERE ebeln = $1 AND (loekz IS NULL OR loekz <> 'L')`,
      values: [purchasing_doc_no],
    }),
    // LD min / max come with the PO header customer data (zpo_milestone)
    poolQuery({
      client,
      query: `SELECT MAX(NULLIF(ld_min, '')) AS ld_min, MAX(NULLIF(ld_max, '')) AS ld_max FROM zpo_milestone WHERE ebeln = $1`,
      values: [purchasing_doc_no],
    }),
    poolQuery({
      client,
      query: `SELECT COALESCE(
                (SELECT NULLIF(bg_ammount::text, '')::numeric FROM sdbg_entry WHERE purchasing_doc_no = $1 ORDER BY created_at DESC LIMIT 1),
                (SELECT bg_amount FROM po_bg_terms WHERE purchasing_doc_no = $1 LIMIT 1)
              ) AS bg_amount`,
      values: [purchasing_doc_no],
    }),
    getBgRetention(client, purchasing_doc_no),
    getBgInterest(client, purchasing_doc_no, btn_num),
  ]);
  const ldMaxPo = parseFloat(milestone[0]?.ld_max);
  const po_value = round2(po[0]?.po_value);
  return {
    po_value,
    gst_tds_applicable: po_value > GST_TDS_PO_THRESHOLD,
    gst_tds_threshold: GST_TDS_PO_THRESHOLD,
    ld_min: milestone[0]?.ld_min ?? null,
    // Max LD % from the PO terms; 5% when the PO has none
    ld_max: Number.isFinite(ldMaxPo) ? ldMaxPo : LD_DEFAULT_MAX_PERCENT,
    ld_max_from_po: Number.isFinite(ldMaxPo),
    ld_rate_per_week: LD_RATE_PER_WEEK,
    ld_material_grace_days: LD_MATERIAL_GRACE_DAYS,
    bg_amount: bg[0]?.bg_amount != null ? round2(bg[0].bg_amount) : null,
    rates: BTN_DEDUCTION_RATES,
    bg_interest: bgInterest,
    ...bgRetention,
  };
}

/**
 * Validate deduction rows from the DO screen.
 * @returns {{success:boolean, message?:string, rows?:object[], total?:number}}
 */
function validateDeductions(input) {
  const list = Array.isArray(input) ? input : [];
  const rows = [];
  for (const d of list) {
    if (!d || !d.deduction_type) continue;
    if (!ALLOWED.has(d.deduction_type)) return { success: false, message: `Unknown deduction ${d.deduction_type}.` };
    const amount = Number(d.amount);
    if (!Number.isFinite(amount) || amount < 0) return { success: false, message: `Invalid amount for ${d.deduction_type}.` };
    if (amount === 0) continue;
    if (d.deduction_type === BTN_DEDUCTION_TYPES.OTHER_RECOVERY && !String(d.remarks || "").trim()) {
      return { success: false, message: "Please enter the nature / remarks of other recoveries." };
    }
    rows.push({
      deduction_type: d.deduction_type,
      base_amount: d.base_amount != null && d.base_amount !== "" ? round2(d.base_amount) : null,
      rate: d.rate != null && d.rate !== "" ? Number(d.rate) : null,
      amount: round2(amount),
      remarks: d.remarks ? String(d.remarks).slice(0, 500) : null,
    });
  }
  return { success: true, rows, total: round2(rows.reduce((s, r) => s + r.amount, 0)) };
}

/** Replace the BTN's deduction rows (DO may re-submit after a return). */
async function saveDeductions(client, { btn_num, purchasing_doc_no, created_by }, rows) {
  await poolQuery({ client, query: `DELETE FROM ${BTN_DEDUCTION} WHERE btn_num = $1 AND purchasing_doc_no = $2`, values: [btn_num, purchasing_doc_no] });
  const created_at = getEpochTime();
  for (const r of rows) {
    const { q, val } = generateQuery(INSERT, BTN_DEDUCTION, { ...r, btn_num, purchasing_doc_no, created_by, created_at });
    await poolQuery({ client, query: q, values: val });
  }
}

async function getDeductions(client, btn_num, purchasing_doc_no) {
  return poolQuery({
    client,
    query: `SELECT deduction_type, base_amount, rate, amount, remarks, created_by, created_at FROM ${BTN_DEDUCTION}
             WHERE btn_num = $1 AND purchasing_doc_no = $2 ORDER BY id`,
    values: [btn_num, purchasing_doc_no],
  });
}

module.exports = {
  getPoMaxLd,
  getDeductionDefaults,
  validateDeductions,
  saveDeductions,
  getDeductions,
};
