/* eslint-disable no-unused-vars */

const { successAndErrorObjectBulider } = require("../lib/resSend");
const { getEpochTime } = require("../lib/utils");
const { VALIDATION_SUCCESSFULL } = require("../utils/messages");
const { validatePayload } = require("../utils/validationCheck");
const { BG_MODES } = require("../lib/constant");

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const IST_OFFSET_SEC = 19800;

/** Start of today (IST) in epoch seconds */
const todayEpochSec = () => Math.floor((Math.floor(Date.now() / 1000) + IST_OFFSET_SEC) / 86400) * 86400 - IST_OFFSET_SEC;

/** "yyyy-mm-dd" (a DATE value) to epoch seconds at IST midnight */
const dateToEpochSec = (date) => {
  if (!date) return null;
  // pg returns a DATE as local midnight, so read a Date by its local calendar day
  const pad = (n) => String(n).padStart(2, "0");
  const text = date instanceof Date ? `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` : String(date).slice(0, 10);
  return Math.floor(Date.parse(`${text}T00:00:00+05:30`) / 1000);
};

/**
 * BG validity and claim dates (epoch seconds): no past dates, claim date not before the validity date.
 * @returns {string} error message, "" when valid
 */
const bgDatesError = (validity, claim) => {
  const today = todayEpochSec();
  if (!(Number(validity) >= today)) return "BG Validity Date cannot be a past date.";
  if (!(Number(claim) >= today)) return "Claim Date cannot be a past date.";
  if (Number(claim) < Number(validity)) return "Claim Date cannot be earlier than the BG Validity Date.";
  return "";
};

const BANK_ADDRESS_FIELDS = {
  bank_addr1: "BG Issuing Bank Address",
  bank_addr2: "Confirming Branch Address",
  bank_addr3: "Invocation / Claim Branch Address",
};
const BANK_EMAIL_FIELDS = {
  bank_email: "BG Issuing Bank Email Id",
  confirm_bank_email: "BG Confirming Bank Email Id",
  claim_bank_email: "Invocation / Claim Email Id",
};

/**
 * The three bank addresses and the three bank email ids are mandatory.
 * @returns {string} error message, "" when valid
 */
const bgBankDetailsError = (bg) => {
  for (const [field, label] of Object.entries(BANK_ADDRESS_FIELDS)) {
    if (!String(bg?.[field] || "").trim()) return `${label} is required.`;
  }
  for (const [field, label] of Object.entries(BANK_EMAIL_FIELDS)) {
    if (!EMAIL_REGEX.test(String(bg?.[field] || "").trim())) return `Please provide a valid ${label}.`;
  }
  return "";
};

/** Bank mail recipients: the issuing bank and, when different, the confirming bank */
const bankMailUsers = (entry) => {
  const users = [];
  if (entry?.bank_email) {
    users.push({ u_id: entry.bg_no, u_name: entry.bank_name, u_email: entry.bank_email, u_type: "bank" });
  }
  const confirming = String(entry?.confirm_bank_email || "").trim();
  if (confirming && confirming.toLowerCase() !== String(entry?.bank_email || "").trim().toLowerCase()) {
    users.push({ u_id: entry.bg_no, u_name: entry.bank_name, u_email: confirming, u_type: "confirming_bank" });
  }
  return users;
};

/**
 * Modify SDBG Payload object to insert data
 * @param {Object} payload
 * @param {string} status
 * @returns Object
 */

