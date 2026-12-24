/**
 * BG interest: 8.75% p.a. on the BG amount for the delay in submitting the BG.
 *
 *   Due date = PO date (ekko.aedat) + BG_SUBMISSION_DAYS
 *   Delay    = BG date (BG issue date) - due date, in days
 *   Interest = BG amount x rate x delay / 365
 *
 * The BG is the first approved SDBG / IB / DD of the PO - the same submissions that end the BG retention.
 * No approved BG: no interest, the BG retention applies instead.
 * Finance decides on each bill (checkbox) whether to recover it. Until it is recovered on a bill or on a BG
 * retention release claim of the same PO, the remaining amount is reported as pending.
 */
const { poolQuery } = require("../config/pgDbConfig");
const { ACTION_SDBG, ACTION_IB, ACTION_DD, BG_SUBMISSION_DAYS, BTN_DEDUCTION_RATES, BTN_DEDUCTION_TYPES } = require("../lib/constant");
const { APPROVED, REJECTED, RETURN_TO_DO, BTN_STATUS_REVERSED } = require("../lib/status");
const { toInvoiceYmd } = require("./btnRetention.services");

const DAY_MS = 86400000;
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const ymdToUtc = (ymd) => Date.parse(`${ymd}T00:00:00Z`);

/** Pure calculation; dates are 'YYYY-MM-DD' */
function calculateBgInterest({ po_date, bg_date, bg_amount }) {
  const rate = BTN_DEDUCTION_RATES.BG_INTEREST;
  const due_date = po_date ? new Date(ymdToUtc(po_date) + BG_SUBMISSION_DAYS * DAY_MS).toISOString().slice(0, 10) : null;
  const delay_days = due_date && bg_date ? Math.max(0, Math.round((ymdToUtc(bg_date) - ymdToUtc(due_date)) / DAY_MS)) : 0;
  return { rate, due_date, delay_days, interest: round2(((Number(bg_amount) || 0) * rate * delay_days) / 36500) };
}

/**
 * @param {string|null} excludeBtn bill being processed: its own saved BG interest is not counted as already recovered
 */
async function getBgInterest(client, purchasing_doc_no, excludeBtn = null) {
  const [po, bg, onBills, onClaims] = await Promise.all([
    poolQuery({ client, query: `SELECT aedat FROM ekko WHERE ebeln = $1 LIMIT 1`, values: [purchasing_doc_no] }),
    poolQuery({
      client,
      query: `SELECT e.bg_no, COALESCE(e.first_bg_date, e.bg_date) AS bg_date, COALESCE(e.first_bg_amount, e.bg_ammount) AS bg_amount
                FROM sdbg_entry e
               WHERE e.purchasing_doc_no = $1 AND e.status = $2 AND COALESCE(e.first_bg_date, e.bg_date, 0) > 0
                 AND EXISTS (SELECT 1 FROM sdbg s WHERE s.purchasing_doc_no = e.purchasing_doc_no
                                AND s.reference_no = e.reference_no AND s.action_type = ANY($3))
               ORDER BY COALESCE(e.first_bg_date, e.bg_date), e.created_at LIMIT 1`,
      values: [purchasing_doc_no, APPROVED, [ACTION_SDBG, ACTION_IB, ACTION_DD]],
    }),
    // deductions are saved when Finance approves; a rejected / returned / reversed bill recovers nothing
    poolQuery({
      client,
      query: `SELECT d.btn_num, SUM(d.amount) AS amount
                FROM btn_deduction d
                JOIN btn b ON b.btn_num = d.btn_num AND b.purchasing_doc_no = d.purchasing_doc_no
               WHERE d.purchasing_doc_no = $1 AND d.deduction_type = $2 AND d.btn_num <> $3
                 AND COALESCE(b.status, '') <> ALL($4)
               GROUP BY d.btn_num`,
      values: [purchasing_doc_no, BTN_DEDUCTION_TYPES.BG_INTEREST, excludeBtn || "", [REJECTED, RETURN_TO_DO, BTN_STATUS_REVERSED]],
    }),
    poolQuery({
      client,
      query: `SELECT btn_num, SUM(bg_interest_recovered) AS amount FROM btn_bg_retention_line
               WHERE purchasing_doc_no = $1 AND bg_interest_recovered > 0 GROUP BY btn_num`,
      values: [purchasing_doc_no],
    }),
  ]);

  const po_date = toInvoiceYmd(po[0]?.aedat);
  const bg_date = toInvoiceYmd(bg[0]?.bg_date);
  const bg_amount = round2(bg[0]?.bg_amount);
  const calc = calculateBgInterest({ po_date, bg_date, bg_amount });
  const recoveries = [...onBills, ...onClaims].map((r) => ({ btn_num: r.btn_num, amount: round2(r.amount) }));
  const recovered = round2(recoveries.reduce((s, r) => s + r.amount, 0));
  return {
    purchasing_doc_no,
    bg_submitted: Boolean(bg[0]),
    bg_no: bg[0]?.bg_no || null,
    po_date,
    bg_date,
    bg_amount,
    ...calc,
    recovered,
    recoveries,
    pending: round2(Math.max(0, calc.interest - recovered)),
  };
}

/** Only one recovery of a PO's BG interest at a time (held until the transaction ends) */
const lockBgInterest = (client, purchasing_doc_no) =>
  poolQuery({ client, query: `SELECT pg_advisory_xact_lock(hashtext($1))`, values: [`BG_INTEREST:${purchasing_doc_no}`] });

/** btn_deduction row for the pending interest */
const bgInterestRow = (i) => ({
  deduction_type: BTN_DEDUCTION_TYPES.BG_INTEREST,
  base_amount: i.bg_amount,
  rate: i.rate,
  amount: i.pending,
  remarks: `${i.delay_days} days BG submission delay`,
});

module.exports = { calculateBgInterest, getBgInterest, lockBgInterest, bgInterestRow };
