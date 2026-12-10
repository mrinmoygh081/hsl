import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import ReactPaginate from "react-paginate";
import {
  FaCaretLeft,
  FaCloudUploadAlt,
  FaDownload,
  FaFileExcel,
  FaInfoCircle,
  FaSearch,
  FaSyncAlt,
  FaTimes,
  FaUndo,
} from "react-icons/fa";
import MainHeader from "../components/MainHeader";
import Footer from "../components/Footer";
import GstFormatGuidelinesModal from "../components/GstFormatGuidelinesModal";
import DynamicButton from "../Helpers/DynamicButton";
import SkeletonLoader from "../loader/SkeletonLoader";
import { apiCallBack } from "../utils/fetchAPIs";
import { DEPT_FI, USER_VENDOR } from "../constants/userConstants";
import gstSampleFile from "../sample/gst_sample.xlsx";

const INITIAL_FILTERS = {
  gstin: "",
  invoice_number: "",
  from_date: "",
  to_date: "",
  gstr1_filing_status: "",
  gstr3b_filing_status: "",
};

const DEFAULT_FILING_STATUSES = ["Filed", "Not Filed", "Submitted", "Y", "N"];

const formatDisplayDate = (value) => {
  if (!value) return "-";
  const text = String(value).trim();
  const isoMatch = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    const [, year, month, day] = isoMatch;
    return `${day}-${month}-${year}`;
  }
  const parsed = new Date(text);
  if (Number.isNaN(parsed.getTime())) return text;
  return parsed.toLocaleDateString("en-GB").replace(/\//g, "-");
};

const formatCurrency = (value) => {
  if (value === null || value === undefined || value === "") return "-";
  const num = Number(value);
  if (!Number.isFinite(num)) return String(value);
  return num.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
};

const getFilingStatusBadgeClass = (status) => {
  const normalized = String(status ?? "").trim().toLowerCase();
  if (normalized === "filed" || normalized === "y" || normalized === "yes") {
    return "badge bg-success-subtle text-success border border-success-subtle";
  }
  if (normalized === "not filed" || normalized === "n" || normalized === "no") {
    return "badge bg-danger-subtle text-danger border border-danger-subtle";
  }
  if (normalized === "submitted") {
    return "badge bg-info-subtle text-info-emphasis border border-info-subtle";
  }
  return "badge bg-secondary-subtle text-secondary border border-secondary-subtle";
};

