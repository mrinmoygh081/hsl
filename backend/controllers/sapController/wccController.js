const { WCC_TABLE } = require("../../lib/tableName");
const { responseSend } = require("../../lib/resSend");
const { generateQueryForMultipleData } = require("../../lib/utils");
const { poolClient, poolQuery } = require("../../config/pgDbConfig");
const Message = require("../../utils/messages");

/* -------------------------------------------------------------
   WCC (ZMM_WCC) DATA FROM SAP
   POST /api/v1/sap/wcc
   Body: one WCC line object, or an array of them. Field names as in
   the SAP payload sheet (case and underscores do not matter). The two REMARKS fields
   are sent as HEADER_REMARKS and ITEM_REMARKS.
   A line is inserted, or updated when WCCID + EBLEN + ITEMID exists.
-------------------------------------------------------------- */

const WCC_KEYS = ["wccid", "eblen", "itemid"];

// Every column SAP may send, in table order. Only these are written,
// so the payload never decides a column name in the query.
const WCC_COLUMNS = [
  ...WCC_KEYS,
  "extension", "ext_date", "delay_reason", "annexure1", "annexure2",
  "ld", "ld_reason", "add_del_sow", "sow_reason", "growth_work", "growth_reason",
  "service", "service_details", "fine", "fine_remarks", "pbg_amount", "gurantee_date",
  "header_remarks",
  "activity_code", "text", "uom", "actual_quantity", "allocated_quantity", "percent_comp",
  "schd_comp_date", "act_start_date", "act_comp_date", "item_remarks",
  ...Array.from({ length: 10 }, (_, i) => [`approver${i + 1}`, `name${i + 1}`]).flat(),
  "created_by", "created_on",
];

// SAP field name -> column, ignoring case and underscores: CREATED_BY, CreatedBy and createdby all match
const fieldKey = (name) => String(name).trim().toLowerCase().replace(/_/g, "");
const WCC_FIELD_MAP = new Map(WCC_COLUMNS.map((c) => [fieldKey(c), c]));

// 56 parameters a row (53 columns + sync + 2 audit): 500 rows stays well under Postgres' 65535
const CHUNK_SIZE = 500;

const toText = (v) => (v === undefined || v === null ? null : String(v));

/**
 * Turns one SAP line into a row with every WCC column, in WCC_COLUMNS order.
 * Collects the field names that are not WCC columns.
 */
function wccRow(item, ignored) {
  const row = Object.fromEntries(WCC_COLUMNS.map((c) => [c, null]));
  for (const [key, value] of Object.entries(item)) {
    const col = WCC_FIELD_MAP.get(fieldKey(key));
    if (col) {
      row[col] = toText(value);
    } else {
      ignored.add(key);
    }
  }
  for (const k of WCC_KEYS) {
    row[k] = row[k] === null ? null : row[k].trim();
  }
  return row;
}

const wccInsertUpdate = async (req, res) => {
  let client;
  try {
    const body = req.body;
    const items = Array.isArray(body) ? body : body && typeof body === "object" ? [body] : [];

    if (!items.length || items.some((it) => !it || typeof it !== "object" || Array.isArray(it))) {
      return responseSend(res, "F", 400, Message.INVALID_PAYLOAD, "Send one WCC object or an array of WCC objects.", null);
    }

    const ignored = new Set();
    const rows = items.map((it) => wccRow(it, ignored));

    const missing = rows
      .map((r, i) => ({ index: i, missing: WCC_KEYS.filter((k) => !r[k]).map((k) => k.toUpperCase()) }))
      .filter((r) => r.missing.length);
    if (missing.length) {
      return responseSend(res, "F", 400, Message.INVALID_PAYLOAD, { message: "WCCID, EBLEN and ITEMID are required.", rows: missing }, null);
    }

    // The same line twice in one request: the last one wins (one ON CONFLICT cannot touch a row twice)
    const byKey = new Map();
    for (const r of rows) byKey.set(WCC_KEYS.map((k) => r[k]).join("|"), r);
    const uniqueRows = [...byKey.values()];

    client = await poolClient();
    await client.query("BEGIN");
    for (let i = 0; i < uniqueRows.length; i += CHUNK_SIZE) {
      const { q, val } = await generateQueryForMultipleData(uniqueRows.slice(i, i + CHUNK_SIZE), WCC_TABLE, WCC_KEYS);
      await poolQuery({ client, query: q, values: val });
    }
    await client.query("COMMIT");

    return responseSend(res, "S", 200, Message.DATA_SEND_SUCCESSFULL, {
      saved: uniqueRows.length,
      lines: uniqueRows.map((r) => ({ WCCID: r.wccid, EBLEN: r.eblen, ITEMID: r.itemid })),
      ignoredFields: [...ignored],
    }, null);
  } catch (err) {
    if (client) await client.query("ROLLBACK").catch(() => {});
    console.error("[ERROR] wccInsertUpdate:", err);
    return responseSend(res, "F", 500, Message.SERVER_ERROR, err.message, null);
  } finally {
    client?.release();
  }
};

module.exports = { wccInsertUpdate };
