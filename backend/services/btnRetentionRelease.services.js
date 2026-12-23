/**
 * Material bill retention release (SAP zovms_ret_rele).
 *
 * The retentions kept on an approved bill are posted by MIRO to its F-41 retention document
 * (btn_do.sap_f41_doc / sap_f41_fiscal_year). Finance later releases them, all or part, one call per release:
 *
 *   POST SAP_RETENTION_RELEASE_API_URL (default http://10.100.2.45:50100/sap/bc/zovms_ret_rele?sap-client=200)
 *   { header: { vendor, refdoc: F-41 doc, reffiscalyear, remarks },
 *     gl_items: [{ gl_account (btn_deduction_gl), item_amount, item_text: retention name }] }
 *   -> { status: "SUCCESS", retentiondocno, retentionfiscalyear, messages: [...] }
 *
 * status SUCCESS with a retention document = released; SAP's messages are kept and shown as warnings.
 * Released amounts are recorded in btn_retention_release(_line); a retention can't be released beyond what was kept.
 */
const process = require("process");
const { poolQuery } = require("../config/pgDbConfig");
const { getEpochTime } = require("../lib/utils");
const { callSap, pick, isSuccess, sapMessages, sapCallError, SAP_NOT_CONNECTED } = require("./sapZfbc.services");

const DEFAULT_RELEASE_URL = "http://10.100.2.45:50100/sap/bc/zovms_ret_rele?sap-client=200";

/** Retentions that can be released, with the name sent as SAP item_text */
const RETENTION_TYPES = {
  BG_RETENTION: "BG Retention",
  ANY_OTHER_RETENTION: "Any Other Retention",
  PF_ESI: "PF / ESI",
  SECURITY_DEPOSIT_CONTRACTORS: "Security Deposit From Contractors",
  ADVANCE_ADJUSTMENT: "Advance Adjustment",
};
const RETENTION_KEYS = Object.keys(RETENTION_TYPES);
/** Kept by Finance as statutory deductions (btn_deduction); the other two are Dealing Officer entries on btn_do */
const FINANCE_KEYS = ["PF_ESI", "SECURITY_DEPOSIT_CONTRACTORS", "ADVANCE_ADJUSTMENT"];

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/**
 * Retentions of a bill: kept, released so far and still releasable, plus the release history.
 * lock = true locks the bill's btn_do row (use inside a transaction) so two releases can't run at once.
 */
