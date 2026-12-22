import React, { useEffect, useState } from "react";
import { useSelector } from "react-redux";
import { toast } from "react-toastify";
import { apiCallBack } from "../utils/fetchAPIs";
import { amountOnly } from "../utils/smallFun";
import { clrLegend } from "../utils/clrLegend";
import { formatFilePath } from "../utils/getDateTimeNow";
import SkeletonLoader from "../loader/SkeletonLoader";
import DynamicButton from "../Helpers/DynamicButton";
import { DEPT_FI, USER_VENDOR } from "../constants/userConstants";
import { APPROVED, BG_EXTENSION, BG_RELEASE, FORWARD_TO_FINANCE, REJECTED, SUBMITTED } from "../constants/BGconstants";

const EMPTY_REQUEST = { sdbg_reference_no: "", validity_date: "", claim_date: "", bg_date: "", bg_amount: "", bank_gu_no: "", reason: "", bg_filename: "", bg_file_path: "" };

const TYPE_LABEL = { [BG_EXTENSION]: "Extended BG", [BG_RELEASE]: "BG Release" };

// Actions per role and request type (Extension: DO only forwards; Release: DO forwards or rejects)
const ACTIONS = {
  DO: {
    [BG_EXTENSION]: [{ value: FORWARD_TO_FINANCE, label: "Forward to Finance" }],
    [BG_RELEASE]: [
      { value: FORWARD_TO_FINANCE, label: "Forward to Finance" },
      { value: REJECTED, label: "Reject" },
    ],
  },
  FI: {
    [BG_EXTENSION]: [
      { value: APPROVED, label: "Accept Extended BG" },
      { value: REJECTED, label: "Reject" },
    ],
    [BG_RELEASE]: [
      { value: APPROVED, label: "Release BG" },
      { value: REJECTED, label: "Reject" },
    ],
  },
};

const toDateText = (value) => {
  if (!value) return "";
  const date = new Date(value);
  return isNaN(date.getTime()) ? "" : date.toLocaleDateString("en-GB");
};
const epochSecText = (value) => (value && value !== "0" ? toDateText(Number(value) * 1000) : "");
const localDay = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

/**
 * BG extension / release requests.
 * With poNo: the requests of one PO and one actionType (tabs of the PO's BG page); the vendor can raise one
 * against an accepted BG of acceptedBgs. Without poNo: the user's pending inbox (DO / Finance).
 */
