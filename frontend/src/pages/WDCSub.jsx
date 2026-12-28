import React, { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { useSelector } from "react-redux";
import ReactPaginate from "react-paginate";
import { toast } from "react-toastify";
import { FaEye, FaSearch, FaTimes, FaUndo } from "react-icons/fa";
import Footer from "../components/Footer";
import SideBar from "../components/SideBar";
import Header from "../components/Header";
import SkeletonLoader from "../loader/SkeletonLoader";
import WorkCompletionDocuments from "../components/WorkCompletionDocuments";
import { apiCallBack } from "../utils/fetchAPIs";

const INITIAL_FILTERS = {
  wccid: "",
  itemId: "",
};

const WCC_TABLE_COLUMNS = [
  "Created On",
  "Scheduled Completion Date",
  "Actual Start Date",
  "Actual Completion Date",
  "PBG Amount",
  "UOM",
  "Actual Quantity",
  "Allocated Quantity",
];

const MODAL_HEADER_FIELDS = [
  "WCC ID",
  "Item ID",
  "Extension",
  "Extension Date",
  "Delay Reason",
  "Annexure 1",
  "Annexure 2",
  "LD",
  "LD Reason",
  "Additional/Deletion of SOW",
  "SOW Reason",
  "Growth Work",
  "Growth Work Reason",
  "Service Details",
  "Fine",
  "Fine Remarks",
  "Guarantee Date",
  "Header Remarks",
  "Created By",
];

const MODAL_ITEM_FIELDS = [
  "Activity Code",
  "Text",
  "Percentage Completion",
  "Item Remarks",
];

const APPROVER_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

const DATE_COLUMNS = new Set([
  "Extension Date",
  "Guarantee Date",
  "Scheduled Completion Date",
  "Actual Start Date",
  "Actual Completion Date",
  "Created On",
]);

const formatValue = (column, rawValue) => {
  if (rawValue === null || rawValue === undefined) return "-";
  const text = String(rawValue).trim();
  if (!text) return "-";

  if (text.toUpperCase() === "Y") return "Yes";
  if (text.toUpperCase() === "N") return "No";

  if (DATE_COLUMNS.has(column)) {
    if (text === "0000-00-00" || text === "00000000") return "-";
    const isoMatch = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (isoMatch) {
      const [, y, m, d] = isoMatch;
      return `${d}-${m}-${y}`;
    }
    const sapMatch = text.match(/^(\d{4})(\d{2})(\d{2})$/);
    if (sapMatch) {
      const [, y, m, d] = sapMatch;
      return `${d}-${m}-${y}`;
    }
  }

  return text;
};

const WccDetailsModal = ({ record, onClose }) => {
  useEffect(() => {
    if (!record) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [record, onClose]);

  if (!record) return null;

  return (
    <div
      className="position-fixed top-0 start-0 w-100 h-100 d-flex align-items-center justify-content-center p-3"
      style={{ backgroundColor: "rgba(15, 23, 42, 0.55)", zIndex: 1055 }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="wcc-details-modal-title"
    >
      <div
        className="card border-0 shadow-lg w-100"
        style={{ maxWidth: "900px", maxHeight: "90vh", borderRadius: "12px", overflow: "hidden" }}
      >
        <div className="card-header bg-white border-bottom py-3 px-4 d-flex align-items-center justify-content-between">
          <div>
            <h5 id="wcc-details-modal-title" className="mb-0 fw-bold text-dark">
              WCC Details &mdash; {formatValue("WCC ID", record["WCC ID"])}
            </h5>
            <small className="text-muted">
              Item ID: {formatValue("Item ID", record["Item ID"])}
            </small>
          </div>
          <button
            type="button"
            className="btn btn-sm rounded-circle d-inline-flex align-items-center justify-content-center p-0"
            style={{
              width: "32px",
              height: "32px",
              backgroundColor: "#fee2e2",
              border: "1px solid #fecaca",
              color: "#dc2626",
            }}
            onClick={onClose}
            aria-label="Close WCC details"
          >
            <FaTimes size={16} color="#dc2626" />
          </button>
        </div>

        <div className="card-body p-4 overflow-auto" style={{ maxHeight: "calc(90vh - 130px)" }}>
          {/* WCC Header Details */}
          <h6 className="text-uppercase fw-bold text-secondary small mb-2">WCC Header Details</h6>
          <div className="table-responsive border rounded-3 mb-4">
            <table className="table table-sm table-bordered align-middle mb-0 small">
              <tbody>
                {Array.from({ length: Math.ceil(MODAL_HEADER_FIELDS.length / 2) }, (_, rowIdx) => {
                  const leftKey = MODAL_HEADER_FIELDS[rowIdx * 2];
                  const rightKey = MODAL_HEADER_FIELDS[rowIdx * 2 + 1];
                  return (
                    <tr key={leftKey}>
                      <th className="bg-light text-dark" style={{ width: "22%" }}>
                        {leftKey}
                      </th>
                      <td style={{ width: "28%" }}>{formatValue(leftKey, record[leftKey])}</td>
                      {rightKey ? (
                        <>
                          <th className="bg-light text-dark" style={{ width: "22%" }}>
                            {rightKey}
                          </th>
                          <td style={{ width: "28%" }}>{formatValue(rightKey, record[rightKey])}</td>
                        </>
                      ) : (
                        <>
                          <th className="bg-light" style={{ width: "22%" }} />
                          <td style={{ width: "28%" }} />
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Item Details */}
          <h6 className="text-uppercase fw-bold text-secondary small mb-2">Item Details</h6>
          <div className="table-responsive border rounded-3 mb-4">
            <table className="table table-sm table-bordered align-middle mb-0 small">
              <tbody>
                {Array.from({ length: Math.ceil(MODAL_ITEM_FIELDS.length / 2) }, (_, rowIdx) => {
                  const leftKey = MODAL_ITEM_FIELDS[rowIdx * 2];
                  const rightKey = MODAL_ITEM_FIELDS[rowIdx * 2 + 1];
                  return (
                    <tr key={leftKey}>
                      <th className="bg-light text-dark" style={{ width: "22%" }}>
                        {leftKey}
                      </th>
                      <td style={{ width: "28%" }}>{formatValue(leftKey, record[leftKey])}</td>
                      {rightKey ? (
                        <>
                          <th className="bg-light text-dark" style={{ width: "22%" }}>
                            {rightKey}
                          </th>
                          <td style={{ width: "28%" }}>{formatValue(rightKey, record[rightKey])}</td>
                        </>
                      ) : (
                        <>
                          <th className="bg-light" style={{ width: "22%" }} />
                          <td style={{ width: "28%" }} />
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Approvers 1 to 10 */}
          <h6 className="text-uppercase fw-bold text-secondary small mb-2">Approvers</h6>
          <div className="table-responsive border rounded-3">
            <table className="table table-sm table-striped table-bordered align-middle mb-0 small">
              <thead className="table-light">
                <tr>
                  <th style={{ width: "24%" }}>Approver</th>
                  <th style={{ width: "33%" }}>Approver Code</th>
                  <th>Approver Name</th>
                </tr>
              </thead>
              <tbody>
                {APPROVER_NUMBERS.map((num) => (
                  <tr key={num}>
                    <td className="fw-semibold text-dark">Approver {num}</td>
                    <td>{formatValue(`Approver ${num}`, record[`Approver ${num}`])}</td>
                    <td>{formatValue(`Approver ${num} Name`, record[`Approver ${num} Name`])}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card-footer bg-light border-top py-2 px-4 text-end">
          <button type="button" className="btn btn-primary btn-sm px-4 fw-semibold" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

const WDCSub = () => {
  const { id } = useParams();
  const { token } = useSelector((state) => state.auth);

  const [records, setRecords] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(50);
  const [isLoading, setIsLoading] = useState(false);
  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState(INITIAL_FILTERS);
  const [selectedRecord, setSelectedRecord] = useState(null);

  const fetchWccList = useCallback(
    async (targetPage = page, targetLimit = limit, targetFilters = appliedFilters) => {
      if (!id || !token) return;

      setIsLoading(true);
      try {
        const params = new URLSearchParams({
          poNo: id,
          wccid: targetFilters.wccid.trim(),
          itemId: targetFilters.itemId.trim(),
          page: String(targetPage),
          limit: String(targetLimit),
        });

        const res = await apiCallBack("GET", `po/wdc/v2/wdcList?${params.toString()}`, null, token);
        if (res?.status) {
          const rows = Array.isArray(res?.data) ? res.data : [];
          setRecords(rows);
          setTotalCount(Number(res?.count ?? rows.length) || 0);
        } else {
          setRecords([]);
          setTotalCount(0);
          if (res?.message) toast.error(res.message);
        }
      } catch (error) {
        console.error("Error fetching WCC list:", error);
        setRecords([]);
        setTotalCount(0);
        toast.error("Failed to load WCC records.");
      } finally {
        setIsLoading(false);
      }
    },
    [id, token, page, limit, appliedFilters],
  );

  useEffect(() => {
    fetchWccList(page, limit, appliedFilters);
  }, [fetchWccList, page, limit, appliedFilters]);

  const groupedRecords = useMemo(() => {
    const groups = new Map();
    records.forEach((row) => {
      const key = String(row["WCC ID"] ?? "").trim() || "-";
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(row);
    });
    return Array.from(groups.entries());
  }, [records]);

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
  const totalTableCols = WCC_TABLE_COLUMNS.length + 1;

  return (
    <div className="d-flex flex-column flex-root">
      <div className="page d-flex flex-row flex-column-fluid">
        <SideBar />
        <div className="wrapper d-flex flex-column flex-row-fluid">
          <Header title={"WCC"} id={id} />
          <div className="content d-flex flex-column flex-column-fluid">
            <div className="post d-flex flex-column-fluid">
              <div className="container-fluid px-3 px-md-4">
                <WorkCompletionDocuments poNo={id} />
                <div className="card shadow-sm border-0">
                  <div className="card-header bg-white py-3 border-bottom d-flex align-items-center justify-content-between flex-wrap gap-2">
                    <div className="d-flex align-items-center gap-2">
                      <h5 className="card-title mb-0 fw-bold text-dark">WCC (Work Completion Certificate)</h5>
                      <span className="badge bg-primary-subtle text-primary border border-primary-subtle">
                        PO: {id}
                      </span>
                      <span className="badge bg-light text-dark border">
                        {totalCount} {totalCount === 1 ? "Record" : "Records"}
                      </span>
                    </div>

                    <div className="d-flex align-items-center gap-2">
                      <label htmlFor="wcc-page-limit" className="small text-muted mb-0">
                        Rows:
                      </label>
                      <select
                        id="wcc-page-limit"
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
                    </div>
                  </div>

                  <div className="card-body p-3">
                    {/* Filter Bar */}
                    <form onSubmit={handleSearchSubmit} className="bg-light border rounded-3 p-3 mb-3">
                      <div className="row g-2 align-items-end">
                        <div className="col-12 col-sm-4 col-md-3">
                          <label htmlFor="filter-wccid" className="form-label small fw-semibold mb-1">
                            WCC ID
                          </label>
                          <input
                            id="filter-wccid"
                            type="text"
                            className="form-control form-control-sm"
                            placeholder="Enter WCC ID"
                            value={filters.wccid}
                            onChange={(e) => setFilters((prev) => ({ ...prev, wccid: e.target.value }))}
                          />
                        </div>
                        <div className="col-12 col-sm-4 col-md-3">
                          <label htmlFor="filter-itemid" className="form-label small fw-semibold mb-1">
                            Item ID
                          </label>
                          <input
                            id="filter-itemid"
                            type="text"
                            className="form-control form-control-sm"
                            placeholder="Enter Item ID"
                            value={filters.itemId}
                            onChange={(e) => setFilters((prev) => ({ ...prev, itemId: e.target.value }))}
                          />
                        </div>
                        <div className="col-12 col-sm-4 col-md-3 d-flex gap-2">
                          <button
                            type="submit"
                            className="btn btn-primary btn-sm d-inline-flex align-items-center gap-1 fw-semibold"
                            disabled={isLoading}
                          >
                            <FaSearch /> Search
                          </button>
                          <button
                            type="button"
                            className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-1"
                            onClick={handleResetFilters}
                            disabled={isLoading}
                          >
                            <FaUndo /> Reset
                          </button>
                        </div>
                      </div>
                    </form>

                    {/* Grouped WCC Table */}
                    <div className="table-responsive">
                      <table className="table table-striped table-hover table-bordered align-middle mb-0 small">
                        <thead className="table-light">
                          <tr className="text-nowrap">
                            {WCC_TABLE_COLUMNS.map((col) => (
                              <th key={col}>{col}</th>
                            ))}
                            <th className="text-center">Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {isLoading ? (
                            <tr>
                              <td colSpan={totalTableCols}>
                                <SkeletonLoader col={totalTableCols} row={6} />
                              </td>
                            </tr>
                          ) : groupedRecords.length === 0 ? (
                            <tr>
                              <td colSpan={totalTableCols} className="text-center py-5 text-muted">
                                No WCC records found.
                              </td>
                            </tr>
                          ) : (
                            groupedRecords.map(([wccId, groupRows]) => (
                              <Fragment key={wccId}>
                                <tr className="bg_grey">
                                  <td colSpan={totalTableCols} className="fw-bold text-dark py-2">
                                    {wccId}
                                  </td>
                                </tr>
                                {groupRows.map((row, idx) => (
                                  <tr key={`${wccId}-${row["Item ID"] || idx}-${idx}`}>
                                    {WCC_TABLE_COLUMNS.map((col) => (
                                      <td key={col} className="text-nowrap">
                                        {formatValue(col, row[col])}
                                      </td>
                                    ))}
                                    <td className="text-center text-nowrap">
                                      <button
                                        type="button"
                                        className="btn btn-sm btn-primary d-inline-flex align-items-center gap-1 fw-semibold"
                                        onClick={() => setSelectedRecord(row)}
                                      >
                                        <FaEye /> View
                                      </button>
                                    </td>
                                  </tr>
                                ))}
                              </Fragment>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>

                    {/* Pagination */}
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
          </div>
          <Footer />
        </div>
      </div>

      <WccDetailsModal record={selectedRecord} onClose={() => setSelectedRecord(null)} />
    </div>
  );
};

export default WDCSub;
