// To-Be 6.7 - Design Officer response on inspection documents (mirror of backend lib/constant.js)
export const INSP_DESIGN_COMMENT = "DESIGN COMMENT / OBSERVATION";
export const DISPATCH_CLEARANCE_GRANTED = "DISPATCH CLEARANCE GRANTED";
export const DISPATCH_CLEARANCE_NOT_GRANTED = "DISPATCH CLEARANCE NOT GRANTED";
export const INSP_DESIGN_ACTIONS = [INSP_DESIGN_COMMENT, DISPATCH_CLEARANCE_GRANTED, DISPATCH_CLEARANCE_NOT_GRANTED];

// To-Be 6.8 - QR / Bar code release
export const QR_STATUS_REQUESTED = "REQUESTED";
export const QR_STATUS_RELEASED = "QR_RELEASED";
export const QR_STATUS_REJECTED = "REJECTED";

// To-Be 6.10 - JRI intimation
export const JRI_DOC_REQUEST = "DOCUMENT REQUEST";
export const JRI_VENDOR_REPLY = "VENDOR DOCUMENTS";
export const JRI_SCHEDULED = "JRI SCHEDULED";
export const JRI_COMPLETED = "JRI COMPLETED";
export const JRI_RIC_ACTIONS = [JRI_DOC_REQUEST, JRI_SCHEDULED, JRI_COMPLETED];

// Dispatch screens (ICL, Dispatch Clearance, Shipping Details, QR, JRI) accept PDF or ZIP uploads
export const DISPATCH_FILE_ACCEPT = ".pdf,.zip";
export const DISPATCH_FILE_TYPES = ["PDF", "ZIP"];
