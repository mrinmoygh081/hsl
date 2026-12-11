/**
 * GRN selection for material bills (To-Be 6.14).
 * The vendor (or the DO on the vendor's behalf) picks one or more GRNs of the PO instead of
 * finding them through the invoice number. GRNs may come from different gate entries.
 *
 * Basis: GRN = mseg movement 101 not reversed by 102 (see getGrnDetails), value = quantity x PO
 * net price, minus 122 returns not reversed by 123. A GRN already linked to a BTN whose latest
 * status is not REJECTED cannot be billed again.
 */
const { poolQuery } = require("../config/pgDbConfig");
const { REJECTED } = require("../lib/status");
const { calculateTotalGrnValue } = require("../utils/btnUtils");
const { getGrnDetails, getReturnedGrnDetailsByGrnNos } = require("./btn.services");

const round2 = (n) => parseFloat((Number(n) || 0).toFixed(2));

/** btn.grn_nos holds JSON (array of strings or {grn_no}) or a plain comma separated string. */
const parseGrnNos = (raw) => {
  if (!raw) return [];
  try {
    const v = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (Array.isArray(v))
      return v
        .map((g) => (typeof g === "object" ? g?.grn_no : g))
        .filter(Boolean)
        .map(String);
  } catch {
    /* not JSON */
  }
  return String(raw)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
};

/**
 * GRN numbers already billed on this PO (BTN whose latest btn_list status is not REJECTED).
 * @param {string} [excludeBtnNum] ignore this BTN's own GRNs (DO re-selecting GRNs of a bill)
 * @returns {Promise<Map<string,string>>} grn_no -> btn_num
 */
async function getBilledGrnMap(client, purchasing_doc_no, excludeBtnNum) {
  const rows = await poolQuery({
    client,
    query: `SELECT b.btn_num, b.grn_nos, latest.status
              FROM btn b
              LEFT JOIN LATERAL (
                SELECT bl.status FROM btn_list bl
                 WHERE bl.btn_num = b.btn_num AND bl.purchasing_doc_no = b.purchasing_doc_no
                 ORDER BY bl.created_at DESC, bl.id DESC LIMIT 1
              ) latest ON TRUE
             WHERE b.purchasing_doc_no = $1`,
    values: [purchasing_doc_no],
  });
  const billed = new Map();
  rows.filter((r) => r.status !== REJECTED && r.btn_num !== excludeBtnNum).forEach((r) => parseGrnNos(r.grn_nos).forEach((g) => billed.set(g, r.btn_num)));
  return billed;
}

/** Group GRN line items + returns into one summary per GRN number. */
async function summariseGrns(client, purchasing_doc_no, grnNos) {
  if (!grnNos.length) return [];

  const [items, returns, gateEntries, headers] = await Promise.all([
    getGrnDetails(client, grnNos),
    getReturnedGrnDetailsByGrnNos(client, grnNos),
    poolQuery({
      client,
      query: `SELECT DISTINCT ON (d.zmblnr) d.zmblnr AS grn_no, d.entry_no AS gate_entry_no,
                     h.entry_date AS gate_entry_date, d.invno AS ge_invoice_no, d.inv_date AS ge_invoice_date
                FROM zmm_gate_entry_d d
                LEFT JOIN zmm_gate_entry_h h ON h.entry_no = d.entry_no
               WHERE d.zmblnr = ANY($1) AND d.ebeln = $2`,
      values: [grnNos, purchasing_doc_no],
    }),
    poolQuery({
      client,
      // bktxt = vendor invoice no. entered on the GRN in SAP
      query: `SELECT mblnr AS grn_no, budat AS grn_date, bktxt AS invoice_no FROM mkpf WHERE mblnr = ANY($1)`,
      values: [grnNos],
    }),
  ]);

  const poItems = items.filter((i) => i.purchasing_doc_no === purchasing_doc_no);
  const geByGrn = new Map(gateEntries.map((g) => [g.grn_no, g]));
  const headerByGrn = new Map(headers.map((h) => [h.grn_no, h]));

  return grnNos
    .map((grn_no) => {
      const lines = poItems.filter((i) => i.grn_no === grn_no);
      if (!lines.length) return null;
      const lineTotals = calculateTotalGrnValue(lines);
      const ret = calculateTotalGrnValue(returns.filter((r) => r.ref_grn_no === grn_no));
      const ge = geByGrn.get(grn_no) || {};
      return {
        grn_no,
        grn_date: headerByGrn.get(grn_no)?.grn_date || null,
        invoice_no: headerByGrn.get(grn_no)?.invoice_no || null,
        gate_entry_no: ge.gate_entry_no || null,
        gate_entry_date: ge.gate_entry_date || null,
        ge_invoice_no: ge.ge_invoice_no || null,
        quantity: round2(lineTotals.totalQuantity - ret.totalReturnQuantity),
        value: round2(lineTotals.totalUnitPrice - ret.totalReturnPrice),
        returned_value: round2(ret.totalReturnPrice),
        items: lines.map((l) => ({
          po_lineitem: l.po_lineitem,
          mat_no: l.mat_no,
          mat_desc: l.mat_desc,
          mat_unit: l.mat_unit,
          quantity: l.quantity,
          unit_price: l.unit_price,
        })),
      };
    })
    .filter(Boolean);
}