const sdbgEntryPayload = (payload, status) => {
  const rules = {
    reference_no: { required: true, type: "string", min: 20, max: 30 },
    check_list_reference: { required: true, type: "string", min: 20, max: 30 },
    purchasing_doc_no: { required: false, type: "string", max: 20 },
    status: { required: true, type: "string", max: 50 },
    bg_no: { required: true, type: "string", max: 100 },
    vendor_address1: { required: false, type: "string" },
    vendor_address2: { required: false, type: "string" },
    branch_name: { required: false, type: "string" },
    ifsc_code: { required: false, type: "string" },
    bank_addr1: { required: true, type: "string" },
    bank_addr2: { required: true, type: "string" },
    bank_addr3: { required: true, type: "string" },
    bank_city: { required: false, type: "string" },
    bank_name: { required: true, type: "string" },
    bank_email: { required: true, type: "string", max: 255 },
    confirm_bank_email: { required: true, type: "string", max: 255 },
    claim_bank_email: { required: true, type: "string", max: 255 },
    bank_pin_code: { required: false, type: "string", max: 7 },
    bg_ammount: { required: true, type: "number", min: 1, max: 5000000000 },
    bg_date: { required: true, type: "number", min: 10000 },
    check_list_date: { required: true, type: "number", min: 10000 },
    bg_recived_date: { required: true, type: "number", min: 10000 },
    bg_mode: { required: true, type: "string", max: 20 },
    currency: { required: true, type: "string", max: 5 },
    yard_no: { required: false, type: "string", max: 10 },
    claim_priod: { required: true, type: "number", min: 10000 },
    validity_date: { required: true, type: "number" },
    created_at: { required: true, type: "number" },
    created_by: { required: true, type: "string" },
  };

  const validation = validatePayload(payload, rules);

  if (!validation.isValid) {
    return successAndErrorObjectBulider(
      false,
      200,
      validation.message,
      {},
      validation.errors
    );
  }

  const detailsError = bgBankDetailsError(payload) || bgDatesError(payload.validity_date, payload.claim_priod);
  if (detailsError) {
    return successAndErrorObjectBulider(false, 200, detailsError, {}, []);
  }

  if (!BG_MODES.includes(payload.bg_mode)) {
    return successAndErrorObjectBulider(
      false,
      200,
      `Mode of BG must be one of: ${BG_MODES.join(", ")}.`,
      {},
      []
    );
  }

  const payloadObj = {
    reference_no: payload.reference_no,
    check_list_reference: payload.check_list_reference,
    bg_no: payload.bg_no,
    status: payload.status,
    purchasing_doc_no: payload.purchasing_doc_no,
    vendor_address1: payload.vendor_address1,
    vendor_address2: payload.vendor_address2,
    vendor_address3: payload.vendor_address3,
    bank_addr1: payload.bank_addr1,
    bank_addr2: payload.bank_addr2,
    bank_addr3: payload.bank_addr3,
    bank_city: payload.bank_city,
    bank_name: payload.bank_name,
    bank_email: payload.bank_email,
    confirm_bank_email: payload.confirm_bank_email,
    claim_bank_email: payload.claim_bank_email,
    ifsc_code: payload.ifsc_code,
    branch_name: payload.branch_name,
    bank_pin_code: payload.bank_pin_code,
    bg_ammount: payload.bg_ammount,
    currency: payload.currency,
    bg_mode: payload.bg_mode,
    bg_date: payload.bg_date,
    bg_recived_date: payload.bg_recived_date,
    yard_no: payload.yard_no,
    claim_priod: payload.claim_priod,
    validity_date: payload.validity_date,
    check_list_date: payload.check_list_date,
    created_at: payload.created_at,
    created_by: payload.created_by,
  };

  return successAndErrorObjectBulider(
    true,
    200,
    VALIDATION_SUCCESSFULL,
    payloadObj,
    []
  );
};


const sdbgPayloadVendor = (payload, status) => {
  const rules = {
    reference_no: { required: true, type: "string", min: 5, max: 30 },
    purchasing_doc_no: { required: true, type: "string", min: 5, max: 20 },
    file_name: { required: true, type: "string" },
    file_path: { required: true, type: "string" },
    remarks: { required: false, type: "string" },
    status: { required: true, type: "string", max: 50 },
    action_type: { required: true, type: "string", min: 2, max: 200 },
    updated_by: { required: true, type: "string", max: 20 },
    vendor_code: { required: true, type: "string", max: 20 },
    assigned_from: { required: false, type: "string", max: 20 },
    assigned_to: { required: false, type: "string", max: 20 },
    action_by: { required: true, type: "string", max: 20 },
    action_on: { required: true, type: "string", max: 20 },
    created_by_id: { required: true, type: "string", max: 20 },
    created_at: { required: true, type: "number" },
  };
  const validation = validatePayload(payload, rules);

  if (!validation.isValid) {
    return successAndErrorObjectBulider(false, 200, validation.message, {}, validation.errors);
  }
  const payloadObj = {
    reference_no: payload.reference_no,
    purchasing_doc_no: payload.purchasing_doc_no,
    file_name: payload.file_name,
    file_path: payload.file_path,
    remarks: payload.remarks,
    status: payload.status,
    action_type: payload.action_type,
    updated_by: payload.updated_by,
    vendor_code: payload.vendor_code,
    assigned_from: payload.assigned_from,
    assigned_to: payload.assigned_to,
    created_at: payload.created_at || getEpochTime(),
    created_by_id: payload.created_by_id,
    bg_no: payload.bg_no,
    action_by: payload.action_by,
    action_on: payload.action_on,
  };

  return successAndErrorObjectBulider(true, 200, VALIDATION_SUCCESSFULL, payloadObj, []);
};

module.exports = {
  sdbgPayloadVendor,
  sdbgEntryPayload,
  bgDatesError,
  bgBankDetailsError,
  bankMailUsers,
  todayEpochSec,
  dateToEpochSec,
};
