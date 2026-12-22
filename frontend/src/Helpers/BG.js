import { toast } from "react-toastify";
import { postAPI } from "../utils/fetchAPIs";

export const bgInputs = {
  purchasing_doc_no: "",
  bank_name: "",
  bank_email: "",
  confirm_bank_email: "",
  claim_bank_email: "",
  branch_name: "",
  bank_addr1: "",
  bank_addr2: "",
  bank_addr3: "",
  bank_city: "",
  bank_pin_code: "",
  bg_no: "",
  bg_date: "",
  bg_recived_date: "",
  bg_ammount: "",
  currency: "INR",
  bg_mode: "",
  department: "",
  yard_no: "",
  validity_date: "",
  claim_priod: "",
  reference_no: "",
  bg_type: "",
  status: "",
  created_at: "",
  created_by: "",
  remarks: "",
  assigned_to: "",
  depertment: "",
  isConfirmedBG: false,
  extension: false,
};

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Start of today, epoch seconds */
export const todayEpochSec = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return Math.floor(d.getTime() / 1000);
};

/** Validity / claim dates (epoch seconds): no past dates, claim date not before the validity date */
export const bgDatesError = (validity, claim) => {
  const today = todayEpochSec();
  if (!(Number(validity) >= today)) return "BG Validity Date cannot be a past date.";
  if (!(Number(claim) >= today)) return "Claim Date cannot be a past date.";
  if (Number(claim) < Number(validity)) return "Claim Date cannot be earlier than the BG Validity Date.";
  return "";
};

export const BANK_ADDRESS_FIELDS = [
  { name: "bank_addr1", label: "BG Issuing Bank Address" },
  { name: "bank_addr2", label: "Confirming Branch Address" },
  { name: "bank_addr3", label: "Invocation / Claim Branch Address" },
];
export const BANK_EMAIL_FIELDS = [
  { name: "bank_email", label: "BG Issuing Bank Email Id" },
  { name: "confirm_bank_email", label: "BG Confirming Bank Email Id" },
  { name: "claim_bank_email", label: "Invocation / Claim Email Id" },
];

/** The three bank addresses, the three bank emails and the dates; "" when valid */
export const bgEntryError = (bg) => {
  for (const f of BANK_ADDRESS_FIELDS) {
    if (!String(bg?.[f.name] || "").trim()) return `${f.label} is required.`;
  }
  for (const f of BANK_EMAIL_FIELDS) {
    if (!EMAIL_REGEX.test(String(bg?.[f.name] || "").trim())) return `Please provide a valid ${f.label}.`;
  }
  return bgDatesError(bg?.validity_date, bg?.claim_priod);
};

export const bgFi = {
  bg_file_no: "",
};

export const BGEntry = async (formDatainput, token, flag) => {
  const convertToEpochh = (date) => {
    return Math.floor(new Date(date).getTime() / 1000);
  };
  const {
    purchasing_doc_no,
    reference_no,
    bank_name,
    bank_email,
    branch_name,
    department,
    bank_addr1,
    bank_city,
    bank_pin_code,
    bg_no,
    bg_date,
    bg_recived_date,
    bg_ammount,
    validity_date,
    claim_priod,
    bg_type,
    bg_mode,
    currency,
  } = formDatainput;

  if (
    purchasing_doc_no === "" ||
    reference_no === "" ||
    bank_name === "" ||
    !bank_email ||
    branch_name === "" ||
    bank_addr1 === "" ||
    bank_city === "" ||
    bank_pin_code === "" ||
    bg_no === "" ||
    bg_date === "" ||
    (!department && !formDatainput?.comment) ||
    bg_recived_date === "" ||
    validity_date === "" ||
    claim_priod === "" ||
    !bg_mode ||
    !currency
  ) {
    toast.warn("Please enter the required fields!");
    return false;
  }
  if (!bg_ammount || isNaN(Number(bg_ammount))) {
    toast.warn("Please enter a valid BG Amount!");
    return false;
  }
  if (bgEntryError(formDatainput)) {
    toast.warn(bgEntryError(formDatainput));
    return false;
  }
  let form = {
    ...formDatainput,
    bg_type: formDatainput?.bg_type || formDatainput?.action_type || "NA",
    department: formDatainput?.department || formDatainput?.comment || "",
    comment: formDatainput?.comment || formDatainput?.department || "",
    bg_date: convertToEpochh(new Date(formDatainput.bg_date * 1000)),
    validity_date: convertToEpochh(new Date(formDatainput.validity_date * 1000)),
    claim_priod: convertToEpochh(new Date(formDatainput.claim_priod * 1000)),
    reference_no: reference_no,
    bg_ammount: parseFloat(formDatainput.bg_ammount),
    status: flag,
    remarks: flag === "FORWARD_TO_FINANCE" ? "Forwarded to Fi Dept" : flag === "EXTENDED" ? "BG Extended" : "",
  };
  const d = await postAPI("po/sdbg/sdbgSubmitByDealingOfficer", form, token);
  if (d?.status) {
    toast.success(d?.message);
    if (d?.data?.warning) toast.warn(d.data.warning, { autoClose: 8000 });
    return true;
  } else {
    toast.error(d?.message);
    return false;
  }
};

export const BGEntrySave = async (formDatainput, token) => {
  const convertToEpochh = (date) => {
    return Math.floor(new Date(date).getTime() / 1000);
  };

  // Destructure the formDatainput
  const {
    purchasing_doc_no,
    reference_no,
    bank_name,
    bank_email,
    confirm_bank_email,
    claim_bank_email,
    branch_name,
    bank_addr1,
    bank_addr2,
    bank_addr3,
    bank_city,
    bank_pin_code,
    yard_no,
    bg_no,
    bg_date,
    bg_recived_date,
    bg_ammount,
    validity_date,
    claim_priod,
    bg_type,
    bg_mode,
    currency,
    department,
    comment,
  } = formDatainput;

  // Construct the form object
  let form = {
    purchasing_doc_no,
    reference_no,
    bank_name,
    bank_email,
    confirm_bank_email,
    claim_bank_email,
    branch_name,
    bank_addr1,
    bank_addr2,
    bank_addr3,
    bank_city,
    bank_pin_code,
    yard_no,
    bg_no,
    bg_date: convertToEpochh(new Date(bg_date * 1000)),
    bg_recived_date: convertToEpochh(new Date(bg_recived_date * 1000)),
    bg_ammount,
    validity_date: convertToEpochh(new Date(validity_date * 1000)),
    claim_priod: convertToEpochh(new Date(claim_priod * 1000)),
    bg_type: bg_type || formDatainput?.action_type || "NA",
    bg_mode,
    currency,
    department: department || formDatainput?.comment || "",
    comment: formDatainput?.comment || department || "",
    status: "SAVED",
    remarks: "BG has been saved.",
  };

  const d = await postAPI("po/sdbg/insertSdbgSave", form, token);

  if (d?.status) {
    toast.success(d?.message);
    return true;
  } else {
    toast.error(d?.message);
    return false;
  }
};
