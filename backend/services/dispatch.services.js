/**
 * Dispatch clearance (To-Be 6.7): the Design Officer's latest clearance decision on the PO's
 * inspection documents. Vendor dispatch steps (QR request 6.8, dispatch documents 6.9) need it granted.
 */
const { getQuery } = require("../config/pgDbConfig");
const { DISPATCH_CLEARANCE_GRANTED, DISPATCH_CLEARANCE_NOT_GRANTED } = require("../lib/constant");

/** @returns {Promise<object|null>} latest clearance row of the PO, or null when none yet */
async function getLatestDispatchClearance(purchasing_doc_no) {
  const rows = await getQuery({
    query: `SELECT action_type, remarks, created_at, created_by_id
              FROM inspection_call_letter
             WHERE purchasing_doc_no = $1 AND action_type IN ($2, $3)
             ORDER BY created_at DESC, id DESC
             LIMIT 1`,
    values: [purchasing_doc_no, DISPATCH_CLEARANCE_GRANTED, DISPATCH_CLEARANCE_NOT_GRANTED],
  });
  return rows[0] || null;
}

async function isDispatchCleared(purchasing_doc_no) {
  const latest = await getLatestDispatchClearance(purchasing_doc_no);
  return latest?.action_type === DISPATCH_CLEARANCE_GRANTED;
}

const DISPATCH_NOT_CLEARED_MSG = "Dispatch clearance has not been granted by the Design department for this PO yet.";

module.exports = { getLatestDispatchClearance, isDispatchCleared, DISPATCH_NOT_CLEARED_MSG };
