import React, { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Swal from "sweetalert2";
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";
import { FaCaretLeft, FaCheckCircle, FaExclamationTriangle } from "react-icons/fa";
import SideBar from "../../components/SideBar";
import Header from "../../components/Header";
import Footer from "../../components/Footer";
import { useDispatch, useSelector } from "react-redux";
import { doHandler } from "../../redux/slices/poSlice";
import { USER_VENDOR } from "../../constants/userConstants";
import { actionHandlerBTN } from "../../Helpers/BTNChecklist";
import { checkTypeArr, inputTypeChange } from "../../utils/smallFun";
import { inputOnWheelPrevent } from "../../utils/inputOnWheelPrevent";
import { apiCallBack } from "../../utils/fetchAPIs";
import { convertToEpoch, formatDate, formatFilePath } from "../../utils/getDateTimeNow";
import { toast } from "react-toastify";
import { initialData } from "../../data/btnData";
import DynamicButton from "../../Helpers/DynamicButton";
import { BILL_CATEGORY_MATERIAL, BILL_CATEGORY_SERVICE, BILL_MODE_ADVANCE, BILL_MODE_SIMPLE, D_S_INVOICE, E_INVOICE, INVOICE_ENTRY_EXTRACT, INVOICE_ENTRY_MANUAL } from "../../constants/BTNContants";
import FileUploadWithProgress from "../../utils/FileUploadWithProgress";
import { BTN_UPLOAD_WARNING } from "../../Helpers/FileUploadInfoIcon";
import { uploadFileStream } from "../../utils/uploadFile";
import useDebounce from "../../customhooks/useDebounce";
import DebitCreditNotes, { billAmounts, notesError, useNotesGst } from "../../components/DebitCreditNotes";
import { bgInterestBasis } from "../../components/BgInterestAlert";
import GrnSelect, { grnTotalOf, isGrnValueMatched } from "../../components/GrnSelect";

/* ----------------------------- constants ----------------------------- */

const UPLOAD_TIMEOUT_MS = 60000;
const STAGE_OPTIONS = Array.from({ length: 30 }, (_, i) => String(i + 1));

/* ------------------------------ helpers ------------------------------ */

const escapeHtml = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const num = (v) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : 0;
};

const round2 = (v) => Number(Number(v).toFixed(2));

