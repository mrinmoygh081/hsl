exports.INSERT = "INSERT";
exports.UPDATE = "UPDATE";
exports.DELETE = "DELETE";
exports.ARCHIVE = "ARCHIVE";
exports.NEW = "NEW";
exports.SENT = "SENT";
exports.TRUE = true;
exports.FALSE = false;
exports.YES = "YES";
exports.USER_TYPE_VENDOR = 1;
exports.USER_TYPE_HSL = 2;
exports.USER_TYPE_HSL_DRAWING = 2;
exports.USER_TYPE_HSL_STORE = 5;
exports.USER_TYPE_HSL_RIC = 16;
exports.USER_TYPE_HSL_QAP = 3;
exports.USER_TYPE_HSL_FINANCE = 15;
exports.USER_TYPE_HSL_PURCHASE = 17;
exports.USER_TYPE_HSL_HR = 18;
exports.USER_TYPE_HSL_CONTRACT_CELL = 20;
exports.USER_TYPE_ADMIN = 5;
exports.USER_TYPE_SUPER_ADMIN = 6;
exports.USER_TYPE_PPNC_DEPARTMENT = 14;
exports.USER_TYPE_IT = 1;
exports.ASSIGNER = 1;
exports.STAFF = 2;
exports.PROJECT = "project";
exports.WBS_ELEMENT = "wbs_element";
exports.C_SDBG_DATE = "CONTRACTUAL SDBG/IB SUBMISSION DATE";
exports.C_DRAWING_DATE = "CONTRACTUAL DRAWING SUBMISSION DATE";
exports.C_QAP_DATE = "CONTRACTUAL QAP SUBMISSION DATE";
exports.C_ILMS_DATE = "CONTRACTUAL ILMS SUBMISSION DATE";
exports.A_SDBG_DATE = "ACTUAL SDBG SUBMISSION DATE";
exports.A_DRAWING_DATE = "ACTUAL DRAWING SUBMISSION DATE";
exports.A_QAP_DATE = "ACTUAL QAP SUBMISSION DATE";
exports.A_ILMS_DATE = "ACTUAL ILMS SUBMISSION DATE";
exports.ACTION_SDBG = "SDBG SUBMISSION";
exports.ACTION_PBG = "PBG SUBMISSION";
exports.ACTION_IB = "INDEMNITY BOND SUBMISSION";
exports.ACTION_DD = "DEMAND DRAFT SUBMISSION";
exports.ACTION_ADVANCE_BG_SUBMISSION = "ADVANCED BG SUBMISSION";
exports.SERVICE_TYPE = "service";
exports.MATERIAL_TYPE = "material";
exports.CSV_DATA_PATH = "sync/csvData";
exports.ZIP_DATA_PATH = "sync/zipData";
exports.UNZIP_DATA_PATH = "sync/unzipData";
exports.OTHER_SERVER_DATA_PATH = "sync/otherServerData/Data";
exports.UNSYNCED_FILES = "sync/unsyncedFiles";
exports.OTHER_SERVER_FILE_PATH = "sync/otherServerData/Files";
exports.MAIL_SEND_MAX_RETRY_COUNT = 3;
exports.MAIL_SEND_DEFAULT_RETRY_COUNT = 0;
exports.LAN_SERVER_PO_PATH = "/var/www/html/obps/backend_obps/uploads/po";
exports.LAN_SERVER_PAYMENT_ADVICE_PATH = "/var/www/html/obps/backend_obps/uploads/paymentadvice";
exports.MID_SDBG = "01";
exports.MID_DRAWING = "02";
exports.MID_QAP = "03";
exports.MID_ILMS = "04";
exports.BTN_STATUS_HOLD_CODE = "X";
exports.BTN_STATUS_PROCESS_ID = "037";

