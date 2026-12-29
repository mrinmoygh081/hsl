import React, { Fragment, useCallback, useEffect, useState } from "react";
import { useSelector } from "react-redux";
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";
import { toast } from "react-toastify";
import DynamicButton from "../Helpers/DynamicButton";
import HrSearchableSelect from "./HrSearchableSelect";
import SkeletonLoader from "../loader/SkeletonLoader";
import { USER_VENDOR } from "../constants/userConstants";
import { apiCallBack } from "../utils/fetchAPIs";
import { formatDate, formatFilePath } from "../utils/getDateTimeNow";

const MAX_REMARKS = 500;
const FILE_ACCEPT = ".pdf,.zip";

const DRAFT_FIELDS = [
  ["draft_wcc", "Draft WCC"],
  ["draft_invoice", "Draft Invoice"],
  ["hindrance_register", "Hindrance Register"],
  ["growth_of_work", "Growth of Work"],
];

const FILE_COLUMNS = [
  ["draft_wcc_path", "Draft WCC"],
  ["draft_invoice_path", "Draft Invoice"],
  ["hindrance_register_path", "Hindrance Register"],
  ["growth_of_work_path", "Growth of Work"],
  ["approved_wcc_path", "Approved WCC"],
  ["approved_growth_of_work_path", "Approved Growth of Work"],
];

const STATUS = {
  SUBMITTED: ["SUBMITTED", "bg-info"],
  ACCEPTED: ["ACCEPTED", "bg-primary"],
  APPROVED: ["APPROVED", "bg-success"],
  REJECTED: ["REJECTED", "bg-danger"],
  WCC_UPLOADED: ["APPROVED WCC UPLOADED", "bg-success"],
};

// What the Certifying Authority can do next, by the status of the documents
const AUTHORITY_ACTIONS = {
  SUBMITTED: [
    ["ACCEPTED", "Accept"],
    ["APPROVED", "Approve"],
    ["REJECTED", "Reject"],
  ],
  ACCEPTED: [
    ["APPROVED", "Approve"],
    ["REJECTED", "Reject"],
  ],
};

const toYmd = (d) => (d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : "");
const fromYmd = (v) => {
  const [y, m, d] = String(v || "").split("-").map(Number);
  return y && m && d ? new Date(y, m - 1, d) : null;
};
const isAllowedFile = (file) => /\.(pdf|zip)$/i.test(file?.name || "");

const Popup = ({ title, onClose, children }) => (
  <div className="popup active">
    <div className="card card-xxl-stretch mb-5 mb-xxl-8" style={{ border: "none" }}>
      <div className="card-header border-0 pt-5 pb-3">
        <h3 className="card-title fw-bold fs-3">{title}</h3>
        <button type="button" className="btn fw-bold btn-danger" onClick={onClose}>
          Close
        </button>
      </div>
      <form className="px-4" onSubmit={(e) => e.preventDefault()}>{children}</form>
    </div>
  </div>
);

const Field = ({ label, required, children }) => (
  <div className="mb-3">
    <label className="form-label">
      {label} {required && <span className="mandatorystart">*</span>}
    </label>
    {children}
  </div>
);

const FileInput = ({ name, label, required, onChange }) => (
  <Field label={label} required={required}>
    <input type="file" className="form-control" aria-label={label} accept={FILE_ACCEPT} onChange={(e) => onChange(name, e.target.files?.[0] || null)} />
  </Field>
);

const Remarks = ({ value, onChange, required }) => (
  <Field label="Remarks" required={required}>
    <textarea rows="3" maxLength={MAX_REMARKS} className="form-control" aria-label="Remarks" value={value} onChange={(e) => onChange(e.target.value)} />
  </Field>
);

const buildFormData = (poNo, values, files) => {
  const fd = new FormData();
  fd.append("purchasing_doc_no", poNo); // must precede the files
  Object.entries(values).forEach(([k, v]) => v && fd.append(k, v));
  Object.entries(files).forEach(([k, f]) => f && fd.append(k, f));
  return fd;
};