const GstUpload = () => {
  const navigate = useNavigate();
  const { user, token } = useSelector((state) => state.auth);

  const fileInputRef = useRef(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [showGuidelinesModal, setShowGuidelinesModal] = useState(false);

  // Table & filter state
  const [records, setRecords] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(50);
  const [isLoadingList, setIsLoadingList] = useState(false);
  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState(INITIAL_FILTERS);

  // Strictly accessible only to Finance department users (department_id === 15)
  const isFinance = Number(user?.user_type) !== USER_VENDOR && Number(user?.department_id) === DEPT_FI;

  const fetchGstRecords = useCallback(
    async (targetPage = page, targetLimit = limit, targetFilters = appliedFilters) => {
      if (!token || !isFinance) return;

      setIsLoadingList(true);
      try {
        const params = new URLSearchParams({
          page: String(targetPage),
          limit: String(targetLimit),
          gstin: targetFilters.gstin.trim(),
          invoice_number: targetFilters.invoice_number.trim(),
          from_date: targetFilters.from_date,
          to_date: targetFilters.to_date,
          gstr1_filing_status: targetFilters.gstr1_filing_status,
          gstr3b_filing_status: targetFilters.gstr3b_filing_status,
        });

        const response = await apiCallBack("GET", `gst-records/list?${params.toString()}`, null, token);

        if (response?.status === true || response?.status === "S" || response?.success === true) {
          const rows = Array.isArray(response?.data) ? response.data : [];
          setRecords(rows);
          setTotalCount(Number(response?.count ?? rows.length) || 0);
        } else {
          setRecords([]);
          setTotalCount(0);
          toast.error(response?.message || "Failed to load GST records.");
        }
      } catch (error) {
        console.error("GST records list error:", error);
        setRecords([]);
        setTotalCount(0);
        toast.error("Error loading GST records.");
      } finally {
        setIsLoadingList(false);
      }
    },
    [token, isFinance, page, limit, appliedFilters],
  );

  useEffect(() => {
    fetchGstRecords(page, limit, appliedFilters);
  }, [fetchGstRecords, page, limit, appliedFilters]);

  const gstr1StatusOptions = useMemo(() => {
    const extra = records
      .map((item) => item?.gstr1_filing_status)
      .filter((val) => val && !DEFAULT_FILING_STATUSES.includes(val));
    return [...DEFAULT_FILING_STATUSES, ...new Set(extra)];
  }, [records]);

  const gstr3bStatusOptions = useMemo(() => {
    const extra = records
      .map((item) => item?.gstr3b_filing_status)
      .filter((val) => val && !DEFAULT_FILING_STATUSES.includes(val));
    return [...DEFAULT_FILING_STATUSES, ...new Set(extra)];
  }, [records]);

  const handleFileValidation = (file) => {
    if (!file) return false;
    const validExtensions = [".xlsx", ".csv"];
    const fileName = file.name?.toLowerCase() || "";
    const isValidExt = validExtensions.some((ext) => fileName.endsWith(ext));

    if (!isValidExt) {
      toast.error("Invalid file format. Please upload a CSV (.csv) or Excel (.xlsx) file.");
      if (fileInputRef.current) fileInputRef.current.value = null;
      return false;
    }

    if (file.size > 20 * 1024 * 1024) {
      toast.error("File size exceeds 20MB limit.");
      if (fileInputRef.current) fileInputRef.current.value = null;
      return false;
    }

    return true;
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0] || null;
    if (file && handleFileValidation(file)) {
      setSelectedFile(file);
    }
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0] || null;
    if (file && handleFileValidation(file)) {
      setSelectedFile(file);
      if (fileInputRef.current) {
        fileInputRef.current.files = e.dataTransfer.files;
      }
    }
  };

  const handleRemoveFile = () => {
    setSelectedFile(null);
    if (fileInputRef.current) fileInputRef.current.value = null;
  };

  const handleDownloadSample = () => {
    const link = document.createElement("a");
    link.href = gstSampleFile;
    link.download = "gst_sample.xlsx";
    link.click();
  };

  const formatFileSize = (bytes) => {
    if (!bytes) return "0 B";
    const k = 1024;
    const sizes = ["B", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
  };

  const handleUploadSubmit = async () => {
    if (!selectedFile) {
      toast.warning("Please choose a CSV or Excel (.xlsx) file to upload.");
      return;
    }

    setIsUploading(true);

    try {
      const formData = new FormData();
      formData.append("file", selectedFile);

      const response = await apiCallBack("POST", "gst-records/upload", formData, token);

      if (response?.status === "S" || response?.status === true || response?.success === true) {
        toast.success(response?.message || "GST records uploaded successfully!");
        handleRemoveFile();
        if (page !== 1) {
          setPage(1);
        } else {
          fetchGstRecords(1, limit, appliedFilters);
        }
      } else {
        toast.error(response?.message || "Failed to upload GST records.");
      }
    } catch (error) {
      console.error("GST upload error:", error);
      toast.error("Error uploading file: " + (error?.message || "Unknown error"));
    } finally {
      setIsUploading(false);
    }
  };

  const handleFilterChange = (field, value) => {
    setFilters((prev) => ({ ...prev, [field]: value }));
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setPage(1);
    setAppliedFilters({ ...filters });
  };

  const handleResetFilters = () => {
    setFilters(INITIAL_FILTERS);
    setAppliedFilters(INITIAL_FILTERS);
    setPage(1);
  };

  const handleLimitChange = (e) => {
    const nextLimit = Number(e.target.value) || 50;
    setLimit(nextLimit);
    setPage(1);
  };

  const handlePageClick = (event) => {
    setPage(event.selected + 1);
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / limit));
  const startRecord = totalCount === 0 ? 0 : (page - 1) * limit + 1;
  const endRecord = Math.min(page * limit, totalCount);

  if (!isFinance) {
    return (
      <div className="d-flex flex-column min-vh-100 bg-light">
        <MainHeader title="GST Upload" />
        <div className="container py-5 text-center flex-grow-1">
          <div className="card shadow-sm p-5 mx-auto" style={{ maxWidth: "600px" }}>
            <h4 className="text-danger mb-3">Access Restricted</h4>
            <p className="text-muted">GST Upload functionality is only accessible to Finance Department users.</p>
            <div className="mt-3">
              <button className="btn btn-primary" onClick={() => navigate("/po")}>
                Back to PO List
              </button>
            </div>
          </div>
        </div>
        <Footer />
      </div>
    );
  }

  return (
    <div className="d-flex flex-column min-vh-100 bg-light">
      <MainHeader title="GST Upload" />

      <div className="content d-flex flex-column flex-column-fluid">
        <div className="container-fluid px-3 px-md-4 py-4 flex-grow-1">
          {/* Header Bar */}
          <div className="d-flex align-items-center justify-content-between mb-3 flex-wrap gap-2">
            <div className="d-flex align-items-center">
              <button
                className="btn btn-sm btn-outline-secondary me-3 d-inline-flex align-items-center"
                type="button"
                onClick={() => navigate("/po")}
                title="Back to PO List"
              >
                <FaCaretLeft className="fs-5 me-1" /> Back
              </button>
              <div>
                <h3 className="mb-0 fw-bold text-dark">GST Records - Excel Upload</h3>
                <small className="text-muted">Finance Department Portal for Bulk GST Records Management</small>
              </div>
            </div>
          </div>

          {/* Top Section: Excel Upload */}
          <div className="card shadow-sm border-0 mb-3">
            <div className="card-header bg-white py-2 px-3 border-bottom d-flex align-items-center justify-content-between flex-wrap gap-2">
              <h6 className="card-title mb-0 fw-semibold text-primary d-flex align-items-center gap-2">
                <FaFileExcel className="text-success" /> Upload GST Records File
              </h6>
              <button
                type="button"
                className="btn btn-sm btn-outline-info d-inline-flex align-items-center gap-1 fw-semibold"
                onClick={() => setShowGuidelinesModal(true)}
              >
                <FaInfoCircle /> Excel Format Guidelines
              </button>
            </div>

            <div className="card-body p-3">
              <div className="d-flex flex-column flex-lg-row align-items-stretch align-items-lg-center justify-content-between gap-3">
                {/* Drag and Drop / Selected File Strip */}
                <div className="flex-grow-1">
                  <input
                    type="file"
                    ref={fileInputRef}
                    onChange={handleFileChange}
                    accept=".csv, .xlsx"
                    style={{ display: "none" }}
                  />
                  {selectedFile ? (
                    <div
                      onClick={() => fileInputRef.current?.click()}
                      style={{
                        border: "1px solid #cbd5e1",
                        backgroundColor: "#f8fafc",
                        borderRadius: "10px",
                        padding: "10px 16px",
                        cursor: "pointer",
                      }}
                      className="d-flex align-items-center justify-content-between gap-2"
                    >
                      <div className="d-flex align-items-center gap-3 overflow-hidden">
                        <div
                          className="d-flex align-items-center justify-content-center bg-success-subtle text-success rounded-circle flex-shrink-0"
                          style={{ width: "36px", height: "36px" }}
                        >
                          <FaFileExcel size={18} className="text-success" />
                        </div>
                        <div className="text-truncate">
                          <div className="fw-bold text-dark small text-truncate" title={selectedFile.name}>
                            {selectedFile.name}
                          </div>
                          <small className="text-muted">{formatFileSize(selectedFile.size)} &bull; Click to change file</small>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-danger d-inline-flex align-items-center gap-1 flex-shrink-0"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRemoveFile();
                        }}
                        disabled={isUploading}
                      >
                        <FaTimes /> Remove
                      </button>
                    </div>
                  ) : (
                    <div
                      onDragOver={handleDragOver}
                      onDragLeave={handleDragLeave}
                      onDrop={handleDrop}
                      onClick={() => fileInputRef.current?.click()}
                      style={{
                        border: isDragging ? "2px dashed #0d6efd" : "2px dashed #cbd5e1",
                        backgroundColor: isDragging ? "#eff6ff" : "#f8fafc",
                        borderRadius: "10px",
                        padding: "12px 18px",
                        cursor: "pointer",
                        transition: "all 0.2s ease-in-out",
                      }}
                      className="d-flex align-items-center gap-3"
                    >
                      <FaCloudUploadAlt
                        size={30}
                        className={`flex-shrink-0 ${isDragging ? "text-primary" : "text-secondary"}`}
                      />
                      <div>
                        <div className="fw-semibold text-dark small">
                          {isDragging
                            ? "Drop your CSV / Excel file here"
                            : "Click to select or drag and drop your CSV / Excel file here"}
                        </div>
                        <small className="text-muted">
                          Supported formats: CSV (.csv) or Microsoft Excel (.xlsx)
                        </small>
                      </div>
                    </div>
                  )}
                </div>

                {/* Action Buttons */}
                <div className="d-flex align-items-center justify-content-end flex-wrap gap-2 flex-shrink-0">
                  <button
                    type="button"
                    className="btn btn-outline-secondary btn-sm px-3"
                    onClick={handleRemoveFile}
                    disabled={!selectedFile || isUploading}
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline-success btn-sm px-3 d-inline-flex align-items-center gap-1 fw-semibold"
                    onClick={handleDownloadSample}
                    title="Download Sample Excel File"
                  >
                    <FaDownload /> Sample File
                  </button>
                  <DynamicButton
                    label={isUploading ? "UPLOADING..." : "UPLOAD EXCEL"}
                    onClick={handleUploadSubmit}
                    className="btn-primary btn-sm px-3 fw-bold"
                    disabled={!selectedFile || isUploading}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Section: GST Records Table */}
          <div className="card shadow-sm border-0">
            <div className="card-header bg-white py-3 border-bottom d-flex align-items-center justify-content-between flex-wrap gap-2">
              <div className="d-flex align-items-center gap-2">
                <h5 className="card-title mb-0 fw-semibold text-dark">GST Records List</h5>
                <span className="badge bg-primary-subtle text-primary border border-primary-subtle">
                  {totalCount} {totalCount === 1 ? "Record" : "Records"}
                </span>
              </div>

              <div className="d-flex align-items-center gap-2">
                <label htmlFor="gst-page-limit" className="small text-muted mb-0">
                  Rows:
                </label>
                <select
                  id="gst-page-limit"
                  className="form-select form-select-sm"
                  style={{ width: "85px" }}
                  value={limit}
                  onChange={handleLimitChange}
                >
                  <option value={10}>10</option>
                  <option value={20}>20</option>
                  <option value={50}>50</option>
                  <option value={100}>100</option>
                </select>
                <button
                  type="button"
                  className="btn btn-sm btn-outline-secondary d-inline-flex align-items-center gap-1"
                  onClick={() => fetchGstRecords(page, limit, appliedFilters)}
                  disabled={isLoadingList}
                  title="Refresh GST Records"
                >
                  <FaSyncAlt className={isLoadingList ? "fa-spin" : ""} /> Refresh
                </button>
              </div>
            </div>

            <div className="card-body p-3 p-md-4">
              {/* Filter Bar */}
              <form onSubmit={handleSearchSubmit} className="bg-light border rounded-3 p-3 mb-3">
                <div className="row g-2 align-items-end">
                  <div className="col-12 col-sm-6 col-lg-2">
                    <label htmlFor="filter-gstin" className="form-label small fw-semibold mb-1">
                      GSTIN
                    </label>
                    <input
                      id="filter-gstin"
                      type="text"
                      className="form-control form-control-sm"
                      placeholder="Exact GSTIN"
                      value={filters.gstin}
                      onChange={(e) => handleFilterChange("gstin", e.target.value)}
                    />
                  </div>
                  <div className="col-12 col-sm-6 col-lg-2">
                    <label htmlFor="filter-invoice" className="form-label small fw-semibold mb-1">
                      Invoice Number
                    </label>
                    <input
                      id="filter-invoice"
                      type="text"
                      className="form-control form-control-sm"
                      placeholder="Search Invoice No."
                      value={filters.invoice_number}
                      onChange={(e) => handleFilterChange("invoice_number", e.target.value)}
                    />
                  </div>
                  <div className="col-6 col-sm-4 col-lg-2">
                    <label htmlFor="filter-from-date" className="form-label small fw-semibold mb-1">
                      From Date
                    </label>
                    <input
                      id="filter-from-date"
                      type="date"
                      className="form-control form-control-sm"
                      value={filters.from_date}
                      onChange={(e) => handleFilterChange("from_date", e.target.value)}
                    />
                  </div>
                  <div className="col-6 col-sm-4 col-lg-2">
                    <label htmlFor="filter-to-date" className="form-label small fw-semibold mb-1">
                      To Date
                    </label>
                    <input
                      id="filter-to-date"
                      type="date"
                      className="form-control form-control-sm"
                      value={filters.to_date}
                      onChange={(e) => handleFilterChange("to_date", e.target.value)}
                    />
                  </div>
                  <div className="col-6 col-sm-4 col-lg-1">
                    <label htmlFor="filter-gstr1" className="form-label small fw-semibold mb-1">
                      GSTR-1
                    </label>
                    <select
                      id="filter-gstr1"
                      className="form-select form-select-sm"
                      value={filters.gstr1_filing_status}
                      onChange={(e) => handleFilterChange("gstr1_filing_status", e.target.value)}
                    >
                      <option value="">All</option>
                      {gstr1StatusOptions.map((status) => (
                        <option key={status} value={status}>
                          {status}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-6 col-sm-4 col-lg-1">
                    <label htmlFor="filter-gstr3b" className="form-label small fw-semibold mb-1">
                      GSTR-3B
                    </label>
                    <select
                      id="filter-gstr3b"
                      className="form-select form-select-sm"
                      value={filters.gstr3b_filing_status}
                      onChange={(e) => handleFilterChange("gstr3b_filing_status", e.target.value)}
                    >
                      <option value="">All</option>
                      {gstr3bStatusOptions.map((status) => (
                        <option key={status} value={status}>
                          {status}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-12 col-sm-8 col-lg-2 d-flex gap-2">
                    <button
                      type="submit"
                      className="btn btn-primary btn-sm flex-grow-1 d-inline-flex align-items-center justify-content-center gap-1 fw-semibold"
                      disabled={isLoadingList}
                    >
                      <FaSearch /> Search
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center justify-content-center gap-1"
                      onClick={handleResetFilters}
                      disabled={isLoadingList}
                      title="Reset Filters"
                    >
                      <FaUndo /> Reset
                    </button>
                  </div>
                </div>
              </form>

              {/* Records Table */}
              <div className="table-responsive">
                <table className="table table-striped table-hover table-bordered align-middle mb-0 small">
                  <thead className="table-light">
                    <tr className="text-nowrap">
                      <th className="text-center">#</th>
                      <th>Type</th>
                      <th>GSTIN of Supplier</th>
                      <th>Invoice / Note No.</th>
                      <th>Invoice Date</th>
                      <th className="text-end">Invoice Value (₹)</th>
                      <th className="text-end">Taxable Value (₹)</th>
                      <th className="text-end">Integrated Tax (₹)</th>
                      <th className="text-end">Central Tax (₹)</th>
                      <th className="text-end">State/UT Tax (₹)</th>
                      <th className="text-end">Cess (₹)</th>
                      <th>GSTR-1 Status</th>
                      <th>GSTR-1 Filing Date</th>
                      <th>GSTR-1 Period</th>
                      <th>GSTR-3B Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {isLoadingList ? (
                      <tr>
                        <td colSpan={15}>
                          <SkeletonLoader col={15} row={6} />
                        </td>
                      </tr>
                    ) : records.length === 0 ? (
                      <tr>
                        <td colSpan={15} className="text-center py-5 text-muted">
                          No GST records found for the selected filters.
                        </td>
                      </tr>
                    ) : (
                      records.map((record, index) => (
                        <tr key={record.gstrec_id || `${record.invoice_number}-${index}`}>
                          <td className="text-center text-muted">{(page - 1) * limit + index + 1}</td>
                          <td className="text-nowrap fw-semibold">{record.gst_type || "-"}</td>
                          <td className="text-nowrap font-monospace">{record.gstin || "-"}</td>
                          <td className="text-nowrap fw-semibold text-dark">{record.invoice_number || "-"}</td>
                          <td className="text-nowrap">{formatDisplayDate(record.invoice_date)}</td>
                          <td className="text-end text-nowrap">{formatCurrency(record.invoice_value)}</td>
                          <td className="text-end text-nowrap">{formatCurrency(record.taxable_value)}</td>
                          <td className="text-end text-nowrap">{formatCurrency(record.integrated_tax)}</td>
                          <td className="text-end text-nowrap">{formatCurrency(record.central_tax)}</td>
                          <td className="text-end text-nowrap">{formatCurrency(record.state_tax)}</td>
                          <td className="text-end text-nowrap">{formatCurrency(record.cess)}</td>
                          <td className="text-nowrap">
                            {record.gstr1_filing_status ? (
                              <span className={getFilingStatusBadgeClass(record.gstr1_filing_status)}>
                                {record.gstr1_filing_status}
                              </span>
                            ) : (
                              "-"
                            )}
                          </td>
                          <td className="text-nowrap">{formatDisplayDate(record.gstr1_filing_date)}</td>
                          <td className="text-nowrap">{record.gstr1_filing_period || "-"}</td>
                          <td className="text-nowrap">
                            {record.gstr3b_filing_status ? (
                              <span className={getFilingStatusBadgeClass(record.gstr3b_filing_status)}>
                                {record.gstr3b_filing_status}
                              </span>
                            ) : (
                              "-"
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Pagination Footer */}
              <div className="d-flex align-items-center justify-content-between flex-wrap gap-2 mt-3 pt-2 border-top">
                <small className="text-muted">
                  Showing {startRecord} to {endRecord} of {totalCount} records
                </small>
                <ReactPaginate
                  breakLabel="..."
                  nextLabel="Next >"
                  onPageChange={handlePageClick}
                  pageRangeDisplayed={3}
                  marginPagesDisplayed={2}
                  pageCount={totalCount > 0 ? totalPages : 0}
                  previousLabel="< Prev"
                  renderOnZeroPageCount={null}
                  containerClassName="pagination mb-0"
                  activeClassName="active"
                  previousClassName="prev"
                  nextClassName="next"
                  disabledClassName="disabled"
                  breakClassName="break"
                  forcePage={Math.max(0, page - 1)}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      <GstFormatGuidelinesModal
        show={showGuidelinesModal}
        onClose={() => setShowGuidelinesModal(false)}
        onDownloadSample={handleDownloadSample}
      />

      <Footer />
    </div>
  );
};

export default GstUpload;