exports.HR_ACTION_TYPE_BONUS_COMPLIANCE = "Bonus Compliance";
exports.HR_ACTION_TYPE_WAGR_COMPLIANCE = "Wage Compliance";
exports.HR_ACTION_TYPE_ESI_COMPLIANCE = "ESI Compliance";
exports.HR_ACTION_TYPE_PF_COMPLIANCE = "PF Compliance";
exports.HR_ACTION_TYPE_LEAVE_SALARY_COMPLIANCE = "Leave Salary Compliance";
exports.FOLDER_NAME_PO = "po";
exports.FOLDER_NAME_PYMT_ADVICE = "paymentadvice";
exports.BILL_INCORRECT_DEDUCTIONS = "bill-incorrect-deductions";
exports.LD_PENALTY_REFUND = "ld-penalty-refund";
exports.BTN_HYBRID_BILL_MATERIAL = "hybrid-bill-material";
exports.BTN_CLAIM_AGAINST_PBG = "claim-against-pbg";
exports.BTN_LD_PENALTY_REFUND = "ld-penalty-refund";
exports.BTN_OTHER_RETENTIONS = "other-retentions";
exports.BTN_BILL_INCORRECT_DEDUCTIONS = "bill-incorrect-deductions";
exports.BTN_CLAIM_AGAINST_JCC = "claim-against-jcc";
exports.BTN_ADVANCE_BILL = "advance-bill";
exports.LAN_SERVER = "LAN";
exports.AWS_SERVER = "AWS";
exports.NIC_SERVER = "NIC";
exports.OBPS_VENDOR_PORTAL = "OBPS_VENDOR_PORTAL";
exports.OBPS_HSL_PORTAL = "OBPS_HSL_PORTAL";
exports.LOCAL_SERVER = "LOCAL";
exports.YES_SORT_FORM = "Y";
exports.NO_SORT_FORM = "N";
exports.TRUE_SORT_TEXT = "T";
exports.FALSE_SORT_TEXT = "F";
exports.NOT_REQD_SORT_TEXT = "X";
exports.NA_TYPE = "NA";
exports.TYPE_PO = "po";
exports.TYPE_RC = "rc";
exports.TYPE_WDC = "WDC";
exports.TYPE_JCC = "JCC";
exports.PO_DOCUMENT_TYPE_1 = "ZGMS";
exports.PO_DOCUMENT_TYPE_2 = "ZGSM";
exports.BLANK_ASSIGN_USER_CODE = "--";
exports.PO_LINE_ITEM_DELETE_FLAG = "L";
exports.USER_TYPE_VENDOR_TEXT = "vendor";
exports.USER_TYPE_HSL_TEXT = "HSL";
exports.BTN_SERVICE_CONTRACT_BILL = "service-contract-bills";
exports.SESSION_STAGE_AWAITING_OTP = "AWAITING_OTP";
exports.DATA_SYNC_CRON = "DATA_SYNC_CRON";
exports.DEFAULT_PAGE_NO = 1;
exports.DEFAULT_PAGE_SIZE = 10;
exports.BTN_BG_RETENTION_RELEASE = "bg-retention-release";
exports.BG_MODES = ["PHYSICAL", "E-BG", "HYBRID", "DD"];
// Staged BG expiry alerts (To-Be 6.2.4), counted in working days (weekends + holiday_calendar excluded)
exports.BG_EXPIRY_ALERT_WORKING_DAYS = [45, 30, 15];
// Finance nodal point placeholder on BGs forwarded by the DO, until a Finance Officer is assigned
exports.FINANCE_NODAL = "FINANCE_NODAL";

// MSME vendors (To-Be: MSME filter / priority). SAP ZZVEND_CAT MICRO, SMALL and MEDIUM are all MSME.
exports.MSME_VENDOR_TYPE = "msme";
exports.MSME_VENDOR_CATEGORIES = ["MICRO", "SMALL", "MEDIUM"];
exports.isMsmeCategory = (cat) => exports.MSME_VENDOR_CATEGORIES.includes(String(cat || "").trim().toUpperCase());

// Material bill invoice entry (To-Be 6.14): typed by hand, or read from the invoice file
exports.INVOICE_ENTRY_MANUAL = "MANUAL";
exports.INVOICE_ENTRY_EXTRACT = "EXTRACT";

