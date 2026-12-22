export const ACTION_SDBG = "SDBG SUBMISSION";
export const ACTION_IB = "INDEMNITY BOND SUBMISSION";
export const ACTION_DD = "DEMAND DRAFT SUBMISSION";
export const ACTION_PBG = "PBG SUBMISSION";
export const ACTION_ABG = "ADVANCED BG SUBMISSION";
export const ACTION_MBG = "MATERIAL BG SUBMISSION";
export const ACTION_RM = "REMARKS";
export const ACTION_O = "OTHERS";
export const FORWARD_TO_FINANCE = "FORWARD_TO_FINANCE";
export const HOLD = "HOLD";
export const SUBMITTED = "SUBMITTED";
export const REQUESTED = "REQUESTED";
export const APPROVED = "APPROVED";
export const REJECTED = "REJECTED";
export const ACCEPTED = "ACCEPTED";
export const RE_SUBMITTED = "RE_SUBMITTED";
export const RETURN_TO_DO = "RETURN_TO_DO";
export const ASSIGNED = "ASSIGNED";
// Latest status of a BG reference decides who may act on it (same lists as the backend)
export const DO_ACTIONABLE = [SUBMITTED, RE_SUBMITTED, RETURN_TO_DO];
export const FINANCE_ACTIONABLE = [FORWARD_TO_FINANCE, ASSIGNED, HOLD];
// BG types the vendor can upload (E-BG is chosen through Mode of BG)
export const BG_ACTION_TYPES = [
  "ADVANCE BANK GUARANTEE",
  "ADDITIONAL BANK GUARANTEE",
  "CORPORATE GUARANTEE",
  "INDEMNITY BOND",
  "INSURANCE SURETY BOND",
  "PERFORMANCE BANK GUARANTEE",
  "SECURITY DEPOSIT",
];
export const BG_EXTENSION = "EXTENSION";
export const BG_RELEASE = "RELEASE";
export const BG_TYPES = ["SDBG", "PBG", "ADVANCED BG", "MATERIAL BG", "DEMAND DRAFT"];
// Mode of BG (To-Be 6.2.1); values must match backend BG_MODES
export const BG_MODES = [
  { value: "PHYSICAL", label: "Physical" },
  { value: "E-BG", label: "E-BG" },
  { value: "DD", label: "Demand Draft (DD)" },
];
export const BG_CURRENCIES = ["INR", "USD", "EUR", "GBP", "JPY", "SGD", "AED"];