async function getRetentionRelease(client, { btn_num, purchasing_doc_no, lock = false }) {
  const [bill] = await poolQuery({
    client,
    query: `SELECT d.bg_retention_amt, d.other_deduction, d.any_other_retension_amount,
                   d.sap_miro_no, d.sap_f41_doc, d.sap_f41_fiscal_year, d.miro_reversal_status, d.f41_reversal_status,
                   btn.vendor_code, ekko.lifnr
              FROM btn_do d
              LEFT JOIN btn ON btn.btn_num = d.btn_num AND btn.purchasing_doc_no = d.purchasing_doc_no
              LEFT JOIN ekko ON ekko.ebeln = d.purchasing_doc_no
             WHERE d.btn_num = $1 AND d.purchasing_doc_no = $2
             ${lock ? "FOR UPDATE OF d" : ""}`,
    values: [btn_num, purchasing_doc_no],
  });
  if (!bill) return null;

  const [financeRows, releasedRows, glRows, releases] = await Promise.all([
    poolQuery({
      client,
      query: `SELECT deduction_type, SUM(amount) AS amount FROM btn_deduction
               WHERE btn_num = $1 AND purchasing_doc_no = $2 AND deduction_type = ANY($3) GROUP BY deduction_type`,
      values: [btn_num, purchasing_doc_no, FINANCE_KEYS],
    }),
    poolQuery({
      client,
      query: `SELECT deduction_key, SUM(amount) AS amount FROM btn_retention_release_line
               WHERE btn_num = $1 AND purchasing_doc_no = $2 GROUP BY deduction_key`,
      values: [btn_num, purchasing_doc_no],
    }),
    poolQuery({
      client,
      query: `SELECT deduction_key, TRIM(account_no) AS account_no FROM btn_deduction_gl WHERE deduction_key = ANY($1)`,
      values: [RETENTION_KEYS],
    }),
    poolQuery({
      client,
      query: `SELECT r.id, r.total_amount, r.remarks, r.sap_retention_doc_no, r.sap_retention_fiscal_year, r.sap_messages,
                     r.released_by, r.released_at, u.cname AS released_by_name,
                     COALESCE(json_agg(json_build_object('deduction_key', l.deduction_key, 'item_text', l.item_text,
                                                         'gl_account', l.gl_account, 'amount', l.amount) ORDER BY l.id)
                              FILTER (WHERE l.id IS NOT NULL), '[]') AS lines
                FROM btn_retention_release r
                LEFT JOIN btn_retention_release_line l ON l.release_id = r.id
                LEFT JOIN pa0002 u ON u.pernr::character varying = r.released_by
               WHERE r.btn_num = $1 AND r.purchasing_doc_no = $2
               GROUP BY r.id, u.cname
               ORDER BY r.id`,
      values: [btn_num, purchasing_doc_no],
    }),
  ]);

  const kept = {
    // same source as the MIRO gl_items (sapZfbc.services collectDeductions)
    BG_RETENTION: Number(bill.bg_retention_amt ?? bill.other_deduction) || 0,
    ANY_OTHER_RETENTION: Number(bill.any_other_retension_amount) || 0,
  };
  financeRows.forEach((r) => (kept[r.deduction_type] = Number(r.amount) || 0));
  const released = Object.fromEntries(releasedRows.map((r) => [r.deduction_key, Number(r.amount) || 0]));
  const glByKey = Object.fromEntries(glRows.map((r) => [r.deduction_key, r.account_no]));

  const items = RETENTION_KEYS.map((key) => {
    const retained = round2(kept[key]);
    const done = round2(released[key]);
    return {
      deduction_key: key,
      label: RETENTION_TYPES[key],
      gl_account: glByKey[key] || null,
      retained,
      released: done,
      remaining: round2(Math.max(0, retained - done)),
    };
  }).filter((i) => i.retained > 0 || i.released > 0);

  return {
    vendor: String(bill.lifnr || bill.vendor_code || ""),
    ref_doc: bill.sap_f41_doc || null,
    ref_fiscal_year: bill.sap_f41_fiscal_year || null,
    reversed: bill.f41_reversal_status === "Y" || bill.miro_reversal_status === "Y",
    items,
    releases,
  };
}

/** Why the bill's retentions can't be released now, or null */
function releaseBlocker(info) {
  if (!info) return "Bill not found.";
  if (!info.ref_doc || !info.ref_fiscal_year) return "This bill has no SAP retention (F-41) document to release against.";
  if (info.reversed) return "The MIRO or retention (F-41) document of this bill has been reversed in SAP.";
  if (!info.items.some((i) => i.remaining > 0)) return "There is no retention left to release on this bill.";
  return null;
}

/**
 * Release the chosen retentions in SAP and record them. Call inside a transaction.
 * lines: [{ deduction_key, amount }]
 * @returns {{success:boolean, message:string, data?:object}}
 */