// To-Be 6.7 Inspection call: Design Officer response on vendor's inspection documents
exports.INSP_DESIGN_COMMENT = "DESIGN COMMENT / OBSERVATION";
exports.DISPATCH_CLEARANCE_GRANTED = "DISPATCH CLEARANCE GRANTED";
exports.DISPATCH_CLEARANCE_NOT_GRANTED = "DISPATCH CLEARANCE NOT GRANTED";
exports.INSP_DESIGN_ACTIONS = [exports.INSP_DESIGN_COMMENT, exports.DISPATCH_CLEARANCE_GRANTED, exports.DISPATCH_CLEARANCE_NOT_GRANTED];

// To-Be 6.8 QR / Bar code release (vendor requests with dispatch items, DO uploads the QR document)
exports.QR_STATUS_REQUESTED = "REQUESTED";
exports.QR_STATUS_RELEASED = "QR_RELEASED";
exports.QR_STATUS_REJECTED = "REJECTED";

// To-Be 6.10 JRI intimation (Inspection dept = RIC)
exports.JRI_DOC_REQUEST = "DOCUMENT REQUEST";
exports.JRI_VENDOR_REPLY = "VENDOR DOCUMENTS";
exports.JRI_SCHEDULED = "JRI SCHEDULED";
exports.JRI_COMPLETED = "JRI COMPLETED";
exports.JRI_RIC_ACTIONS = [exports.JRI_DOC_REQUEST, exports.JRI_SCHEDULED, exports.JRI_COMPLETED];

// To-Be 6.15 statutory deductions on material bills (rates from the To-Be document)
exports.BTN_DEDUCTION_TYPES = {
  BG_INTEREST: "BG_INTEREST", // 8.75% p.a. on BG amount for the BG submission delay (checkbox)
  TDS: "TDS", // one row per tax chosen by Finance from tds_tax_code (GST TDS and income tax TDS)
  GST_TDS: "GST_TDS", // bills approved before the TDS list only
  IT_TDS: "IT_TDS", // bills approved before the TDS list only
  BUILDER_CESS: "BUILDER_CESS", // 1% of invoice value excl. taxes (checkbox)
  PF_ESI: "PF_ESI", // 30% of invoice value excl. taxes (checkbox)
  GST_NOT_PAID: "GST_NOT_PAID", // GST amount withheld when vendor has not paid GST (checkbox)
  TCS: "TCS", // % or amount entered by DO
  ADVANCE_ADJUSTMENT: "ADVANCE_ADJUSTMENT", // amount by DO/FO
  OTHER_RECOVERY: "OTHER_RECOVERY", // water, electricity, rent ... with remarks
  SECURITY_DEPOSIT_CONTRACTORS: "SECURITY_DEPOSIT_CONTRACTORS",
};
exports.BTN_DEDUCTION_RATES = { BG_INTEREST: 8.75, BUILDER_CESS: 1, PF_ESI: 30 };
exports.BG_SUBMISSION_DAYS = 15; // BG is due this many days after the PO date
exports.LD_RATE_PER_WEEK = 0.5;
exports.LD_MATERIAL_GRACE_DAYS = 7;
exports.LD_DEFAULT_MAX_PERCENT = 5; // Max LD % when the PO (zpo_milestone.ld_max) has none

// To-Be 6.16 payment mode flag set by Finance
exports.PAYMENT_MODE_REGULAR = "REGULAR";
exports.PAYMENT_MODE_TREDS = "TREDS";

// Material bill type: SIMPLE = vendor uploads invoice only, DO selects GRNs; ADVANCE = vendor selects GRNs (values must match)
exports.BILL_MODE_SIMPLE = "SIMPLE";
exports.BILL_MODE_ADVANCE = "ADVANCE";

// btn.bill_category: a service PO bill runs on the material bill flow (vendor always selects the GRNs)
exports.BILL_CATEGORY_MATERIAL = "MATERIAL";
exports.BILL_CATEGORY_SERVICE = "SERVICE";

// Finance Officer action on a material bill
exports.FINANCE_ACTION_APPROVE = "APPROVE";
exports.FINANCE_ACTION_RETURN = "RETURN";
