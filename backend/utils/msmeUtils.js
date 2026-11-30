const { poolQuery } = require("../config/pgDbConfig");
const { MSME_VENDOR_TYPE } = require("../lib/constant");

/**
 * Attach `vendor_type` (from lfa1) to list rows and optionally keep only one vendor type.
 * A row is matched by its `vendor_code`, or by the PO vendor (ekko.lifnr) of its `purchasing_doc_no`.
 * Used by list screens that do not join lfa1 themselves (My Task, BG, ILMS, Non-PO ...).
 *
 * @param {object} client pg pool client
 * @param {object[]} rows list rows
 * @param {string} [vendorType] e.g. "msme"; when given, rows of other types are dropped
 * @returns {Promise<object[]>}
 */
async function attachVendorType(client, rows, vendorType) {
  if (!Array.isArray(rows) || !rows.length) return [];

  const poNos = [...new Set(rows.map((r) => r.purchasing_doc_no).filter(Boolean))];
  const vendorCodes = [...new Set(rows.map((r) => r.vendor_code).filter(Boolean))];

  const [poVendors, vendors] = await Promise.all([
    poNos.length
      ? poolQuery({
          client,
          query: `SELECT ekko.ebeln, lfa1.vendor_type
                    FROM ekko LEFT JOIN lfa1 ON lfa1.lifnr = ekko.lifnr
                   WHERE ekko.ebeln = ANY($1)`,
          values: [poNos],
        })
      : [],
    vendorCodes.length
      ? poolQuery({
          client,
          query: `SELECT lifnr, vendor_type FROM lfa1 WHERE lifnr = ANY($1)`,
          values: [vendorCodes],
        })
      : [],
  ]);

  const byPo = new Map(poVendors.map((r) => [r.ebeln, r.vendor_type]));
  const byVendor = new Map(vendors.map((r) => [r.lifnr, r.vendor_type]));

  const tagged = rows.map((r) => ({
    ...r,
    vendor_type: r.vendor_type || byVendor.get(r.vendor_code) || byPo.get(r.purchasing_doc_no) || null,
  }));

  if (!vendorType) return tagged;
  const wanted = String(vendorType).toLowerCase();
  return tagged.filter((r) => String(r.vendor_type || "").toLowerCase() === wanted);
}

/** SQL condition fragment for queries that already join lfa1 under `alias`. */
const msmeSqlCondition = (alias = "lfa1") => `LOWER(${alias}.vendor_type) = '${MSME_VENDOR_TYPE}'`;

module.exports = { attachVendorType, msmeSqlCondition };