/** Vendor: drafts of a stage / part of the work. `thread` = rejected documents being submitted again. */
const DraftPopup = ({ poNo, token, thread, onClose, onSaved }) => {
  const last = thread?.actions[0];
  const [form, setForm] = useState({
    start: fromYmd(last?.work_start_date),
    completion: fromYmd(last?.work_completion_date),
    authority: thread?.certifying_authority || null,
    remarks: "",
  });
  const [files, setFiles] = useState({});
  const [employees, setEmployees] = useState([]);

  useEffect(() => {
    apiCallBack("GET", "po/wdc/grseEmpList", null, token).then((res) => {
      if (res?.status) setEmployees((res.data || []).map((e) => ({ value: e.code, label: `${e.name} (${e.code})` })));
    });
  }, [token]);

  const setFile = (name, file) => setFiles((prev) => ({ ...prev, [name]: file }));

  const submit = async () => {
    if (!form.start) return toast.warn("Please select the Work Starting Date.");
    if (!form.completion) return toast.warn("Please select the Work Completion Date.");
    if (form.completion < form.start) return toast.warn("Work Completion Date cannot be before the Work Starting Date.");
    if (!form.authority) return toast.warn("Please choose the Certifying Authority.");
    for (const [name, label] of DRAFT_FIELDS) {
      if (!files[name]) return toast.warn(`Please upload the ${label}.`);
      if (!isAllowedFile(files[name])) return toast.warn("Only PDF, ZIP files are allowed.");
    }
    const values = {
      reference_no: thread?.reference_no,
      work_start_date: toYmd(form.start),
      work_completion_date: toYmd(form.completion),
      certifying_authority: form.authority,
      remarks: form.remarks.trim(),
    };
    const res = await apiCallBack("POST", "po/wcc/submitDraftWcc", buildFormData(poNo, values, files), token);
    if (!res?.status) return toast.error(res?.message || "Failed");
    toast.success(res.message);
    onSaved();
  };

  return (
    <Popup title={thread ? "Submit Documents Again" : "Submit Draft WCC Documents"} onClose={onClose}>
      {thread && <p className="text-muted">{thread.reference_no}</p>}
      {[
        ["start", "Work Starting Date"],
        ["completion", "Work Completion Date"],
      ].map(([key, label]) => (
        <Field key={key} label={label} required>
          <DatePicker
            selected={form[key]}
            onChange={(d) => setForm((prev) => ({ ...prev, [key]: d }))}
            dateFormat="dd/MM/yyyy"
            maxDate={new Date()}
            className="form-control"
            wrapperClassName="d-block w-100"
            placeholderText="DD/MM/YYYY"
            ariaLabelledBy={label}
          />
        </Field>
      ))}
      <Field label="Certifying Authority" required>
        <HrSearchableSelect
          options={employees}
          value={form.authority}
          onChange={(opt) => setForm((prev) => ({ ...prev, authority: opt?.value || null }))}
          placeholder="Select Certifying Authority"
        />
      </Field>
      {DRAFT_FIELDS.map(([name, label]) => (
        <FileInput key={name} name={name} label={label} required onChange={setFile} />
      ))}
      <p className="text-muted">Only PDF, ZIP files are allowed.</p>
      <Remarks value={form.remarks} onChange={(remarks) => setForm((prev) => ({ ...prev, remarks }))} />
      <DynamicButton label="SUBMIT" onClick={submit} className="btn fw-bold btn-primary mb-4" />
    </Popup>
  );
};