const sameInvoice = (a, b) => Boolean(a && b) && String(a).trim().toUpperCase() === String(b).trim().toUpperCase();

/**
 * GRNs of the PO with billed flag.
 * @param {object} [opts]
 * @param {boolean} [opts.unusedOnly] drop GRNs already linked to a live BTN
 * @param {string} [opts.invoiceNo] GRNs whose SAP invoice no. (bktxt) matches get matches_invoice and come first
 * @param {string} [opts.excludeBtnNum] treat this BTN's own GRNs as unused
 * @returns {Promise<object[]>}
 */
async function listPoGrns(client, purchasing_doc_no, { unusedOnly = false, invoiceNo, excludeBtnNum } = {}) {
  const grnRows = await poolQuery({
    client,
    query: `SELECT DISTINCT mblnr FROM mseg WHERE ebeln = $1 AND bwart = '101' OR bwart = '105'`,
    values: [purchasing_doc_no],
  });
  const grnNos = grnRows.map((r) => r.mblnr);
  const [summaries, billed] = await Promise.all([summariseGrns(client, purchasing_doc_no, grnNos), getBilledGrnMap(client, purchasing_doc_no, excludeBtnNum)]);
  return summaries
    .map((g) => ({ ...g, billed_btn: billed.get(g.grn_no) || null, matches_invoice: sameInvoice(g.invoice_no, invoiceNo) }))
    .filter((g) => !unusedOnly || !g.billed_btn)
    .sort((a, b) => Number(b.matches_invoice) - Number(a.matches_invoice) || String(a.grn_date || "").localeCompare(String(b.grn_date || "")));
}

/**
 * Validate the GRNs chosen for a bill and compute the GRN total.
 * @returns {Promise<{success:boolean, message?:string, data?:object}>}
 */
async function getSelectedGrns(client, purchasing_doc_no, grnNosInput, excludeBtnNum) {
  const grnNos = [...new Set(parseGrnNos(grnNosInput))];
  if (!grnNos.length) return { success: false, message: "Please select at least one GRN." };

  const [summaries, billed] = await Promise.all([summariseGrns(client, purchasing_doc_no, grnNos), getBilledGrnMap(client, purchasing_doc_no, excludeBtnNum)]);

  const found = new Set(summaries.map((g) => g.grn_no));
  const invalid = grnNos.filter((g) => !found.has(g));
  if (invalid.length) return { success: false, message: `GRN ${invalid.join(", ")} is not a valid GRN of PO ${purchasing_doc_no}.` };

  const alreadyBilled = grnNos.filter((g) => billed.has(g));
  if (alreadyBilled.length) {
    return { success: false, message: `GRN ${alreadyBilled.map((g) => `${g} (BTN ${billed.get(g)})`).join(", ")} is already billed.` };
  }

  const total_price = round2(summaries.reduce((s, g) => s + g.value, 0));
  const total_quantity = round2(summaries.reduce((s, g) => s + g.quantity, 0));
  const gateEntries = [...new Set(summaries.map((g) => g.gate_entry_no).filter(Boolean))];
  const firstWithGe = summaries.find((g) => g.gate_entry_no) || {};

  return {
    success: true,
    data: {
      grns: summaries,
      total_price,
      total_quantity,
      gate_entry_no: gateEntries.join(","),
      gate_entry_date: firstWithGe.gate_entry_date || "",
    },
  };
}

/** Selected GRNs as stored in btn.grn_nos */
const toStoredGrns = (grns) =>
  JSON.stringify(grns.map(({ grn_no, grn_date, gate_entry_no, invoice_no, quantity, value }) => ({ grn_no, grn_date, gate_entry_no, invoice_no, quantity, price: value })));

/** Invoice basic value vs GRN total, within GRN_MATCH_TOLERANCE (INR). */
const GRN_MATCH_TOLERANCE = 1;
const isGrnValueMatched = (invoiceValue, grnTotal) => Math.abs(Number(invoiceValue) - Number(grnTotal)) <= GRN_MATCH_TOLERANCE;

module.exports = { listPoGrns, getSelectedGrns, getBilledGrnMap, parseGrnNos, toStoredGrns, isGrnValueMatched, GRN_MATCH_TOLERANCE };