async function releaseRetention(client, { btn_num, purchasing_doc_no, lines, remarks, released_by }) {
  const info = await getRetentionRelease(client, { btn_num, purchasing_doc_no, lock: true });
  const blocker = releaseBlocker(info);
  if (blocker) return { success: false, message: blocker };

  if (!Array.isArray(lines) || !lines.length) return { success: false, message: "Please choose at least one retention to release." };
  const byKey = Object.fromEntries(info.items.map((i) => [i.deduction_key, i]));
  const seen = new Set();
  const glItems = [];
  for (const line of lines) {
    const item = byKey[line?.deduction_key];
    if (!item || seen.has(item.deduction_key)) return { success: false, message: "Invalid retention type." };
    seen.add(item.deduction_key);
    const amount = round2(line.amount);
    if (!(amount > 0) || amount > item.remaining) {
      return { success: false, message: `${item.label}: the release amount must be more than 0 and at most ${item.remaining.toFixed(2)}.` };
    }
    if (!item.gl_account) return { success: false, message: `No GL account mapped for ${item.deduction_key} (btn_deduction_gl). Please contact IT.` };
    glItems.push({ gl_account: item.gl_account, item_amount: amount, item_text: item.label, deduction_key: item.deduction_key });
  }

  const payload = {
    header: { vendor: info.vendor, refdoc: String(info.ref_doc), reffiscalyear: String(info.ref_fiscal_year), remarks: remarks || "" },
    gl_items: glItems.map(({ gl_account, item_amount, item_text }) => ({ gl_account, item_amount, item_text })),
  };

  let result;
  try {
    result = await callSap(process.env.SAP_RETENTION_RELEASE_API_URL || DEFAULT_RELEASE_URL, payload);
  } catch (error) {
    console.error("[ERROR] SAP retention release", error?.error?.message || error?.message || error);
    const detail = sapCallError(error);
    return { success: false, message: detail ? `${SAP_NOT_CONNECTED} (${detail})` : SAP_NOT_CONNECTED };
  }

  const messages = sapMessages(result.body);
  const docNo = pick(result.body, ["retentiondocno", "retention_doc_no"]);
  const fiscalYear = pick(result.body, ["retentionfiscalyear", "retention_fiscal_year"]);
  if (!isSuccess(result) || !docNo) {
    console.error("[ERROR] SAP retention release response", result.statusCode, result.raw);
    if (!messages.length) messages.push(isSuccess(result) ? "SAP did not return the retention document number." : SAP_NOT_CONNECTED);
    return { success: false, message: `SAP retention release failed: ${messages.join("; ")}`, data: { sap_messages: messages } };
  }

  const total = round2(glItems.reduce((s, g) => s + g.item_amount, 0));
  try {
    const [header] = await poolQuery({
      client,
      query: `INSERT INTO btn_retention_release
                (btn_num, purchasing_doc_no, vendor_code, ref_doc, ref_fiscal_year, total_amount, remarks,
                 sap_retention_doc_no, sap_retention_fiscal_year, sap_messages, sap_response, released_by, released_at)
              VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING id`,
      values: [
        btn_num,
        purchasing_doc_no,
        info.vendor,
        String(info.ref_doc),
        String(info.ref_fiscal_year),
        total,
        remarks || null,
        String(docNo),
        fiscalYear ? String(fiscalYear) : null,
        messages.length ? messages.join("\n") : null,
        result.raw,
        released_by,
        getEpochTime(),
      ],
    });
    for (const g of glItems) {
      await poolQuery({
        client,
        query: `INSERT INTO btn_retention_release_line (release_id, btn_num, purchasing_doc_no, deduction_key, gl_account, amount, item_text)
                VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        values: [header.id, btn_num, purchasing_doc_no, g.deduction_key, g.gl_account, g.item_amount, g.item_text],
      });
    }
  } catch (error) {
    // SAP has already posted the release: log what it returned so it can be recorded by hand
    console.error(`[ERROR] SAP retention ${docNo} released for BTN ${btn_num} / PO ${purchasing_doc_no} but not saved in OVMS`, error, result.raw);
    throw error;
  }

  return {
    success: true,
    message: `Retention released in SAP. Retention document: ${docNo}${fiscalYear ? `/${fiscalYear}` : ""}.`,
    data: { retention_doc_no: String(docNo), retention_fiscal_year: fiscalYear ? String(fiscalYear) : null, total_amount: total, sap_messages: messages },
  };
}

module.exports = { getRetentionRelease, releaseBlocker, releaseRetention, RETENTION_TYPES };
