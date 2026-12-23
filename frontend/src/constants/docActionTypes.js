// Vendor "Action Type" lists of the PO document screens (mirror of backend lib/docActionTypes.js)

export const DRAWING_REVISED = "Revised drawings incorporating Observations";
export const DRAWING_3D_MODEL = "3D Model of Equipment / Machinery";
export const DRAWING_ACTIONS = ["Drawings", "IRS Approved Drawings", "Binding Data", DRAWING_3D_MODEL, DRAWING_REVISED];

export const QAP_ACTIONS = ["QAP", "IRS Approved QAP", "Other Relevant documents"];
// QAP action types that must carry the QAP file
export const QAP_FILE_ACTIONS = ["QAP", "IRS Approved QAP"];

export const ILMS_ACTIONS = ["B&D Spares in ILMS Format", "Signed & Stamped B&D Offer", "OBS List", "CPIL", "Other Relevant documents"];

export const ICL_ACTIONS = ["INSPECTION CALL LETTER", "FINAL INSPECTION / FATS CALL LETTER", "INSPECTION VISIT REPORT", "OTHER RELEVANT DOCUMENTS"];

export const INSPECTION_STATUS_ACTIONS = ["CLASS INSPECTION VISIT REPORTS", "FAT VISIT REPORTS", "OTHER RELEVANT DOCUMENTS"];

export const DISPATCH_CLEARANCE_ACTIONS = [
  "TEST CERTIFICATES",
  "FAT REPORTS",
  "FINAL CLASS INSPECTION CERTIFICATES",
  "REQUEST FOR DISPATCH CLEARANCE",
  "OTHER RELEVANT DOCUMENTS",
];

export const SHIPPING_DOC_TYPES = [
  "Invoice",
  "Packing list",
  "Delivery challan",
  "Air Way Bill / Bill of Lading / Lorry Receipt / Consignee Note",
  "Inspection note",
  "Manufacturers test certificates",
  "Guarantee certificate",
  "Certificate of compliance",
  "Preservation certificate",
  "E-way Bill",
  "Undertaking",
  "Sea Worthy Packing Certificate",
  "Loading & Lashing Certificate",
  "Other Relevant documents",
  "Remarks",
];

// File types per screen (the backend checks the same extensions and the file content)
export const DRAWING_FILE_ACCEPT = ".pdf,.dwg,.dxf";
export const DRAWING_FILE_TYPES = ["PDF", "DWG", "DXF"];
export const MODEL_3D_FILE_ACCEPT = ".stp,.step,.igs,.iges";
export const MODEL_3D_FILE_TYPES = ["STP", "STEP", "IGS", "IGES"];
