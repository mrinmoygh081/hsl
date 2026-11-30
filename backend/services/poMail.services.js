const { getQuery } = require("../config/pgDbConfig");
const { getUserDetailsQuery } = require("../utils/mailFunc");
const { sendMail } = require("./mail.services");

/**
 * Send a PO event mail to the PO's vendor and/or Dealing Officer.
 * Fire-and-forget: errors are logged, never thrown.
 *
 * @param {string} eventName event configured in email_send_info / email_body
 * @param {string} purchasing_doc_no PO number
 * @param {object} data template data ({{key}} placeholders)
 * @param {"vendor_and_do"|"do"|"vendor_by_po"} [recipients]
 */
async function notifyPoUsers(eventName, purchasing_doc_no, data, recipients = "vendor_and_do") {
  try {
    const users = await getQuery({ query: getUserDetailsQuery(recipients, "$1"), values: [purchasing_doc_no] });
    const vendor = users.find((u) => u.u_type === "vendor");
    await sendMail(eventName, { ...data, purchasing_doc_no, vendor_name: vendor?.u_name || data?.vendor_name }, { users }, eventName);
  } catch (error) {
    console.error("notifyPoUsers", eventName, error.toString());
  }
}

module.exports = { notifyPoUsers };
