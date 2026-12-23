// Vendor "Action Type" lists of the PO document screens (mirror of frontend src/constants/docActionTypes.js)

exports.DRAWING_REVISED = "Revised drawings incorporating Observations";
exports.DRAWING_3D_MODEL = "3D Model of Equipment / Machinery";
exports.DRAWING_ACTIONS = ["Drawings", "IRS Approved Drawings", "Binding Data", exports.DRAWING_3D_MODEL, exports.DRAWING_REVISED];

exports.QAP_ACTIONS = ["QAP", "IRS Approved QAP", "Other Relevant documents"];
// QAP action types that must carry the QAP file
exports.QAP_FILE_ACTIONS = ["QAP", "IRS Approved QAP"];

exports.ILMS_ACTIONS = ["B&D Spares in ILMS Format", "Signed & Stamped B&D Offer", "OBS List", "CPIL", "Other Relevant documents"];

exports.ICL_ACTIONS = ["INSPECTION CALL LETTER", "FINAL INSPECTION / FATS CALL LETTER", "INSPECTION VISIT REPORT", "OTHER RELEVANT DOCUMENTS"];

exports.INSPECTION_STATUS_ACTIONS = ["CLASS INSPECTION VISIT REPORTS", "FAT VISIT REPORTS", "OTHER RELEVANT DOCUMENTS"];

exports.DISPATCH_CLEARANCE_ACTIONS = [
  "TEST CERTIFICATES",
  "FAT REPORTS",
  "FINAL CLASS INSPECTION CERTIFICATES",
  "REQUEST FOR DISPATCH CLEARANCE",
  "OTHER RELEVANT DOCUMENTS",
];

exports.SHIPPING_DOC_TYPES = [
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