const BGRequests = ({ poNo, actionType, acceptedBgs = [], isDO = false }) => {
  const { token, user } = useSelector((state) => state.auth);
  const isFinance = user?.department_id === DEPT_FI;
  const isVendor = user?.user_type === USER_VENDOR;
  const role = isFinance ? "FI" : "DO";

  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [actionRow, setActionRow] = useState(null);
  const [actionDetails, setActionDetails] = useState(null);
  const [selectedAction, setSelectedAction] = useState("");
  const [remarks, setRemarks] = useState("");
  const [isRequestPopup, setIsRequestPopup] = useState(false);
  const [request, setRequest] = useState(EMPTY_REQUEST);
  const [isUploading, setIsUploading] = useState(false);

  const fetchRows = async () => {
    setLoading(true);
    const params = poNo ? `?purchasing_doc_no=${encodeURIComponent(poNo)}&action_type=${actionType}` : "";
    const res = await apiCallBack("GET", `bg-extension${params}`, null, token);
    setRows(res?.status ? res.data || [] : []);
    setLoading(false);
  };

  useEffect(() => {
    if (token) fetchRows();
  }, [token, poNo, actionType]);

  const canAct = (row) => (isFinance ? row.status === FORWARD_TO_FINANCE : !isVendor && (!poNo || isDO) && row.status === SUBMITTED);

  const openAction = async (row) => {
    setActionRow(row);
    setSelectedAction("");
    setRemarks("");
    setActionDetails(null);
    // Warranty period / PO closure from SAP, for cross-verification before a release
    const res = await apiCallBack("GET", `bg-extension/${row.reference_no}`, null, token);
    if (res?.status) setActionDetails(res?.data?.[0] || null);
  };

  const submitAction = async () => {
    if (!selectedAction || !remarks.trim()) {
      return toast.warning("Please select an action and enter remarks.");
    }
    const res = isFinance
      ? await apiCallBack("POST", "bg-extension/fi", { reference_no: actionRow.reference_no, fi_status: selectedAction, remarks }, token)
      : await apiCallBack("POST", "bg-extension/do", { reference_no: actionRow.reference_no, status: selectedAction, remarks }, token);
    if (res?.status) {
      toast.success(res.message || "Success");
      setActionRow(null);
      fetchRows();
    } else {
      toast.warning(res?.message || "An error occurred");
    }
  };

  const uploadRevisedBg = async (file) => {
    if (!file) return;
    setIsUploading(true);
    const form = new FormData();
    form.append("type", "BGX");
    form.append("ref", user?.vendor_code || "vendor");
    form.append("file", file);
    const res = await apiCallBack("POST", "upload/fileStream", form, token);
    if (res?.data?.filePath) {
      setRequest((prev) => ({ ...prev, bg_filename: res.data.fileName, bg_file_path: res.data.filePath }));
      toast.success("File uploaded successfully!");
    } else {
      toast.warning("Failed to upload file. Please try again.");
    }
    setIsUploading(false);
  };

  const isExtension = actionType === BG_EXTENSION;
  const today = localDay(new Date());

  const requestError = () => {
    if (!request.sdbg_reference_no) return "Please select the BG.";
    if (!request.reason.trim()) return "Please provide a reason.";
    if (!isExtension) return "";
    if (!request.validity_date || !request.claim_date) return "Please provide the new BG Validity Date and Claim Date.";
    if (request.validity_date < today) return "BG Validity Date cannot be a past date.";
    if (request.claim_date < today) return "Claim Date cannot be a past date.";
    if (request.claim_date < request.validity_date) return "Claim Date cannot be earlier than the BG Validity Date.";
    if (!request.bg_filename) return "Please upload the revised BG document issued by the bank.";
    return "";
  };

  const submitRequest = async () => {
    if (requestError()) return toast.warn(requestError());
    const bg = acceptedBgs.find((b) => b.reference_no === request.sdbg_reference_no);
    const payload = {
      ...Object.fromEntries(Object.entries(request).filter(([, v]) => v !== "")),
      file_no: bg?.bg_file_no || undefined,
      purchasing_doc_no: poNo,
      action_type: actionType,
    };
    const res = await apiCallBack("POST", "bg-extension", payload, token);
    if (res?.status) {
      toast.success(res?.message || "Request submitted successfully");
      setIsRequestPopup(false);
      setRequest(EMPTY_REQUEST);
      fetchRows();
    } else {
      toast.error(res?.message || "Failed to submit request");
    }
  };

  const showType = !actionType;
  const colCount = 10 + (poNo ? 0 : 1) + (showType ? 1 : 0);

  return (
    <>
      {poNo && isVendor && (
        <div className="screen_header mb-3">
          <button className="btn btn-sm fw-bold btn-primary" onClick={() => (acceptedBgs.length ? setIsRequestPopup(true) : toast.warn("No accepted BG on this PO yet."))}>
            {isExtension ? "SUBMIT EXTENDED BG" : "REQUEST BG RELEASE"}
          </button>
        </div>
      )}
      <div className="table-responsive">
        <table className="table table-striped table-bordered table_height">
          <thead>
            <tr className="border-0">
              {!poNo && <th>PO No</th>}
              <th>Request Ref No</th>
              <th>Against BG (Ref No / BG No)</th>
              {showType && <th>Request Type</th>}
              <th>New Validity Date</th>
              <th>New Claim Date</th>
              <th>Reason</th>
              <th>Remarks</th>
              <th>Revised BG</th>
              <th>Requested On</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={colCount}>
                  <SkeletonLoader />
                </td>
              </tr>
            ) : rows.length ? (
              rows.map((row) => (
                <tr key={row.reference_no}>
                  {!poNo && <td>{row.purchasing_doc_no}</td>}
                  <td>{row.reference_no}</td>
                  <td>
                    {row.sdbg_reference_no}
                    {row.original_bg_no ? ` / ${row.original_bg_no}` : ""}
                  </td>
                  {showType && <td>{TYPE_LABEL[row.action_type] || row.action_type}</td>}
                  <td>{toDateText(row.validity_date)}</td>
                  <td>{toDateText(row.claim_date)}</td>
                  <td>{row.reason}</td>
                  <td>{row.remarks !== row.reason ? row.remarks : ""}</td>
                  <td>
                    {row.bg_file_path && (
                      <a href={formatFilePath(row.bg_file_path)} target="_blank" rel="noreferrer">
                        Check File
                      </a>
                    )}
                  </td>
                  <td>{row.created_at ? toDateText(Number(row.created_at)) : ""}</td>
                  <td className={`${clrLegend(row.status === APPROVED && row.action_type === BG_RELEASE ? "RELEASED" : row.status)} bold`}>
                    {row.status === APPROVED ? (row.action_type === BG_RELEASE ? "RELEASED" : "EXTENSION ACCEPTED") : row.status}
                  </td>
                  <td>{canAct(row) && <DynamicButton label="ACTION" onClick={() => openAction(row)} className="btn-primary btn-sm" />}</td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={colCount} className="text-center">
                  {poNo ? "No requests yet." : "No pending requests."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {actionRow && (
        <div className="popup active">
          <div className="card card-xxl-stretch mb-5 mb-xxl-8">
            <div className="card-header border-0 pt-5">
              <h3 className="card-title align-items-start flex-column">
                <span className="card-label fw-bold fs-3 mb-1">{isFinance ? "Finance Action" : "Dealing Officer Action"}</span>
                <span className="text-muted fs-7">
                  {TYPE_LABEL[actionRow.action_type]}: {actionRow.reference_no}
                </span>
              </h3>
              <button className="btn fw-bold btn-danger" onClick={() => setActionRow(null)} aria-label="Close Popup">
                Close
              </button>
            </div>
            <form>
              <div className="row">
                {actionRow.action_type === BG_RELEASE && (
                  <div className="col-12">
                    <div className="mb-3 p-2 border rounded">
                      <b>Release cross-verification (from SAP)</b>
                      <div>Warranty Expiry Date: {epochSecText(actionDetails?.warranty_expiry_date) || "Not available"}</div>
                      <div>
                        PO Closed in SAP:{" "}
                        {actionDetails?.po_closed === true
                          ? `Yes${actionDetails?.po_closed_date ? ` (${epochSecText(actionDetails.po_closed_date)})` : ""}`
                          : actionDetails?.po_closed === false
                          ? "No"
                          : "Not available"}
                      </div>
                      {actionDetails?.warranty_expiry_date && Number(actionDetails.warranty_expiry_date) * 1000 > Date.now() && (
                        <small className="text-warning d-block">⚠ Warranty period has not ended yet.</small>
                      )}
                    </div>
                  </div>
                )}
                <div className="col-12">
                  <div className="mb-3">
                    <label className="form-label">
                      Action <span className="star">*</span>
                    </label>
                    <select className="form-select" value={selectedAction} onChange={(e) => setSelectedAction(e.target.value)}>
                      <option value="">Select Action</option>
                      {(ACTIONS[role][actionRow.action_type] || []).map((a) => (
                        <option key={a.value} value={a.value}>
                          {a.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="col-12">
                  <div className="mb-3">
                    <label className="form-label">
                      Remarks {selectedAction === REJECTED ? "(reason for rejection)" : ""} <span className="star">*</span>
                    </label>
                    <textarea value={remarks} onChange={(e) => setRemarks(e.target.value)} className="form-control" aria-label="Remarks" rows="3" />
                  </div>
                </div>
                <div className="col-12">
                  <div className="mb-3">
                    <DynamicButton label="submit" onClick={submitAction} className="btn-primary" />
                  </div>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {isRequestPopup && (
        <div className="popup active">
          <div className="card card-xxl-stretch mb-5 mb-xxl-8">
            <div className="card-header border-0 pt-5">
              <h3 className="card-title align-items-start flex-column">
                <span className="card-label fw-bold fs-3 mb-1">{isExtension ? "Submit Extended BG" : "Request BG Release"}</span>
              </h3>
              <button className="btn fw-bold btn-danger" onClick={() => setIsRequestPopup(false)}>
                Close
              </button>
            </div>
            <form>
              <div className="row">
                <div className="col-12">
                  <div className="mb-3">
                    <label className="form-label">
                      Against BG <span className="mandatorystart">*</span>
                    </label>
                    <select className="form-select" value={request.sdbg_reference_no} onChange={(e) => setRequest((prev) => ({ ...prev, sdbg_reference_no: e.target.value }))}>
                      <option value="">Select BG</option>
                      {acceptedBgs.map((b) => (
                        <option key={b.reference_no} value={b.reference_no}>
                          {b.reference_no} {b.bg_no ? `(BG No: ${b.bg_no})` : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                {isExtension && (
                  <>
                    <div className="col-md-6 col-12">
                      <div className="mb-3">
                        <label className="form-label">
                          New BG Validity Date <span className="mandatorystart">*</span>
                        </label>
                        <input
                          type="date"
                          className="form-control"
                          min={today}
                          value={request.validity_date}
                          onChange={(e) => setRequest((prev) => ({ ...prev, validity_date: e.target.value }))}
                        />
                      </div>
                    </div>
                    <div className="col-md-6 col-12">
                      <div className="mb-3">
                        <label className="form-label">
                          New Claim Date <span className="mandatorystart">*</span>
                        </label>
                        <input
                          type="date"
                          className="form-control"
                          min={request.validity_date > today ? request.validity_date : today}
                          value={request.claim_date}
                          onChange={(e) => setRequest((prev) => ({ ...prev, claim_date: e.target.value }))}
                        />
                      </div>
                    </div>
                    <div className="col-md-6 col-12">
                      <div className="mb-3">
                        <label className="form-label">Revised BG Date (if changed)</label>
                        <input type="date" className="form-control" value={request.bg_date} onChange={(e) => setRequest((prev) => ({ ...prev, bg_date: e.target.value }))} />
                      </div>
                    </div>
                    <div className="col-md-6 col-12">
                      <div className="mb-3">
                        <label className="form-label">Revised BG Amount (if changed)</label>
                        <input
                          type="text"
                          className="form-control"
                          inputMode="decimal"
                          value={request.bg_amount}
                          onChange={(e) => setRequest((prev) => ({ ...prev, bg_amount: amountOnly(e.target.value) }))}
                        />
                      </div>
                    </div>
                    <div className="col-md-6 col-12">
                      <div className="mb-3">
                        <label className="form-label">Revised BG Number (if changed)</label>
                        <input type="text" className="form-control" value={request.bank_gu_no} onChange={(e) => setRequest((prev) => ({ ...prev, bank_gu_no: e.target.value }))} />
                      </div>
                    </div>
                    <div className="col-md-6 col-12">
                      <div className="mb-3">
                        <label className="form-label">
                          Revised BG Document from Bank <span className="mandatorystart">*</span>
                        </label>
                        <input type="file" className="form-control" accept=".pdf" onChange={(e) => uploadRevisedBg(e.target.files[0])} />
                        {isUploading ? <small>Uploading...</small> : request.bg_filename && <small>Uploaded: {request.bg_filename}</small>}
                      </div>
                    </div>
                  </>
                )}
                <div className="col-12">
                  <div className="mb-3">
                    <label className="form-label">
                      Reason / Remarks <span className="mandatorystart">*</span>
                    </label>
                    <textarea className="form-control" rows="3" value={request.reason} onChange={(e) => setRequest((prev) => ({ ...prev, reason: e.target.value }))} />
                  </div>
                </div>
                <div className="col-12">
                  <div className="mb-3">
                    <DynamicButton label="SUBMIT" onClick={submitRequest} className="btn fw-bold btn-primary" disabled={isUploading} />
                  </div>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};

export default BGRequests;
