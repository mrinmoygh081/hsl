import React, { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { toast } from "react-toastify";
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";
import Footer from "../components/Footer";
import SideBar from "../components/SideBar";
import Header from "../components/Header";
import SkeletonLoader from "../loader/SkeletonLoader";
import DynamicButton from "../Helpers/DynamicButton";
import { apiCallBack } from "../utils/fetchAPIs";
import { formatDate, formatFilePath } from "../utils/getDateTimeNow";
import { DEPT_RIC, USER_VENDOR } from "../constants/userConstants";
import {
  JRI_COMPLETED,
  JRI_DOC_REQUEST,
  JRI_SCHEDULED,
  JRI_VENDOR_REPLY,
} from "../constants/dispatchConstants";
import { doHandler } from "../redux/slices/poSlice";
import { groupedByRefNo } from "../utils/groupedByReq";

// Helper: Format Date to YYYY-MM-DD
const toYmd = (d) => {
  if (!d) return "";
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

// File validation: PDF, ZIP, JPG, JPEG, PNG allowed
const ALLOWED_EXTENSIONS = [".pdf", ".zip", ".jpg", ".jpeg", ".png"];
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB

const validateFile = (file) => {
  if (!file) return { valid: false, error: "Please select a file." };
  const ext = "." + file.name.split(".").pop().toLowerCase();
  if (!ALLOWED_EXTENSIONS.includes(ext)) {
    return {
      valid: false,
      error: `Invalid file format (${ext}). Allowed formats: ${ALLOWED_EXTENSIONS.join(", ")}`,
    };
  }
  if (file.size > MAX_FILE_SIZE) {
    return {
      valid: false,
      error: `File size exceeds 10MB limit (${(file.size / (1024 * 1024)).toFixed(1)}MB).`,
    };
  }
  return { valid: true };
};

// Friendly Action Label
const getActionLabel = (actionType) => {
  switch (actionType) {
    case JRI_SCHEDULED:
      return "JRI INTIMATED";
    case JRI_DOC_REQUEST:
      return "DOCUMENT REQUEST";
    case JRI_VENDOR_REPLY:
      return "VENDOR DOCUMENTS";
    case JRI_COMPLETED:
      return "JRI COMPLETED";
    default:
      return actionType || "--";
  }
};

// To-Be 6.10: JRI Intimation
// Inspection Department (Dept ID: 16 / RIC) & DO send request to Vendor.
// Vendor receives request and replies with File (ZIP allowed) and Remarks.
const JriIntimation = () => {
  const { id } = useParams();
  const dispatch = useDispatch();
  const { user, token } = useSelector((state) => state.auth);
  const { isDO: isDOFromStore } = useSelector((state) => state.selectedPO || {});
  const [poIsDO, setPoIsDO] = useState(false);

  // Role Checks:
  // Vendor: user_type = 1 / USER_VENDOR
  // Inspection Dept: department_id = 16 / DEPT_RIC
  // DO: isDO from store / po details / department_id = 17
  const isVendor =
    Number(user?.user_type) === USER_VENDOR || user?.user_type === 1 || user?.user_type === "1";
  const isInspection =
    !isVendor &&
    (Number(user?.department_id) === 16 ||
      Number(user?.department_id) === DEPT_RIC ||
      user?.department_id === 16 ||
      user?.department_id === "16");
  const isDO =
    !isVendor &&
    (Boolean(isDOFromStore) || Boolean(poIsDO) || Number(user?.department_id) === 17);
  const isStaff = isInspection || isDO; // Inspection Dept OR DO

  const [rows, setRows] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  // Inspection / DO Modal state (Schedule Date, File, Supporting Doc, Remarks)
  const [isOpen, setIsOpen] = useState(false);
  const [form, setForm] = useState({
    remarks: "",
    jri_date: null,
  });
  const fileRef = useRef(null);
  const supportingFileRef = useRef(null);

  // Vendor Reply Modal state (File, Remarks)
  const [isVendorOpen, setIsVendorOpen] = useState(false);
  const [vendorForm, setVendorForm] = useState({
    reference_no: "",
    remarks: "",
  });
  const vendorFileRef = useRef(null);

  // Fetch JRI Details & PO Details for accurate DO role
  const getData = async () => {
    setIsLoading(true);
    try {
      const [listRes, poRes] = await Promise.all([
        apiCallBack("GET", `po/jri/list?poNo=${id}`, null, token),
        apiCallBack("GET", `po/details?id=${id}`, null, token),
      ]);
      setRows(listRes?.status && Array.isArray(listRes.data) ? listRes.data : []);
      if (poRes?.status && poRes?.data?.[0]?.isDO !== undefined) {
        const isDOVal = Boolean(poRes.data[0].isDO);
        setPoIsDO(isDOVal);
        dispatch(doHandler(isDOVal));
      }
    } catch (error) {
      console.error("Error fetching JRI data:", error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (id && token) getData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, token]);

  // Group data by reference_no
  const groupedData = useMemo(() => groupedByRefNo(rows), [rows]);

  // Open threads (latest action not JRI COMPLETED)
  const latestByRef = rows.reduce(
    (acc, r) => (acc[r.reference_no] ? acc : { ...acc, [r.reference_no]: r }),
    {}
  );
  const openRefs = Object.values(latestByRef)
    .filter((r) => r.action_type !== JRI_COMPLETED)
    .map((r) => r.reference_no);

  // Submit handler for Inspection Department / DO
  const handleStaffSubmit = async () => {
    const { remarks, jri_date } = form;

    // 1. Validation for Schedule Date (Back date allowed)
    if (!jri_date) {
      return toast.warn("Please select the JRI Schedule Date.");
    }

    const reportFile = fileRef.current?.files?.[0];
    const supportingFile = supportingFileRef.current?.files?.[0];

    // File validation
    if (reportFile) {
      const reportVal = validateFile(reportFile);
      if (!reportVal.valid) return toast.warn(reportVal.error);
    }

    if (supportingFile) {
      const suppVal = validateFile(supportingFile);
      if (!suppVal.valid) return toast.warn(suppVal.error);
    }

    if (remarks && remarks.length > 500) {
      return toast.warn("Remarks cannot exceed 500 characters.");
    }

    // Direct multipart FormData submission
    const fd = new FormData();
    fd.append("purchasing_doc_no", id); // must precede files
    fd.append("action_type", JRI_SCHEDULED);
    if (jri_date) fd.append("jri_date", toYmd(jri_date));
    if (remarks) fd.append("remarks", remarks.trim());
    if (reportFile) fd.append("file", reportFile);
    if (supportingFile) fd.append("supporting_file", supportingFile);

    const res = await apiCallBack("POST", "po/jri/jriSubmit", fd, token);
    if (res?.status) {
      toast.success(res.message || "Submitted successfully!");
      setIsOpen(false);
      setForm({ remarks: "", jri_date: null });
      if (fileRef.current) fileRef.current.value = null;
      if (supportingFileRef.current) supportingFileRef.current.value = null;
      getData();
    } else {
      toast.error(res?.message || "Failed");
    }
  };

  // Submit handler for Vendor
  const handleVendorSubmit = async () => {
    const { reference_no, remarks } = vendorForm;
    const vendorFile = vendorFileRef.current?.files?.[0];

    const targetRef = reference_no || openRefs[0];
    if (!targetRef) {
      return toast.warn("Please choose the JRI request reference you are replying to.");
    }

    if (!vendorFile) {
      return toast.warn("Please upload the requested document (PDF, JPEG, or ZIP).");
    }

    const fileVal = validateFile(vendorFile);
    if (!fileVal.valid) {
      return toast.warn(fileVal.error);
    }

    if (!remarks.trim()) {
      return toast.warn("Please enter remarks.");
    }

    if (remarks.length > 500) {
      return toast.warn("Remarks cannot exceed 500 characters.");
    }

    const fd = new FormData();
    fd.append("purchasing_doc_no", id); // must precede files
    fd.append("action_type", JRI_VENDOR_REPLY); // "VENDOR DOCUMENTS"
    fd.append("reference_no", targetRef);
    fd.append("remarks", remarks.trim());
    fd.append("file", vendorFile);

    const res = await apiCallBack("POST", "po/jri/jriSubmit", fd, token);
    if (res?.status) {
      toast.success(res.message || "Vendor documents submitted successfully!");
      setIsVendorOpen(false);
      setVendorForm({ reference_no: "", remarks: "" });
      if (vendorFileRef.current) vendorFileRef.current.value = null;
      getData();
    } else {
      toast.error(res?.message || "Failed");
    }
  };

  return (
    <>
      <div className="d-flex flex-column flex-root">
        <div className="page d-flex flex-row flex-column-fluid">
          <SideBar />
          <div className="wrapper d-flex flex-column flex-row-fluid">
            <Header title={"JRI Intimation"} id={id} />
            <div className="content d-flex flex-column flex-column-fluid">
              <div className="post d-flex flex-column-fluid">
                <div className="container">
                  <div className="row g-5 g-xl-8">
                    <div className="col-12">
                      <div className="screen_header">
                        {/* Only Inspection Department / DO sees ACTION button in header */}
                        {isStaff && (
                          <button
                            className="btn fw-bold btn-primary"
                            onClick={() => {
                              setForm({
                                remarks: "",
                                jri_date: null,
                              });
                              if (fileRef.current) fileRef.current.value = null;
                              if (supportingFileRef.current) supportingFileRef.current.value = null;
                              setIsOpen(true);
                            }}
                          >
                            ACTION
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="col-12">
                      <div className="card-body p-3">
                        <div className="table-responsive">
                          <table className="table table-striped table-bordered table_height">
                            <thead>
                              <tr className="border-0">
                                <th>DateTime</th>
                                <th>Action</th>
                                <th>JRI Schedule Date</th>
                                <th>File</th>
                                <th>Supporting Document</th>
                                <th>Remarks</th>
                                <th>Action By</th>
                                {isVendor && <th>Action</th>}
                              </tr>
                            </thead>
                            <tbody>
                              {isLoading ? (
                                <tr>
                                  <td colSpan={isVendor ? 8 : 7}>
                                    <SkeletonLoader col={isVendor ? 8 : 7} row={4} />
                                  </td>
                                </tr>
                              ) : !Object.keys(groupedData).length ? (
                                <tr>
                                  <td colSpan={isVendor ? 8 : 7} className="text-center">
                                    No JRI intimation yet.
                                  </td>
                                </tr>
                              ) : (
                                Object.keys(groupedData).map((refNo, idx) => {
                                  const items = groupedData[refNo] || [];
                                  const isOpenRef = openRefs.includes(refNo);
                                  return (
                                    <React.Fragment key={refNo || idx}>
                                      {/* Group Header Row by Reference No */}
                                      <tr className="table-light" style={{ backgroundColor: "#f2f4f8" }}>
                                        <td colSpan={7}>
                                          <b>{refNo}</b>
                                        </td>
                                        {isVendor && (
                                          <td className="text-center">
                                            {isOpenRef && (
                                              <button
                                                className="btn btn-sm btn-primary fw-bold"
                                                onClick={() => {
                                                  setVendorForm({
                                                    reference_no: refNo,
                                                    remarks: "",
                                                  });
                                                  if (vendorFileRef.current) {
                                                    vendorFileRef.current.value = null;
                                                  }
                                                  setIsVendorOpen(true);
                                                }}
                                              >
                                                ACTION
                                              </button>
                                            )}
                                          </td>
                                        )}
                                      </tr>

                                      {/* Details rows under this Reference No */}
                                      {items.map((r, itemIdx) => (
                                        <tr key={r.id || itemIdx}>
                                          <td>{formatDate(r.created_at)}</td>
                                          <td className="fw-bold">
                                            {getActionLabel(r.action_type)}
                                          </td>
                                          <td>{r.jri_date ? formatDate(r.jri_date) : "--"}</td>
                                          <td>
                                            {r.file_path ? (
                                              <a
                                                href={formatFilePath(r.file_path)}
                                                target="_blank"
                                                rel="noreferrer"
                                              >
                                                View File
                                              </a>
                                            ) : (
                                              "--"
                                            )}
                                          </td>
                                          <td>
                                            {r.supporting_file_path ? (
                                              <a
                                                href={formatFilePath(r.supporting_file_path)}
                                                target="_blank"
                                                rel="noreferrer"
                                              >
                                                View File
                                              </a>
                                            ) : (
                                              "--"
                                            )}
                                          </td>
                                          <td>{r.remarks || "--"}</td>
                                          <td>
                                            {r.updated_by} ({r.created_by_id})
                                          </td>
                                          {isVendor && <td></td>}
                                        </tr>
                                      ))}
                                    </React.Fragment>
                                  );
                                })
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <Footer />
          </div>
        </div>
      </div>

      {/* Standard Popup Modal: Inspection Department & DO */}
      {isStaff && (
        <div className={isOpen ? "popup active" : "popup"}>
          <div className="card card-xxl-stretch mb-5 mb-xxl-8" style={{ border: "none" }}>
            <div className="card-header border-0 pt-5 pb-3">
              <h3 className="card-title align-items-start flex-column">
                <span className="card-label fw-bold fs-3 mb-1">
                  JRI - Take Action (Inspection / DO)
                </span>
              </h3>
              <button className="btn fw-bold btn-danger" onClick={() => setIsOpen(false)}>
                Close
              </button>
            </div>

            <form onSubmit={(e) => e.preventDefault()}>
              <div className="row" style={{ overflowX: "hidden" }}>
                {/* JRI Schedule Date (Mandatory, back date allowed) */}
                <div className="col-12">
                  <div className="mb-3">
                    <label className="form-label">
                      JRI Schedule Date <span className="mandatorystart">*</span>
                    </label>
                    <DatePicker
                      selected={form.jri_date}
                      onChange={(d) => setForm({ ...form, jri_date: d })}
                      dateFormat="dd/MM/yyyy"
                      className="form-control"
                      wrapperClassName="d-block w-100"
                      placeholderText="Select JRI Schedule Date"
                    />
                  </div>
                </div>

                {/* File: Report / Document (ZIP, PDF, JPG, JPEG allowed) */}
                <div className="col-12">
                  <div className="mb-3">
                    <label className="form-label">
                      File (PDF, JPEG, or ZIP)
                    </label>
                    <input
                      type="file"
                      className="form-control"
                      accept=".pdf,.zip,.jpg,.jpeg,.png"
                      ref={fileRef}
                    />
                  </div>
                </div>

                {/* Supporting Document (ZIP, PDF, JPG, JPEG allowed) */}
                <div className="col-12">
                  <div className="mb-3">
                    <label className="form-label">Supporting Document (PDF, JPEG, or ZIP)</label>
                    <input
                      type="file"
                      className="form-control"
                      accept=".pdf,.zip,.jpg,.jpeg,.png"
                      ref={supportingFileRef}
                    />
                  </div>
                </div>

                {/* Remarks */}
                <div className="col-12">
                  <div className="mb-3">
                    <label className="form-label">
                      Remarks (Balance / Missing Documents Details)
                    </label>
                    <textarea
                      rows="3"
                      maxLength={500}
                      className="form-control"
                      placeholder="Enter balance / missing documents details or remarks (max 500 characters)"
                      value={form.remarks}
                      onChange={(e) => setForm({ ...form, remarks: e.target.value })}
                    />
                    <div className="text-end text-muted fs-8 mt-1">
                      {form.remarks?.length || 0}/500
                    </div>
                  </div>
                </div>

                {/* Submit button */}
                <div className="col-12">
                  <div className="mb-4 d-flex justify-content-between">
                    <DynamicButton label="SUBMIT" onClick={handleStaffSubmit} className="btn fw-bold btn-primary" />
                  </div>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Standard Popup Modal: Vendor */}
      {isVendor && (
        <div className={isVendorOpen ? "popup active" : "popup"}>
          <div className="card card-xxl-stretch mb-5 mb-xxl-8" style={{ border: "none" }}>
            <div className="card-header border-0 pt-5 pb-3">
              <h3 className="card-title align-items-start flex-column">
                <span className="card-label fw-bold fs-3 mb-1">
                  JRI - Submit Documents (Vendor)
                </span>
              </h3>
              <button className="btn fw-bold btn-danger" onClick={() => setIsVendorOpen(false)}>
                Close
              </button>
            </div>

            <form onSubmit={(e) => e.preventDefault()}>
              <div className="row" style={{ overflowX: "hidden" }}>
                {/* Reference No display */}
                <div className="col-12">
                  <div className="mb-3">
                    <label className="form-label">Reference No</label>
                    <input
                      type="text"
                      className="form-control"
                      value={vendorForm.reference_no}
                      disabled
                      readOnly
                    />
                  </div>
                </div>

                {/* File: ZIP, PDF, JPG, JPEG allowed */}
                <div className="col-12">
                  <div className="mb-3">
                    <label className="form-label">
                      File (PDF, JPEG, or ZIP) <span className="mandatorystart">*</span>
                    </label>
                    <input
                      type="file"
                      className="form-control"
                      accept=".pdf,.zip,.jpg,.jpeg,.png"
                      ref={vendorFileRef}
                    />
                  </div>
                </div>

                {/* Remarks */}
                <div className="col-12">
                  <div className="mb-3">
                    <label className="form-label">
                      Remarks <span className="mandatorystart">*</span>
                    </label>
                    <textarea
                      rows="3"
                      maxLength={500}
                      className="form-control"
                      placeholder="Enter remarks (max 500 characters)"
                      value={vendorForm.remarks}
                      onChange={(e) => setVendorForm({ ...vendorForm, remarks: e.target.value })}
                    />
                    <div className="text-end text-muted fs-8 mt-1">
                      {vendorForm.remarks?.length || 0}/500
                    </div>
                  </div>
                </div>

                {/* Submit button */}
                <div className="col-12">
                  <div className="mb-4 d-flex justify-content-between">
                    <DynamicButton label="SUBMIT" onClick={handleVendorSubmit} className="btn fw-bold btn-primary" />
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

export default JriIntimation;