/** Certifying Authority: accept, approve or reject the vendor's documents */
const ReviewPopup = ({ poNo, token, thread, onClose, onSaved }) => {
  const [status, setStatus] = useState("");
  const [remarks, setRemarks] = useState("");

  const submit = async () => {
    if (!status) return toast.warn("Please choose an action.");
    if (status === "REJECTED" && !remarks.trim()) return toast.warn("Please enter remarks.");
    const res = await apiCallBack("POST", "po/wcc/review", { purchasing_doc_no: poNo, reference_no: thread.reference_no, status, remarks: remarks.trim() }, token);
    if (!res?.status) return toast.error(res?.message || "Failed");
    toast.success(res.message);
    onSaved();
  };

  return (
    <Popup title="Review Documents" onClose={onClose}>
      <p className="text-muted">{thread.reference_no}</p>
      <Field label="Action" required>
        <select className="form-select" aria-label="Action" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Select</option>
          {AUTHORITY_ACTIONS[thread.status].map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </Field>
      <Remarks value={remarks} onChange={setRemarks} required={status === "REJECTED"} />
      <DynamicButton label="SUBMIT" onClick={submit} className="btn fw-bold btn-primary mb-4" />
    </Popup>
  );
};

/** Certifying Authority: approved WCC, when it cannot be created in SAP */
const ApprovedPopup = ({ poNo, token, thread, onClose, onSaved }) => {
  const [files, setFiles] = useState({});
  const [remarks, setRemarks] = useState("");
  const setFile = (name, file) => setFiles((prev) => ({ ...prev, [name]: file }));

  const submit = async () => {
    if (!files.approved_wcc) return toast.warn("Please upload the approved WCC.");
    if (!Object.values(files).filter(Boolean).every(isAllowedFile)) return toast.warn("Only PDF, ZIP files are allowed.");
    const res = await apiCallBack("POST", "po/wcc/submitApprovedWcc", buildFormData(poNo, { reference_no: thread.reference_no, remarks: remarks.trim() }, files), token);
    if (!res?.status) return toast.error(res?.message || "Failed");
    toast.success(res.message);
    onSaved();
  };

  return (
    <Popup title="Upload Approved WCC" onClose={onClose}>
      <p className="text-muted">{thread.reference_no}</p>
      <p className="text-muted">Use this only when the WCC cannot be created in SAP.</p>
      <FileInput name="approved_wcc" label="Approved WCC" required onChange={setFile} />
      <FileInput name="approved_growth_of_work" label="Approved Growth of Work" onChange={setFile} />
      <p className="text-muted">Only PDF, ZIP files are allowed.</p>
      <Remarks value={remarks} onChange={setRemarks} />
      <DynamicButton label="SUBMIT" onClick={submit} className="btn fw-bold btn-primary mb-4" />
    </Popup>
  );
};

const POPUPS = { draft: DraftPopup, review: ReviewPopup, approved: ApprovedPopup };

/** Service PO: work completion documents of the vendor and the Certifying Authority, and the GRNs received from SAP */
const WorkCompletionDocuments = ({ poNo }) => {
  const { user, token } = useSelector((state) => state.auth);
  const [data, setData] = useState(null);
  const [grns, setGrns] = useState([]);
  const [popup, setPopup] = useState(null); // { type, thread }
  const isVendor = Number(user?.user_type) === USER_VENDOR;

  const load = useCallback(async () => {
    if (!poNo || !token) return;
    const [docs, grnRes] = await Promise.all([
      apiCallBack("GET", `po/wcc/documents?poNo=${poNo}`, null, token),
      apiCallBack("GET", `po/btn/grns?poNo=${poNo}`, null, token),
    ]);
    if (!docs?.status) toast.error(docs?.message || "Failed to load the work completion documents.");
    setData(docs?.status ? docs.data : { threads: [], is_service_po: false });
    setGrns(grnRes?.status && Array.isArray(grnRes.data) ? grnRes.data : []);
  }, [poNo, token]);

  useEffect(() => {
    load();
  }, [load]);

  // Material PO: nothing to submit here
  if (data && !data.is_service_po && !data.threads.length) return null;

  const threadButtons = (thread) => {
    if (isVendor) return thread.status === "REJECTED" ? [["draft", "Submit Again"]] : [];
    if (String(thread.certifying_authority) !== String(user?.vendor_code)) return [];
    if (AUTHORITY_ACTIONS[thread.status]) return [["review", "Review"]];
    return ["APPROVED", "WCC_UPLOADED"].includes(thread.status) ? [["approved", "Upload Approved WCC"]] : [];
  };
  const ActivePopup = popup && POPUPS[popup.type];

  return (
    <>
      <div className="card shadow-sm border-0 mb-3">
        <div className="card-header bg-white py-3 border-bottom d-flex align-items-center justify-content-between flex-wrap gap-2">
          <h5 className="card-title mb-0 fw-bold text-dark">Work Completion Documents</h5>
          {isVendor && data?.is_service_po && (
            <button type="button" className="btn btn-primary btn-sm fw-semibold" onClick={() => setPopup({ type: "draft" })}>
              Submit Draft WCC Documents
            </button>
          )}
        </div>
        <div className="card-body p-3">
          <div className="table-responsive">
            <table className="table table-striped table-bordered align-middle mb-0 small">
              <thead className="table-light">
                <tr className="text-nowrap">
                  <th>Date</th>
                  <th>Status</th>
                  <th>Work Starting Date</th>
                  <th>Work Completion Date</th>
                  <th>Documents</th>
                  <th>Remarks</th>
                  <th>Action By</th>
                </tr>
              </thead>
              <tbody>
                {!data ? (
                  <tr>
                    <td colSpan={7}>
                      <SkeletonLoader col={7} row={3} />
                    </td>
                  </tr>
                ) : !data.threads.length ? (
                  <tr>
                    <td colSpan={7} className="text-center py-4 text-muted">
                      No work completion documents yet.
                    </td>
                  </tr>
                ) : (
                  data.threads.map((thread) => (
                    <Fragment key={thread.reference_no}>
                      <tr className="bg_grey">
                        <td colSpan={7}>
                          <div className="d-flex align-items-center justify-content-between flex-wrap gap-2">
                            <span>
                              <b>{thread.reference_no}</b>
                              <span className="mx-2">|</span>
                              <span>Certifying Authority</span>: {thread.certifying_authority_name || "--"} ({thread.certifying_authority})
                            </span>
                            <span>
                              {threadButtons(thread).map(([type, label]) => (
                                <button key={type} type="button" className="btn btn-sm btn-primary fw-semibold" onClick={() => setPopup({ type, thread })}>
                                  {label}
                                </button>
                              ))}
                            </span>
                          </div>
                        </td>
                      </tr>
                      {thread.actions.map((a) => (
                        <tr key={a.sync_id}>
                          <td className="text-nowrap">{formatDate(Number(a.created_at))}</td>
                          <td>
                            <span className={`badge ${STATUS[a.status]?.[1] || "bg-secondary"}`}>{STATUS[a.status]?.[0] || a.status}</span>
                          </td>
                          <td>{a.work_start_date ? formatDate(a.work_start_date) : "--"}</td>
                          <td>{a.work_completion_date ? formatDate(a.work_completion_date) : "--"}</td>
                          <td>
                            {FILE_COLUMNS.filter(([col]) => a[col]).map(([col, label]) => (
                              <div key={col}>
                                <a href={formatFilePath(a[col])} target="_blank" rel="noreferrer">
                                  {label}
                                </a>
                              </div>
                            ))}
                            {!FILE_COLUMNS.some(([col]) => a[col]) && "--"}
                          </td>
                          <td style={{ whiteSpace: "pre-wrap" }}>{a.remarks || "--"}</td>
                          <td>
                            {a.created_by_name || "--"} ({a.created_by_id})
                          </td>
                        </tr>
                      ))}
                    </Fragment>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="card shadow-sm border-0 mb-3">
        <div className="card-header bg-white py-3 border-bottom">
          <h5 className="card-title mb-0 fw-bold text-dark">GRNs from SAP (against SES)</h5>
        </div>
        <div className="card-body p-3">
          <div className="table-responsive">
            <table className="table table-striped table-bordered align-middle mb-0 small">
              <thead className="table-light">
                <tr>
                  <th>GRN No</th>
                  <th>GRN Date</th>
                  <th>Quantity</th>
                  <th>Value</th>
                  <th>BTN Number</th>
                </tr>
              </thead>
              <tbody>
                {grns.length ? (
                  grns.map((g) => (
                    <tr key={g.grn_no}>
                      <td>{g.grn_no}</td>
                      <td>{g.grn_date ? formatDate(g.grn_date) : "--"}</td>
                      <td>{g.quantity}</td>
                      <td>{g.value}</td>
                      <td>{g.billed_btn || <span>Not billed</span>}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={5} className="text-center py-4 text-muted">
                      No GRN received from SAP yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {ActivePopup && (
        <ActivePopup
          poNo={poNo}
          token={token}
          thread={popup.thread}
          onClose={() => setPopup(null)}
          onSaved={() => {
            setPopup(null);
            load();
          }}
        />
      )}
    </>
  );
};

export default WorkCompletionDocuments;