// epoch(seconds) | "dd/mm/yyyy" | "dd-mm-yyyy" | ISO string | Date  ->  Date | null
const toDateObj = (val) => {
  if (!val || val === "--") return null;
  if (val instanceof Date) return isNaN(val.getTime()) ? null : val;
  const str = String(val).trim();
  if (/^\d+$/.test(str)) {
    const d = new Date(Number(str) * 1000);
    return isNaN(d.getTime()) ? null : d;
  }
  const m = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (m) {
    const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
    return isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(str);
  return isNaN(d.getTime()) ? null : d;
};

const buildFileData = (response) => ({
  file_id: response?.id || response?.data?.id || response?.file_id || "",
  fileName: response?.fileName || response?.data?.fileName || "",
  filePath: response?.filePath || response?.data?.filePath || "",
  file_name: response?.file_name || response?.data?.originalName || "",
  file_path: response?.file_path || response?.data?.filePath || "",
});

const withTimeout = (promise, ms) => Promise.race([promise, new Promise((resolve) => setTimeout(() => resolve(null), ms))]);

const confirmDialog = async (title, text) => {
  const result = await Swal.fire({
    title,
    text,
    icon: "warning",
    showCancelButton: true,
    confirmButtonColor: "#2a2d93",
    cancelButtonColor: "#6c757d",
    confirmButtonText: "Yes, Continue",
    cancelButtonText: "Cancel",
    allowOutsideClick: false,
  });
  return result.isConfirmed;
};

const FileLinks = ({ files, fallback = "--", label = "View File", getHref = (item) => formatFilePath(item?.file_path) }) => {
  if (!checkTypeArr(files)) return <>{fallback}</>;
  return (
    <>
      {files.map((item, i) => (
        <a key={i} href={getHref(item)} target="_blank" rel="noreferrer" style={{ marginRight: "10px" }}>
          {label}
        </a>
      ))}
    </>
  );
};

const naOrDate = (v) => (v ? formatDate(v) : "--");

const Badge = ({ ok, children }) => (
  <span
    className="badge fw-bold d-inline-flex align-items-center gap-1"
    style={{
      backgroundColor: ok ? "#d1e7dd" : "#f8d7da",
      color: ok ? "#0f5132" : "#842029",
      border: `1px solid ${ok ? "#badbcc" : "#f5c2c7"}`,
      padding: "5px 12px",
      fontSize: "12px",
      borderRadius: "4px",
    }}
  >
    {ok ? <FaCheckCircle className="me-1" /> : <FaExclamationTriangle className="me-1" />}
    {children}
  </span>
);

/* ----------------------------- component ----------------------------- */

/**
 * Material or service (isService) bill submission (vendor, or DO on the vendor's behalf).
 *  - Bill type: SIMPLE (invoice only, the DO selects GRNs later) or ADVANCE (vendor selects GRNs; GRN total must equal the invoice value).
 *    A service bill is always ADVANCE.
 *  - Invoice entry: Manual (type Invoice No., Date, Amount) or Extraction (read from the invoice by the external extraction API).
 */
const BillsMaterialHybrid = ({ isService = false }) => {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const { user, token } = useSelector((state) => state.auth);
  const { isDO } = useSelector((state) => state.selectedPO);
  const { id } = useParams();

  const [data, setData] = useState(null);
  const [form, setForm] = useState(() => {
    const base = structuredClone(initialData || {});
    return { ...base, stage: base.stage || "1", bill_mode: isService ? BILL_MODE_ADVANCE : "", bill_category: isService ? BILL_CATEGORY_SERVICE : BILL_CATEGORY_MATERIAL, invoice_entry_mode: INVOICE_ENTRY_MANUAL, grns: [], debit_credit_notes: [] };
  });
  const [fileInputKey, setFileInputKey] = useState(0);
  const [isExtracting, setIsExtracting] = useState(false);
  // BG retention (ekko.bg_value % of Net Basic while the BG is not submitted and approved) and GST return check of the invoice
  const [bg, setBg] = useState(null);
  const [gstCheck, setGstCheck] = useState(null);

  /* ---------------------------- derived values ---------------------------- */

  const isAdvance = form.bill_mode === BILL_MODE_ADVANCE;
  const isManual = form.invoice_entry_mode !== INVOICE_ENTRY_EXTRACT;
  const debouncedInvoiceNo = useDebounce(String(form.invoice_no || "").trim(), 700);
  const grnTotal = grnTotalOf(form.grns);
  const hasInvoiceValue = num(form.invoice_value) > 0;
  const grnDiff = round2(num(form.invoice_value) - grnTotal);
  const isGrnMatched = isGrnValueMatched(form.invoice_value, grnTotal);
  const bgRetentionPct = num(bg?.bg_retention_percent);
  const bgRetention = round2((num(form?.net_claim_amount) * bgRetentionPct) / 100);
  // GST retained = GST of the invoice, if not filed, + GST of the Debit Notes not filed
  const notes = form.debit_credit_notes;
  const amounts = billAmounts(form?.invoice_value, num(form?.cgst) + num(form?.sgst) + num(form?.igst), notes);
  const notesGst = useNotesGst({ poNo: id, gstNo: form?.gst_no, token, notes });
  const gstAmount = amounts.invoiceGst;
  const invoiceGstRetention = gstCheck && !gstCheck.filed ? gstAmount : 0;
  const gstRetention = round2(invoiceGstRetention + notesGst.retention);
  const bgInterest = bg?.bg_interest;
  const payableAmount = round2(num(form?.net_with_gst) - gstRetention - bgRetention);

  /* ------------------------------ data load ------------------------------ */

  useEffect(() => {
    (async () => {
      try {
        const d = await apiCallBack("GET", `po/btn/getBTNData?id=${id}`, null, token);
        if (d?.status) setData(d?.data);
      } catch (error) {
        console.error("Error fetching BTN data:", error);
        toast.error("Unable to load PO details.");
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    if (!id || !token) return;
    apiCallBack("GET", `po/btn/deductionDefaults?poNo=${id}`, null, token)
      .then((res) => res?.status && setBg(res.data))
      .catch((error) => console.error("Error fetching BG retention:", error));
  }, [id, token]);

  useEffect(() => {
    (async () => {
      if (!id || !token) return;
      try {
        const res = await apiCallBack("GET", `po/details?id=${id}`, null, token);
        const poDetails = res?.data?.[0];
        if (res?.status && poDetails?.isDO !== undefined) {
          dispatch(doHandler(poDetails.isDO));
        }

        const contractualDates = poDetails?.timeline?.[0];
        if (contractualDates) {
          setForm((prev) => ({
            ...prev,
            c_sdbg_date: contractualDates.bg_date || prev.c_sdbg_date || "",
            c_drawing_date: contractualDates.draw_date || prev.c_drawing_date || "",
            c_qap_date: contractualDates.qap_date || prev.c_qap_date || "",
            c_ilms_date: contractualDates.ilms_date || prev.c_ilms_date || "",
          }));
        }
      } catch (err) {
        console.error("Error checking isDO:", err);
      }
    })();
  }, [id, token, dispatch]);

  useEffect(() => {
    if (!data) return;
    setForm((prev) => ({
      ...prev,
      c_sdbg_date: data?.c_sdbg_date || prev.c_sdbg_date || "",
      c_drawing_date: data?.c_drawing_date || prev.c_drawing_date || "",
      c_qap_date: data?.c_qap_date || prev.c_qap_date || "",
      c_ilms_date: data?.c_ilms_date || prev.c_ilms_date || "",
      a_sdbg_date: data?.a_sdbg_date || "",
      a_drawing_date: data?.a_drawing_date || "",
      a_qap_date: data?.a_qap_date || "",
      a_ilms_date: data?.a_ilms_date || "",
    }));
  }, [data]);

  /* ----------------------- net amount calculations ----------------------- */
  // Net Basic = Basic + Debit - Credit; GST = the invoice's GST % on its Basic, and each note's own GST amounts
  const { netBasic: net, netWithGst: withGst } = amounts;
  useEffect(() => {
    setForm((prev) => (prev.net_claim_amount === net && prev.net_with_gst === withGst ? prev : { ...prev, net_claim_amount: net, net_with_gst: withGst }));
  }, [net, withGst]);

  /* --------------------------- GST return check --------------------------- */
  // Invoice No. + supplier GSTIN + financial year of the invoice date must be in gst_records with GSTR-1 and GSTR-3B = Y
  const fetchGstCheck = async () => {
    const params = new URLSearchParams({
      poNo: id,
      invoice_no: String(form?.invoice_no || "").trim(),
      invoice_date: String(form?.invoice_date || ""),
      gst_no: form?.gst_no || "",
      invoice_value: String(num(form?.invoice_value)),
      net_claim_amount: String(num(form?.invoice_value)),
      net_with_gst: String(round2(num(form?.invoice_value) + gstAmount)),
    });
    const res = await apiCallBack("GET", `po/btn/gstCompliance?${params.toString()}`, null, token);
    return res?.status ? res.data : null;
  };

  useEffect(() => {
    if (!debouncedInvoiceNo || !toDateObj(form?.invoice_date)) {
      setGstCheck(null);
      return;
    }
    let active = true;
    fetchGstCheck()
      .then((r) => active && setGstCheck(r))
      .catch((error) => console.error("Error checking GST return:", error));
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedInvoiceNo, form?.invoice_date, form?.gst_no]);

  /* ------------------------------ handlers ------------------------------ */

  const clearInvoice = (extra = {}) => {
    setFileInputKey((k) => k + 1);
    setForm((prev) => ({ ...prev, invoice_filename: null, invoice_no: "", invoice_date: "", invoice_value: "", ...extra }));
  };

  const handleBillModeChange = (mode) => setForm((prev) => ({ ...prev, bill_mode: mode, grns: [] }));
  const handleEntryModeChange = (mode) => clearInvoice({ invoice_entry_mode: mode });

  // Extraction: upload the file (stored with the bill), then read Invoice No., Date and Amount via the extraction API
  const handleExtractFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!(file.type === "application/pdf" || file.name?.toLowerCase().endsWith(".pdf"))) {
      toast.warning("Only PDF files are allowed.");
      setFileInputKey((k) => k + 1);
      return;
    }
    setIsExtracting(true);
    try {
      const meta = await withTimeout(
        new Promise((resolve) => {
          uploadFileStream({ file, token, vendorCode: id, type: "BTN", onSuccess: (uploaded) => resolve(uploaded) }).catch(() => resolve(null));
        }),
        UPLOAD_TIMEOUT_MS,
      );
      if (!meta) {
        toast.error("File upload failed.");
        setFileInputKey((k) => k + 1);
        return;
      }
      setForm((prev) => ({ ...prev, invoice_filename: meta }));

      const fd = new FormData();
      fd.append("po_no", id);
      fd.append("file", file);
      const res = await apiCallBack("POST", "po/btn/extractInvoice", fd, token);
      const ext = res?.data || {};
      if (ext.invoice_no || ext.invoice_date || ext.amount != null) {
        setForm((prev) => ({
          ...prev,
          invoice_no: ext.invoice_no || prev.invoice_no,
          invoice_date: ext.invoice_date && toDateObj(ext.invoice_date) ? convertToEpoch(toDateObj(ext.invoice_date)) : prev.invoice_date,
          invoice_value: ext.amount != null ? String(ext.amount) : prev.invoice_value,
          gst_no: ext.gst_no || prev.gst_no,
          company_name: ext.company_name || prev.company_name,
        }));
      }
      if (res?.status) toast.success("Invoice details extracted. Please verify them.");
      else toast.warn(res?.message || "Invoice details could not be extracted. Please enter them manually.");
    } catch (error) {
      console.error("Error extracting invoice", error);
      toast.error("Error extracting invoice details");
    } finally {
      setIsExtracting(false);
    }
  };

  /* ------------------------------ validation ------------------------------ */

  const validateForm = () => {
    if (!form.bill_mode) return "Please choose the bill type (Simple or Advance).";
    if (!form?.invoice_type) return "Please choose the Invoice Type.";
    if (!form?.invoice_filename?.file_id) return "Please upload the invoice file.";
    if (!String(form?.invoice_no || "").trim()) return "Please enter the Invoice No.";
    if (!toDateObj(form?.invoice_date)) return "Please enter the Invoice Date.";

    const basic = num(form?.invoice_value);
    if (basic <= 0) return "Please enter the invoice Amount (basic value, must be greater than 0).";
    const noteError = notesError(notes);
    if (noteError) return noteError;
    if (amounts.netBasic < 0 || amounts.netWithGst < 0) return "Credit note value cannot exceed Basic value + Debit note.";
    if (notes.length && !form?.debit_credit_filename) return "Please upload the Debit/Credit Note file.";

    const c = num(form?.cgst);
    const s = num(form?.sgst);
    const i = num(form?.igst);
    if ([c, s, i].some((v) => v < 0 || v > 100)) return "GST percentage must be between 0 and 100.";
    if (i > 0 && (c > 0 || s > 0)) return "Use either IGST or CGST + SGST, not both.";
    if (c !== s) return "CGST and SGST percentages must be equal.";

    if (isAdvance) {
      if (!form.grns?.length) return "Please select the GRNs against this invoice.";
      if (!isGrnMatched) return `Invoice value (${basic.toFixed(2)}) must match the selected GRN value (${grnTotal.toFixed(2)}).`;
    }

    if (!form?.agree_to_declaration) return "Please accept the declaration that all entries are correct.";
    if (!form?.hsn_gstn_icgrn) return "Please confirm that HSN code, GSTIN and Tax rate are as per PO.";
    return null;
  };

  const handleSubmit = async () => {
    const error = validateForm();
    if (error) {
      toast.warning(error);
      return;
    }
    if (num(form?.cgst) === 0 && num(form?.sgst) === 0 && num(form?.igst) === 0) {
      const ok = await confirmDialog("No GST entered", "CGST, SGST and IGST are all 0%. Do you want to continue?");
      if (!ok) return;
    }
    // GST return check at submission: when GST is not filed, the GST amount of the bill is retained
    let check = null;
    try {
      check = await fetchGstCheck();
      setGstCheck(check);
    } catch (error) {
      console.error("Error checking GST return:", error);
    }
    const noteRetention = await notesGst.checkNow();
    if (!check || noteRetention === null) {
      toast.error("Unable to check the GST return status. Please try again.");
      return;
    }
    const invoiceRetention = check.filed ? 0 : gstAmount;
    const totalGstRetention = round2(invoiceRetention + noteRetention);
    if (totalGstRetention > 0) {
      const result = await Swal.fire({
        title: "GST not filed yet",
        html:
          (invoiceRetention > 0
            ? `GST return of Invoice No. <b>${escapeHtml(check.invoice_no)}</b> (GSTIN ${escapeHtml(check.gstin || "--")}, FY ${check.financial_year || "--"}) is not filed ` +
              `(GSTR-1 and GSTR-3B must be filed).<br/><small>${escapeHtml(check.reason || "")}</small><br/>GST of the invoice: <b>${invoiceRetention.toFixed(2)}</b><br/><br/>`
            : "") +
          (noteRetention > 0 ? `GST of Debit Notes not filed: <b>${noteRetention.toFixed(2)}</b><br/><br/>` : "") +
          `GST amount <b>${totalGstRetention.toFixed(2)}</b> will be retained from this bill.` +
          (bgRetention > 0 ? `<br/>BG retention <b>${bgRetention.toFixed(2)}</b> (BG not submitted and approved).` : "") +
          `<br/>Payable amount: <b>${round2(num(form?.net_with_gst) - totalGstRetention - bgRetention).toFixed(2)}</b>`,
        icon: "warning",
        showCancelButton: true,
        confirmButtonColor: "#2a2d93",
        cancelButtonColor: "#6c757d",
        confirmButtonText: "Proceed with GST retention",
        cancelButtonText: "Cancel",
        allowOutsideClick: false,
      });
      if (!result.isConfirmed) return;
    }
    return actionHandlerBTN("BillsMaterialHybrid", token, id, { ...form, grn_nos: isAdvance ? form.grns : [] }, setForm, initialData, navigate);
  };

  /* -------------------------------- render -------------------------------- */

  const radio = (name, current, value, label, onChange, disabled) => (
    <div className="form-check form-check-inline" key={value}>
      <input className="form-check-input" type="radio" id={`${name}_${value}`} name={name} checked={current === value} disabled={disabled} onChange={() => onChange(value)} />
      <label className="form-check-label" htmlFor={`${name}_${value}`}>
        {label}
      </label>
    </div>
  );

  return (
    <>
      <div className="d-flex flex-column flex-root">
        <div className="page d-flex flex-row flex-column-fluid">
          <SideBar />
          <div className="wrapper d-flex flex-column flex-row-fluid">
            <Header title={isService ? "Bills for Service PO" : "Bills for Material PO"} id={id} />
            <div className="content d-flex flex-column flex-column-fluid">
              <div className="post d-flex flex-column-fluid">
                <div className="container">
                  <form onSubmit={(e) => e.preventDefault()}>
                    <div className="row g-5 g-xl-8">
                      <div className="col-12">
                        <div className="card">
                          <h3 className="d-flex align-items-center m-3">
                            <button className="btn_icon me-3" type="button" onClick={() => navigate(`/invoice-and-payment-process/${id}`)}>
                              <FaCaretLeft className="fs-20" />
                            </button>{" "}
                            References - PO No:{id}
                            {isDO && user?.user_type !== USER_VENDOR && <span className="badge bg-info ms-3">Dealing Officer - submitting on behalf of vendor</span>}
                          </h3>
                          <div className="card-body p-3">
                            <div className="tab-content">
                              <div className="table-responsive">
                                <table className="table table-striped table-bordered table_height">
                                  <tbody style={{ maxHeight: "100%" }}>
                                    {!isService && (
                                      <tr>
                                        <td>Bill Type <span className="mandatorystart">*</span></td>
                                        <td className="btn_value">
                                          {radio("bill_mode", form.bill_mode, BILL_MODE_SIMPLE, "Simple (upload invoice only)", handleBillModeChange)}
                                          {radio("bill_mode", form.bill_mode, BILL_MODE_ADVANCE, "Advance (select GRNs)", handleBillModeChange)}
                                        </td>
                                      </tr>
                                    )}
                                    <tr>
                                      <td>Yard No:</td>
                                      <td className="btn_value">
                                        <input
                                          type="number"
                                          className="form-control"
                                          onWheel={inputOnWheelPrevent}
                                          name="yard"
                                          value={form?.yard ?? ""}
                                          onChange={(e) => inputTypeChange(e, form, setForm)}
                                        />
                                      </td>
                                    </tr>
                                    <tr>
                                      <td>Stage:</td>
                                      <td className="btn_value">
                                        <select name="stage" className="form-select" value={form?.stage || "1"} onChange={(e) => inputTypeChange(e, form, setForm)}>
                                          {STAGE_OPTIONS.map((s) => (
                                            <option key={s} value={s}>
                                              {s}
                                            </option>
                                          ))}
                                        </select>
                                      </td>
                                    </tr>
                                    <tr>
                                      <td>Choose Invoice Type <span className="mandatorystart">*</span></td>
                                      <td className="btn_value">
                                        <select name="invoice_type" className="form-select" value={form?.invoice_type || ""} onChange={(e) => setForm((prev) => ({ ...prev, invoice_type: e.target.value }))}>
                                          <option value="">Choose Invoice Type</option>
                                          <option value={D_S_INVOICE}>Digitally signed Invoice</option>
                                          <option value={E_INVOICE}>E-Invoice</option>
                                        </select>
                                      </td>
                                    </tr>
                                    <tr>
                                      <td>Invoice Entry</td>
                                      <td className="btn_value">
                                        {radio("invoice_entry_mode", form.invoice_entry_mode, INVOICE_ENTRY_MANUAL, "Manual Entry", handleEntryModeChange, isExtracting)}
                                        {radio("invoice_entry_mode", form.invoice_entry_mode, INVOICE_ENTRY_EXTRACT, "Invoice Extraction", handleEntryModeChange, isExtracting)}
                                      </td>
                                    </tr>
                                    <tr>
                                      <td>Invoice File: <span className="mandatorystart">*</span></td>
                                      <td className="btn_value">
                                        {isManual ? (
                                          <FileUploadWithProgress
                                            warningText={BTN_UPLOAD_WARNING}
                                            token={token}
                                            vendorCode={id}
                                            uploadedFile={form?.invoice_filename || null}
                                            onUploadSuccess={(response) => setForm((prev) => ({ ...prev, invoice_filename: buildFileData(response) }))}
                                            onDelete={() => setForm((prev) => ({ ...prev, invoice_filename: null }))}
                                          />
                                        ) : (
                                          <div className="d-flex align-items-center gap-3 flex-wrap">
                                            <input key={fileInputKey} type="file" className="form-control" style={{ maxWidth: "320px" }} accept=".pdf" disabled={isExtracting} onChange={handleExtractFile} />
                                            {isExtracting && <span className="text-muted">Extracting invoice details...</span>}
                                            {form?.invoice_filename?.file_id && !isExtracting && (
                                              <span className="text-success">
                                                <FaCheckCircle className="me-1" />
                                                Uploaded: {form.invoice_filename.file_name || form.invoice_filename.fileName}
                                              </span>
                                            )}
                                          </div>
                                        )}
                                      </td>
                                    </tr>
                                    <tr>
                                      <td>Invoice No: <span className="mandatorystart">*</span></td>
                                      <td className="btn_value">
                                        <input
                                          type="text"
                                          className="form-control"
                                          maxLength={50}
                                          value={form?.invoice_no ?? ""}
                                          onChange={(e) => setForm((prev) => ({ ...prev, invoice_no: e.target.value }))}
                                        />
                                      </td>
                                    </tr>
                                    <tr>
                                      <td>Invoice Date: <span className="mandatorystart">*</span></td>
                                      <td className="btn_value">
                                        <DatePicker
                                          selected={toDateObj(form?.invoice_date)}
                                          onChange={(date) => setForm((prev) => ({ ...prev, invoice_date: date ? convertToEpoch(date) : "" }))}
                                          dateFormat="dd/MM/yyyy"
                                          className="form-control"
                                          placeholderText="Select date"
                                          maxDate={new Date()}
                                        />
                                      </td>
                                    </tr>
                                    <tr>
                                      <td>Invoice Amount (basic value, excl. GST): <span className="mandatorystart">*</span></td>
                                      <td className="btn_value">
                                        <input
                                          type="number"
                                          min="0"
                                          step="0.01"
                                          className="form-control"
                                          onWheel={inputOnWheelPrevent}
                                          name="invoice_value"
                                          value={form?.invoice_value ?? ""}
                                          onChange={(e) => inputTypeChange(e, form, setForm)}
                                        />
                                      </td>
                                    </tr>

                                    {isAdvance ? (
                                      <>
                                        <tr>
                                          <td>Select GRN(s) <span className="mandatorystart">*</span></td>
                                          <td className="btn_value" style={{ minWidth: "420px" }}>
                                            <GrnSelect poNo={id} token={token} invoiceNo={debouncedInvoiceNo} value={form.grns} onChange={(grns) => setForm((prev) => ({ ...prev, grns }))} />
                                          </td>
                                        </tr>
                                        {/* Gate Entry No. is intentionally hidden from this form. */}
                                        <tr>
                                          <td>Total GRN Value</td>
                                          <td className="btn_value">
                                            <b>{form.grns?.length ? grnTotal : "--"}</b>
                                          </td>
                                        </tr>
                                        <tr>
                                          <td>Invoice vs GRN Value</td>
                                          <td className="btn_value">
                                            {!form.grns?.length ? (
                                              <span className="text-muted">Select GRN(s) to compare</span>
                                            ) : !hasInvoiceValue ? (
                                              <span className="text-muted">Enter the invoice Amount to compare</span>
                                            ) : (
                                              <>
                                                <Badge ok={isGrnMatched}>{isGrnMatched ? "Matched" : `Mismatch (difference: ${grnDiff > 0 ? "+" : ""}${grnDiff})`}</Badge>
                                                <span className="ms-2 fw-semibold" style={{ fontSize: "13px" }}>
                                                  (Invoice: <b>{form.invoice_value}</b> | GRN: <b>{grnTotal}</b>)
                                                </span>
                                              </>
                                            )}
                                          </td>
                                        </tr>
                                      </>
                                    ) : (
                                      form.bill_mode === BILL_MODE_SIMPLE && (
                                        <tr>
                                          <td>GRN(s)</td>
                                          <td className="btn_value text-muted">The Dealing Officer will select the GRNs against this invoice.</td>
                                        </tr>
                                      )
                                    )}

                                    <tr>
                                      <td>
                                        Debit/Credit Note:{" "}
                                        {notes.length > 0 && <span className="mandatorystart">*</span>}
                                      </td>
                                      <td className="btn_value">
                                        <FileUploadWithProgress
                                          warningText={BTN_UPLOAD_WARNING}
                                          token={token}
                                          vendorCode={id}
                                          uploadedFile={form?.debit_credit_filename || null}
                                          onUploadSuccess={(response) => setForm((prev) => ({ ...prev, debit_credit_filename: buildFileData(response) }))}
                                          onDelete={() => setForm((prev) => ({ ...prev, debit_credit_filename: null }))}
                                        />
                                      </td>
                                    </tr>
                                    <tr>
                                      <td colSpan={2}>
                                        <DebitCreditNotes
                                          notes={notes}
                                          onChange={(debit_credit_notes) => setForm((prev) => ({ ...prev, debit_credit_notes }))}
                                          invoiceNo={form?.invoice_no}
                                          filing={notesGst.filing}
                                        />
                                      </td>
                                    </tr>
                                    <tr>
                                      <td>Net Basic amount:</td>
                                      <td className="btn_value">
                                        <b>{form?.net_claim_amount}</b>
                                      </td>
                                    </tr>
                                    {[
                                      ["CGST", "cgst"],
                                      ["SGST", "sgst"],
                                      ["IGST", "igst"],
                                    ].map(([label, name]) => (
                                      <tr key={name}>
                                        <td>{label}:</td>
                                        <td className="btn_value">
                                          <input
                                            type="number"
                                            min="0"
                                            max="100"
                                            step="0.01"
                                            className="form-control"
                                            onWheel={inputOnWheelPrevent}
                                            name={name}
                                            value={form?.[name] ?? ""}
                                            onChange={(e) => inputTypeChange(e, form, setForm)}
                                          />
                                          <span className="ms-1">%</span>
                                        </td>
                                      </tr>
                                    ))}
                                    <tr>
                                      <td>Net claim amount with GST:</td>
                                      <td className="btn_value">
                                        <b>{form?.net_with_gst}</b>
                                      </td>
                                    </tr>
                                    <tr>
                                      <td>GST Return Status:</td>
                                      <td className="btn_value">
                                        {!gstCheck ? (
                                          <span className="text-muted">Enter the Invoice No. and Date to check the GST return</span>
                                        ) : gstCheck.filed ? (
                                          <Badge ok>GST filed (GSTR-1 and GSTR-3B)</Badge>
                                        ) : (
                                          <>
                                            <Badge ok={false}>GST not filed yet</Badge>
                                            <span className="ms-2 text-muted" style={{ fontSize: "12px" }}>
                                              {gstCheck.reason}
                                            </span>
                                          </>
                                        )}
                                      </td>
                                    </tr>
                                    <tr>
                                      <td>GST Retention:</td>
                                      <td className="btn_value">
                                        <b>{gstRetention.toFixed(2)}</b>
                                        {notesGst.retention > 0 && (
                                          <span className="ms-2 text-muted" style={{ fontSize: "12px" }}>
                                            {`Invoice ${invoiceGstRetention.toFixed(2)} + Debit Notes ${notesGst.retention.toFixed(2)}`}
                                          </span>
                                        )}
                                      </td>
                                    </tr>
                                    <tr>
                                      <td>BG Retention:</td>
                                      <td className="btn_value">
                                        <b>{bgRetention.toFixed(2)}</b>
                                        {bgRetentionPct > 0 && <span className="ms-1">({bgRetentionPct}% of Net Basic {num(form?.net_claim_amount).toFixed(2)})</span>}
                                        <span className="ms-2 text-muted" style={{ fontSize: "12px" }}>
                                          {!bg ? "" : bg.bg_approved ? "BG submitted and approved" : `BG not submitted and approved - ${bgRetentionPct}% of Net Basic retained`}
                                        </span>
                                      </td>
                                    </tr>
                                    {num(bgInterest?.pending) > 0 && (
                                      <tr>
                                        <td>{`BG Interest (${bgInterest.rate}% p.a.):`}</td>
                                        <td className="btn_value">
                                          <b>{num(bgInterest.pending).toFixed(2)}</b>
                                          <span className="ms-2 text-muted" style={{ fontSize: "12px" }}>
                                            {`BG submitted late: ${bgInterestBasis(bgInterest)}.`} <span>Not deducted here. Finance may recover it from this bill, a future bill or at BG retention release.</span>
                                          </span>
                                        </td>
                                      </tr>
                                    )}
                                    <tr>
                                      <td>Payable Amount:</td>
                                      <td className="btn_value">
                                        <b>{payableAmount.toFixed(2)}</b>
                                      </td>
                                    </tr>

                                    <tr>
                                      <td>Contractual SDBG Submission Date</td>
                                      <td className="btn_value">
                                        <b className="me-3">
                                          {form?.c_sdbg_date && formatDate(form?.c_sdbg_date)}
                                          {!form?.c_sdbg_date ? "--" : ""}
                                        </b>
                                        <FileLinks files={data?.sdbg_filename} fallback="" />
                                      </td>
                                    </tr>
                                    <tr>
                                      <td>Actual SDBG Submission Date</td>
                                      <td className="btn_value">
                                        <b className="me-3">{naOrDate(form?.a_sdbg_date)}</b>
                                      </td>
                                    </tr>
                                    <tr>
                                      <td>Demand Draft</td>
                                      <td>
                                        <b>
                                          <FileLinks files={data?.dd_filename} label="VIEW" getHref={(item) => `${process.env.REACT_APP_PDF_URL}submitSDBG/${item?.file_name}`} />
                                        </b>
                                      </td>
                                    </tr>
                                    <tr>
                                      <td>Indeminity Bond</td>
                                      <td>
                                        <b>
                                          <FileLinks files={data?.ib_filename} />
                                        </b>
                                      </td>
                                    </tr>
                                    <tr>
                                      <td>Demand raised by production/PP&C if any</td>
                                      <td className="btn_value">
                                        <FileUploadWithProgress
                                          warningText={BTN_UPLOAD_WARNING}
                                          token={token}
                                          vendorCode={id}
                                          uploadedFile={form?.demand_raise_filename || null}
                                          onUploadSuccess={(response) => setForm((prev) => ({ ...prev, demand_raise_filename: buildFileData(response) }))}
                                          onDelete={() => setForm((prev) => ({ ...prev, demand_raise_filename: null }))}
                                        />
                                      </td>
                                    </tr>
                                    {[
                                      ["Contractual Drawing submission date", "c_drawing_date"],
                                      ["Actual Drawing submission date", "a_drawing_date"],
                                      ["Contractual QAP submission date", "c_qap_date"],
                                      ["Actual QAP submission date", "a_qap_date"],
                                      ["Contractual ILMS submission date", "c_ilms_date"],
                                      ["Actual ILMS submission date", "a_ilms_date"],
                                    ].map(([label, key]) => (
                                      <tr key={key}>
                                        <td>{label}</td>
                                        <td className="btn_value">
                                          <b>{naOrDate(form?.[key])}</b>
                                        </td>
                                      </tr>
                                    ))}
                                    <tr>
                                      <td>PBG</td>
                                      <td className="btn_value">
                                        <FileLinks files={data?.pbg_filename} fallback="PBG NOT SUBMITTED" />
                                      </td>
                                    </tr>
                                    <tr>
                                      <td colSpan="2">
                                        <div className="form-check">
                                          <input
                                            type="checkbox"
                                            className="form-check-input"
                                            id="agree_to_declaration"
                                            checked={!!form?.agree_to_declaration}
                                            onChange={(e) => setForm((prev) => ({ ...prev, agree_to_declaration: e.target.checked }))}
                                          />
                                          <label className="form-check-label" htmlFor="agree_to_declaration">
                                            I hereby declare that all the entries are correct. <span className="mandatorystart">*</span>
                                          </label>
                                        </div>
                                      </td>
                                    </tr>
                                    <tr>
                                      <td colSpan="2">
                                        <div className="form-check">
                                          <input
                                            type="checkbox"
                                            className="form-check-input"
                                            id="hsn_gstn_icgrn"
                                            checked={!!form?.hsn_gstn_icgrn}
                                            onChange={(e) => setForm((prev) => ({ ...prev, hsn_gstn_icgrn: e.target.checked }))}
                                          />
                                          <label className="form-check-label" htmlFor="hsn_gstn_icgrn">
                                            Whether HSN code, GSTIN, Tax rate is as per PO <span className="mandatorystart">*</span>
                                          </label>
                                        </div>
                                      </td>
                                    </tr>
                                  </tbody>
                                </table>
                              </div>
                              <div className="text-center">
                                {(user?.user_type === USER_VENDOR || isDO) && <DynamicButton label="SUBMIT" onClick={handleSubmit} className="btn fw-bold btn-primary me-3" />}
                                <button className="btn btn-sm btn-primary me-3" type="button" onClick={() => navigate(`/invoice-and-payment-process/${id}`)}>
                                  BACK
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </form>
                </div>
              </div>
            </div>
            <Footer />
          </div>
        </div>
      </div>
    </>
  );
};

export default BillsMaterialHybrid;
