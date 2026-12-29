/**
 * Work completion documents of a service PO (table service_wcc).
 *
 * One thread (reference_no) per stage / part of the work, one row per action:
 *   vendor                SUBMITTED     drafts and work dates; again on the same reference after REJECTED
 *   Certifying Authority  ACCEPTED -> APPROVED, or REJECTED
 *   Certifying Authority  WCC_UPLOADED  approved WCC, when SAP has no WCC of that kind; repeatable after APPROVED
 */
const { poolQuery } = require("../config/pgDbConfig");
const { INSERT, PO_LINE_ITEM_DELETE_FLAG } = require("../lib/constant");
const { SUBMITTED, ACCEPTED, APPROVED, REJECTED, WCC_UPLOADED } = require("../lib/status");
const { SERVICE_WCC, WCC_TABLE } = require("../lib/tableName");
const { generateQuery, getEpochTime } = require("../lib/utils");

/** Files of a vendor submission: upload field -> column and label. All are mandatory. */
const DRAFT_FILES = {
  draft_wcc: { column: "draft_wcc_path", label: "Draft WCC" },
  draft_invoice: { column: "draft_invoice_path", label: "Draft Invoice" },
  hindrance_register: { column: "hindrance_register_path", label: "Hindrance Register" },
  growth_of_work: { column: "growth_of_work_path", label: "Growth of Work" },
};

/** Status a thread must have before each action */
const ALLOWED_FROM = {
  [SUBMITTED]: [REJECTED],
  [ACCEPTED]: [SUBMITTED],
  [APPROVED]: [SUBMITTED, ACCEPTED],
  [REJECTED]: [SUBMITTED, ACCEPTED],
  [WCC_UPLOADED]: [APPROVED, WCC_UPLOADED],
};
const canMoveTo = (from, to) => Boolean(ALLOWED_FROM[to]?.includes(from));

/** Service PO line: no material number, or a service material (same rule as the PO type on the PO page) */
const isServiceLine = (matnr) => {
  const m = String(matnr || "").trim();
  return !m || m.includes("SER");
};

async function hasServiceItems(client, purchasing_doc_no) {
  const rows = await poolQuery({
    client,
    query: `SELECT matnr FROM ekpo WHERE ebeln = $1 AND COALESCE(loekz, '') <> $2`,
    values: [purchasing_doc_no, PO_LINE_ITEM_DELETE_FLAG],
  });
  return rows.some((r) => isServiceLine(r.matnr));
}

/** Latest row of a thread. Inside a transaction it also makes other actions on the same thread wait. */
async function lockLatest(client, reference_no, purchasing_doc_no) {
  await poolQuery({ client, query: `SELECT pg_advisory_xact_lock(hashtext($1))`, values: [reference_no] });
  const rows = await poolQuery({
    client,
    query: `SELECT * FROM ${SERVICE_WCC} WHERE reference_no = $1 AND purchasing_doc_no = $2 ORDER BY seq_no DESC, created_at DESC LIMIT 1`,
    values: [reference_no, purchasing_doc_no],
  });
  return rows[0] || null;
}

async function addAction(client, row) {
  const { q, val } = generateQuery(INSERT, SERVICE_WCC, { ...row, created_at: getEpochTime() });
  await poolQuery({ client, query: q, values: val });
}

/** Threads of a PO, newest first, each with its actions (newest first) */
async function listThreads(client, purchasing_doc_no) {
  const rows = await poolQuery({
    client,
    query: `SELECT w.*, ca.cname AS certifying_authority_name, COALESCE(NULLIF(u.cname, ''), v.name) AS created_by_name
              FROM ${SERVICE_WCC} w
              LEFT JOIN pa0002 ca ON ca.pernr::text = w.certifying_authority
              LEFT JOIN pa0002 u ON u.pernr::text = w.created_by_id
              LEFT JOIN lfa1 v ON v.lifnr = w.created_by_id
             WHERE w.purchasing_doc_no = $1
             ORDER BY w.seq_no DESC, w.created_at DESC`,
    values: [purchasing_doc_no],
  });
  const threads = new Map();
  rows.forEach((r) => {
    if (!threads.has(r.reference_no)) {
      const { reference_no, status, certifying_authority, certifying_authority_name } = r;
      threads.set(reference_no, { reference_no, status, certifying_authority, certifying_authority_name, actions: [] });
    }
    threads.get(r.reference_no).actions.push(r);
  });
  return [...threads.values()].sort((a, b) => Number(b.actions[0].created_at) - Number(a.actions[0].created_at));
}

/** SAP date text 'YYYYMMDD' or 'YYYY-MM-DD' -> 'YYYY-MM-DD'; blank and 00000000 -> null */
const sapYmd = (v) => {
  const m = String(v || "").trim().match(/^(\d{4})-?(\d{2})-?(\d{2})/);
  return m && m[1] !== "0000" && m[2] !== "00" && m[3] !== "00" ? `${m[1]}-${m[2]}-${m[3]}` : null;
};
const itemNo = (v) => String(v ?? "").trim().replace(/^0+/, "");

/**
 * Finds when the work behind a service GRN line was completed.
 * SAP WCCs of the PO line come first, then approved WCCs uploaded by the Certifying Authority (these are not per line).
 * The GRN is posted after its WCC, so the latest completion on or before the GRN date is used.
 * @returns {Promise<(po_lineitem:any, grnDate:string|null) => ({completion_date:string, due_date:string|null, wcc_no:string}|null)>}
 *          due_date: extension date, else scheduled date of the SAP WCC; null = use the PO delivery date
 */
async function getCompletionFinder(client, purchasing_doc_no) {
  const [sapRows, uploadedRows] = await Promise.all([
    poolQuery({
      client,
      query: `SELECT wccid, itemid, extension, ext_date, schd_comp_date, act_comp_date FROM ${WCC_TABLE} WHERE eblen = $1`,
      values: [purchasing_doc_no],
    }),
    poolQuery({
      client,
      query: `SELECT DISTINCT ON (reference_no) reference_no, status, to_char(work_completion_date, 'YYYY-MM-DD') AS completion_date
                FROM ${SERVICE_WCC} WHERE purchasing_doc_no = $1
               ORDER BY reference_no, seq_no DESC, created_at DESC`,
      values: [purchasing_doc_no],
    }),
  ]);

  const sap = sapRows
    .map((r) => ({
      item: itemNo(r.itemid),
      wcc_no: r.wccid,
      completion_date: sapYmd(r.act_comp_date),
      due_date: (String(r.extension || "").trim().toUpperCase() !== "N" && sapYmd(r.ext_date)) || sapYmd(r.schd_comp_date),
    }))
    .filter((r) => r.completion_date);
  const uploaded = uploadedRows
    .filter((r) => r.status === WCC_UPLOADED && r.completion_date)
    .map((r) => ({ wcc_no: r.reference_no, completion_date: r.completion_date, due_date: null }));

  const latest = (rows, grnDate) =>
    rows.filter((r) => !grnDate || r.completion_date <= grnDate).sort((a, b) => b.completion_date.localeCompare(a.completion_date))[0] || null;

  return (po_lineitem, grnDate) => latest(sap.filter((r) => r.item === itemNo(po_lineitem)), grnDate) || latest(uploaded, grnDate);
}

module.exports = { DRAFT_FILES, canMoveTo, isServiceLine, hasServiceItems, lockLatest, addAction, listThreads, getCompletionFinder };
