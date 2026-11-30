/**
 * Dealing Officer acting on behalf of the vendor (To-Be: DO can submit bills and BGs for the vendor).
 * A vendor always submits for itself. An HSL user may submit only when it is the PO's Dealing
 * Officer (ekko.ernam); the record is then owned by the PO vendor (ekko.lifnr).
 */
const { poolQuery, getQuery } = require("../config/pgDbConfig");
const { USER_TYPE_VENDOR } = require("../lib/constant");
const { notifyPoUsers } = require("./poMail.services");

/**
 * @returns {Promise<{success:boolean, message?:string, vendorCode?:string, onBehalf?:boolean, actorId?:string}>}
 */
async function resolveSubmitter(client, tokenData, purchasing_doc_no) {
  if (tokenData?.user_type === USER_TYPE_VENDOR) {
    return { success: true, vendorCode: tokenData.vendor_code, onBehalf: false, actorId: tokenData.vendor_code };
  }

  const rows = await poolQuery({
    client,
    query: `SELECT lifnr, ernam FROM ekko WHERE ebeln = $1`,
    values: [purchasing_doc_no],
  });
  const po = rows[0];
  if (!po) return { success: false, message: `PO ${purchasing_doc_no} not found.` };
  if (String(po.ernam) !== String(tokenData?.vendor_code)) {
    return { success: false, message: "Only the Dealing Officer of this PO can submit on behalf of the vendor." };
  }
  return { success: true, vendorCode: po.lifnr, onBehalf: true, actorId: tokenData.vendor_code };
}

/** Mail the vendor (and DO) that the DO submitted a document on the vendor's behalf. */
const notifyOnBehalf = (eventName, purchasing_doc_no, data) => notifyPoUsers(eventName, purchasing_doc_no, data, "vendor_and_do");

/** True when the HSL user is the PO's Dealing Officer (ekko.ernam). */
async function isDealingOfficer(client, purchasing_doc_no, userId) {
  const q = { query: `SELECT 1 FROM ekko WHERE ebeln = $1 AND ernam = $2`, values: [purchasing_doc_no, userId] };
  const rows = client ? await poolQuery({ client, ...q }) : await getQuery(q);
  return rows.length > 0;
}

module.exports = { resolveSubmitter, notifyOnBehalf, isDealingOfficer };
