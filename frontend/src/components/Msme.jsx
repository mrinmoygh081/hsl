import React from "react";

export const MSME = "msme";

export const isMsme = (row) => String(row?.vendor_type || "").toLowerCase() === MSME;

/** Green "MSME" pill shown next to a PO / document number. */
export const MsmeBadge = ({ row }) =>
  isMsme(row) ? (
    <span
      style={{
        display: "inline-block",
        marginLeft: "6px",
        padding: "1px 7px",
        fontSize: "10px",
        fontWeight: "bold",
        color: "#fff",
        backgroundColor: "#28a745",
        borderRadius: "10px",
        textTransform: "uppercase",
        verticalAlign: "middle",
      }}
    >
      MSME
    </span>
  ) : null;

/** "Select Vendor Type" dropdown (All / MSME), same look as the PO list filter. */
export const MsmeFilter = ({ value, onChange, id = "vendorTypeSelect" }) => (
  <div className="card_headline">
    <div>
      <div className="search_top">
        <label htmlFor={id}>Select Vendor Type</label>
      </div>
      <div className="input_search">
        <select id={id} className="form-select" value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="All">All</option>
          <option value={MSME}>MSME</option>
        </select>
      </div>
    </div>
  </div>
);

/** Query-string fragment for list APIs: "&vendor_type=msme" or "". */
export const vendorTypeParam = (value) => (value && value !== "All" ? `vendor_type=${value}` : "");
