import React, { useEffect } from "react";
import {
  FaCheckCircle,
  FaDownload,
  FaExclamationTriangle,
  FaFileExcel,
  FaInfoCircle,
  FaTimes,
} from "react-icons/fa";

const COLUMN_GUIDELINES = [
  {
    header: "Type",
    description: "Supply/record type (e.g., B2B, CDNR, IMPG, IMPG SEZ)",
  },
  {
    header: "GSTIN of supplier",
    description: "15-char supplier GSTIN (mandatory except for IMPG / IMPG SEZ rows)",
  },
  {
    header: "Invoice Number / Note Number",
    description: "Unique invoice or credit/debit note number (e.g., IN-165)",
  },
  {
    header: "Invoice / Note Date",
    description: "Invoice/note date (DD-MM-YYYY, YYYY-MM-DD, DD/MM/YYYY, or DD-MMM-YYYY)",
  },
  {
    header: "Invoice / Note Value (₹)",
    description: "Total invoice/note amount (numeric)",
  },
  {
    header: "Taxable Value (₹)",
    description: "Taxable value amount (numeric)",
  },
  {
    header: "Integrated Tax (₹)",
    description: "IGST amount (numeric)",
  },
  {
    header: "Central Tax (₹)",
    description: "CGST amount (numeric)",
  },
  {
    header: "State/UT tax (₹)",
    description: "SGST/UTGST amount (numeric)",
  },
  {
    header: "Cess (₹)",
    description: "Cess amount (numeric)",
  },
  {
    header: "GSTR-1/IFF/GSTR-1A/5 Filing Status",
    description: "e.g., Y, N, Filed, or Not Filed",
  },
  {
    header: "GSTR-1/IFF/GSTR-1A/5 Filing Date",
    description: "Filing date (e.g., 10-May-26, DD-MM-YYYY, or YYYY-MM-DD)",
  },
  {
    header: "GSTR-1/IFF/GSTR-1A/5 Filing Period",
    description: "Return period (e.g., Apr-26)",
  },
  {
    header: "GSTR-3B Filing Status",
    description: "e.g., Y, N, Filed, or Not Filed",
  },
];

const UPLOAD_STEPS = [
  "Click 'Sample File' next to the 'UPLOAD EXCEL' button to download the sample Excel template (or use a direct GST portal export .xlsx / .csv).",
  "Keep the column headers intact and fill in the invoice, GSTIN, tax, and filing details accurately.",
  "Ensure tax and invoice amounts contain valid numeric values (currency symbols and commas are handled automatically).",
];

/**
 * Modal displaying step-by-step GST Excel/CSV format and validation guidelines.
 */
const GstFormatGuidelinesModal = ({ show, onClose, onDownloadSample }) => {
  useEffect(() => {
    if (!show) return undefined;

    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        onClose();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [show, onClose]);

  if (!show) return null;

  return (
    <div
      className="position-fixed top-0 start-0 w-100 h-100 d-flex align-items-center justify-content-center p-3"
      style={{ backgroundColor: "rgba(15, 23, 42, 0.55)", zIndex: 1055 }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="gst-guidelines-modal-title"
    >
      <div
        className="card border-0 shadow-lg w-100"
        style={{ maxWidth: "760px", maxHeight: "90vh", borderRadius: "14px", overflow: "hidden" }}
      >
        <div className="card-header bg-white border-bottom py-3 px-4 d-flex align-items-center justify-content-between">
          <div className="d-flex align-items-center gap-2">
            <span
              className="d-inline-flex align-items-center justify-content-center rounded-circle bg-primary-subtle text-primary"
              style={{ width: "38px", height: "38px" }}
            >
              <FaFileExcel size={18} className="text-success" />
            </span>
            <div>
              <h5 id="gst-guidelines-modal-title" className="mb-0 fw-bold text-dark">
                Excel Format Guidelines
              </h5>
              <small className="text-muted">How to prepare and upload GST records (.xlsx / .csv)</small>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-sm btn-light rounded-circle d-inline-flex align-items-center justify-content-center"
            style={{ width: "32px", height: "32px" }}
            onClick={onClose}
            aria-label="Close guidelines"
          >
            <FaTimes />
          </button>
        </div>

        <div className="card-body p-4 overflow-auto" style={{ maxHeight: "calc(90vh - 135px)" }}>
          <div className="mb-4">
            <div className="text-uppercase fw-bold text-secondary small mb-2 d-flex align-items-center gap-1">
              <FaInfoCircle className="text-primary" /> How to Upload (Step-by-Step)
            </div>
            <div className="bg-light rounded-3 p-3 border">
              <ol className="mb-0 ps-3 small text-dark" style={{ lineHeight: "1.7" }}>
                {UPLOAD_STEPS.map((step, index) => (
                  <li key={index} className={index < UPLOAD_STEPS.length - 1 ? "mb-1" : ""}>
                    {step}
                  </li>
                ))}
              </ol>
            </div>
          </div>

          <div className="mb-3">
            <div className="d-flex align-items-center justify-content-between flex-wrap gap-2 mb-2">
              <span className="text-uppercase fw-bold text-secondary small">
                Expected Excel / CSV Columns ({COLUMN_GUIDELINES.length})
              </span>
              <span className="badge bg-light text-dark border">
                Supported Formats: .xlsx, .csv
              </span>
            </div>
            <div className="table-responsive border rounded-3">
              <table className="table table-sm table-hover align-middle mb-0 small">
                <thead className="table-light">
                  <tr>
                    <th style={{ width: "44%" }}>Column Header</th>
                    <th>Format / Example</th>
                  </tr>
                </thead>
                <tbody>
                  {COLUMN_GUIDELINES.map((col) => (
                    <tr key={col.header}>
                      <td className="fw-semibold text-dark">{col.header}</td>
                      <td className="text-muted">{col.description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="alert alert-warning d-flex align-items-start gap-2 mb-0 py-2 px-3 small">
            <FaExclamationTriangle className="mt-1 flex-shrink-0" />
            <div>
              <strong>Duplicate Protection:</strong> Records with the same{" "}
              <strong>GSTIN + Invoice Number + Financial Year</strong> (either within the same file or already in the
              database) will cancel the entire upload so no partial data is inserted.
            </div>
          </div>
        </div>

        <div className="card-footer bg-light border-top py-3 px-4 d-flex align-items-center justify-content-between flex-wrap gap-2">
          <button
            type="button"
            className="btn btn-outline-success btn-sm d-inline-flex align-items-center gap-2 fw-semibold"
            onClick={onDownloadSample}
          >
            <FaDownload /> Download Sample File
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm px-4 d-inline-flex align-items-center gap-2 fw-semibold"
            onClick={onClose}
          >
            <FaCheckCircle /> Got it
          </button>
        </div>
      </div>
    </div>
  );
};

export default GstFormatGuidelinesModal;
