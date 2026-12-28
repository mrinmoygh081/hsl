/**
 * Liquidated damages (LD) on material and service bills, worked out per GRN line from SAP dates.
 *
 * Material line:
 *   Contractual delivery date = ekpo.eindt of the PO line (not editable by the Dealing Officer)
 *   Actual delivery date      = GRN document date mseg.cpudt_mkpf (fallback mkpf.cpudt, mkpf.budat, mseg.budat_mkpf)
 * Service line (the GRN is posted only after the WCC and SES, so its date says nothing about the vendor's delay):
 *   Contractual date          = extension date, else scheduled completion date of the SAP WCC; else ekpo.eindt
 *   Actual date               = work completion date of the WCC (see getCompletionFinder)
 * Both:
 *   Delay                     = actual - contractual (days); no LD while delay <= LD_MATERIAL_GRACE_DAYS
 *   LD weeks                  = once past the grace period it is ignored: every started week from the contractual date (8 days = 2 weeks)
 *   LD %                      = LD weeks x LD_RATE_PER_WEEK, capped at Max LD %
 *   LD amount                 = line value (accepted quantity x PO net price) x LD % ; bill LD = sum of the lines
 * Lines without a contractual date carry no LD (flagged with no_contractual_date), nor do service lines without a
 * WCC (flagged with no_completion_date).
 */
const { poolQuery } = require("../config/pgDbConfig");
const { LD_RATE_PER_WEEK, LD_MATERIAL_GRACE_DAYS } = require("../lib/constant");
const { isServiceLine, getCompletionFinder } = require("./serviceWcc.services");

const DAY_MS = 86400000;
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/** date / 'YYYY-MM-DD...' -> 'YYYY-MM-DD' (local calendar date) or null */
const toYmd = (v) => {
  if (!v) return null;
  if (v instanceof Date) {
    if (isNaN(v.getTime())) return null;
    return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, "0")}-${String(v.getDate()).padStart(2, "0")}`;
  }
  const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
};
const ymdToUtc = (ymd) => {
  const [y, m, d] = ymd.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};

/**
 * @param {object} client pg client
 * @param {string} purchasing_doc_no
 * @param {string[]} grnNos GRNs of the bill
 * @param {number|string|null} maxLd Max LD % (null / "" = no cap)
 */
async function calculateMaterialLd(client, purchasing_doc_no, grnNos, maxLd) {
  const grace = LD_MATERIAL_GRACE_DAYS;
  const rate = LD_RATE_PER_WEEK;
  const capPct = maxLd === null || maxLd === undefined || maxLd === "" || maxLd === "select" ? null : Number(maxLd);
  const empty = { lines: [], total: 0, contractual_ld: null, ld_ge_date: null, max_ld: capPct, rate_per_week: rate, grace_days: grace };
  if (!purchasing_doc_no || !grnNos?.length) return empty;

  const [received, returned] = await Promise.all([
    poolQuery({
      client,
      query: `SELECT m.mblnr AS grn_no, m.ebelp AS po_lineitem, m.matnr AS mat_no, ekpo.txz01 AS mat_desc, ekpo.matnr AS po_matnr,
                     ekpo.eindt AS contractual_date, NULLIF(ekpo.netpr, '')::numeric AS unit_price,
                     COALESCE(NULLIF(m.menge, 0), m.erfmg, 0) AS quantity,
                     COALESCE(m.cpudt_mkpf, mk.cpudt, mk.budat, m.budat_mkpf) AS grn_date
                FROM mseg m
                JOIN ekpo ON ekpo.ebeln = m.ebeln AND ekpo.ebelp = m.ebelp
                LEFT JOIN mkpf mk ON mk.mblnr = m.mblnr AND mk.mjahr = m.mjahr
               WHERE m.bwart = '101' AND m.ebeln = $1 AND m.mblnr = ANY($2)
                 AND NOT EXISTS (SELECT 1 FROM mseg c WHERE c.bwart = '102' AND c.lfbnr = m.mblnr)`,
      values: [purchasing_doc_no, grnNos],
    }),
    // 122 returns (not reversed by 123) reduce the accepted quantity of the GRN line
    poolQuery({
      client,
      query: `SELECT m.lfbnr AS grn_no, m.ebelp AS po_lineitem, SUM(COALESCE(NULLIF(m.menge, 0), m.erfmg, 0)) AS quantity
                FROM mseg m
               WHERE m.bwart = '122' AND m.ebeln = $1 AND m.lfbnr = ANY($2)
                 AND NOT EXISTS (SELECT 1 FROM mseg c WHERE c.bwart = '123' AND c.lfbnr = m.mblnr)
               GROUP BY m.lfbnr, m.ebelp`,
      values: [purchasing_doc_no, grnNos],
    }),
  ]);

  const key = (r) => `${r.grn_no}|${r.po_lineitem}`;
  const returnedQty = new Map(returned.map((r) => [key(r), Number(r.quantity) || 0]));
  const byLine = new Map();
  received.forEach((r) => {
    const k = key(r);
    const line = byLine.get(k) || { ...r, quantity: 0 };
    line.quantity += Number(r.quantity) || 0;
    byLine.set(k, line);
  });

  const findCompletion = [...byLine.values()].some((r) => isServiceLine(r.po_matnr)) ? await getCompletionFinder(client, purchasing_doc_no) : null;

  const lines = [...byLine.values()]
    .map((r) => {
      const quantity = Math.max(0, r.quantity - (returnedQty.get(key(r)) || 0));
      const value = round2(quantity * (Number(r.unit_price) || 0));
      const grnDate = toYmd(r.grn_date);
      const isService = isServiceLine(r.po_matnr);
      const completion = isService ? findCompletion(r.po_lineitem, grnDate) : null;
      const contractual = completion?.due_date || toYmd(r.contractual_date);
      const actual = isService ? completion?.completion_date || null : grnDate;
      const delay = contractual && actual ? Math.round((ymdToUtc(actual) - ymdToUtc(contractual)) / DAY_MS) : 0;
      const ldWeeks = delay > grace ? Math.ceil(delay / 7) : 0;
      let ldPct = ldWeeks * rate;
      if (capPct !== null && Number.isFinite(capPct)) ldPct = Math.min(ldPct, capPct);
      return {
        grn_no: r.grn_no,
        po_lineitem: r.po_lineitem,
        mat_no: r.mat_no,
        mat_desc: r.mat_desc,
        contractual_date: contractual,
        grn_date: grnDate,
        ...(isService ? { is_service: true, completion_date: actual, wcc_no: completion?.wcc_no || null, no_completion_date: !actual } : {}),
        delay_days: Math.max(0, delay),
        ld_weeks: ldWeeks,
        quantity: round2(quantity),
        value,
        ld_percent: round2(ldPct),
        ld_amount: round2((value * ldPct) / 100),
        no_contractual_date: !contractual,
      };
    })
    .sort((a, b) => String(a.grn_no).localeCompare(String(b.grn_no)) || Number(a.po_lineitem) - Number(b.po_lineitem));

  const contractualDates = lines.map((l) => l.contractual_date).filter(Boolean).sort();
  const actualDates = lines.map((l) => (l.is_service ? l.completion_date : l.grn_date)).filter(Boolean).sort();
  return {
    ...empty,
    lines,
    total: round2(lines.reduce((s, l) => s + l.ld_amount, 0)),
    contractual_ld: contractualDates[0] || null, // earliest contractual date (summary only)
    ld_ge_date: actualDates[actualDates.length - 1] || null, // latest GRN document / work completion date (summary only)
  };
}

module.exports = { calculateMaterialLd };
