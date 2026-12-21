import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { useSelector } from "react-redux";
import ReactPaginate from "react-paginate";
import { toast } from "react-toastify";
import { FaSearch, FaUndo } from "react-icons/fa";
import Footer from "../components/Footer";
import SideBar from "../components/SideBar";
import Header from "../components/Header";
import SkeletonLoader from "../loader/SkeletonLoader";
import { apiCallBack } from "../utils/fetchAPIs";

const INITIAL_FILTERS = {
  wccid: "",
  itemId: "",
};

const WCC_COLUMNS = [
  "WCC ID",
  "PO Number",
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
  "Service",
  "Service Details",
  "Fine",
  "Fine Remarks",
  "PBG Amount",
  "Guarantee Date",
  "Header Remarks",
  "Activity Code",
  "Text",
  "UOM",
  "Actual Quantity",
  "Allocated Quantity",
  "Percentage Completion",
  "Scheduled Completion Date",
  "Actual Start Date",
  "Actual Completion Date",
  "Item Remarks",
  "Approver 1",
  "Approver 2",
  "Approver 3",
  "Approver 4",
  "Created By",
  "Created On",
  "Created At",
  "Last Changed At",
];

const EPOCH_COLUMNS = new Set(["Created At", "Last Changed At"]);
const DATE_COLUMNS = new Set([
  "Extension Date",
  "Guarantee Date",
  "Scheduled Completion Date",
  "Actual Start Date",
  "Actual Completion Date",
  "Created On",
]);

const formatCellValue = (column, rawValue, row) => {
  const approverMatch = column.match(/^Approver (\d+)$/);
  if (approverMatch && row) {
    const idx = approverMatch[1];
    const code = String(row[`Approver ${idx}`] ?? "").trim();
    const name = String(row[`Approver ${idx} Name`] ?? "").trim();
    if (name && code) return `${name}(${code})`;
    return name || code || "-";
  }

  if (rawValue === null || rawValue === undefined) return "-";
  const text = String(rawValue).trim();
  if (!text) return "-";

  if (text.toUpperCase() === "Y") return "Yes";
  if (text.toUpperCase() === "N") return "No";

  if (EPOCH_COLUMNS.has(column) && /^\d+$/.test(text)) {
    const num = Number(text);
    if (!num) return "-";
    const ms = text.length <= 10 ? num * 1000 : num;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? text : d.toLocaleDateString("en-GB").replace(/\//g, "-");
  }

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

  return (
    <div className="d-flex flex-column flex-root">
      <div className="page d-flex flex-row flex-column-fluid">
        <SideBar />
        <div className="wrapper d-flex flex-column flex-row-fluid">
          <Header title={"WCC"} id={id} />
          <div className="content d-flex flex-column flex-column-fluid">
            <div className="post d-flex flex-column-fluid">
              <div className="container-fluid px-3 px-md-4">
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

                    {/* View-only WCC Table */}
                    <div className="table-responsive">
                      <table className="table table-striped table-hover table-bordered align-middle mb-0 small">
                        <thead className="table-light">
                          <tr className="text-nowrap">
                            <th className="text-center">#</th>
                            {WCC_COLUMNS.map((col) => (
                              <th key={col}>{col}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {isLoading ? (
                            <tr>
                              <td colSpan={WCC_COLUMNS.length + 1}>
                                <SkeletonLoader col={10} row={6} />
                              </td>
                            </tr>
                          ) : records.length === 0 ? (
                            <tr>
                              <td colSpan={WCC_COLUMNS.length + 1} className="text-center py-5 text-muted">
                                No WCC records found.
                              </td>
                            </tr>
                          ) : (
                            records.map((row, index) => (
                              <tr key={`${row["WCC ID"] || "wcc"}-${row["Item ID"] || index}-${index}`}>
                                <td className="text-center text-muted">{(page - 1) * limit + index + 1}</td>
                                {WCC_COLUMNS.map((col) => (
                                  <td key={col} className="text-nowrap">
                                    {formatCellValue(col, row[col], row)}
                                  </td>
                                ))}
                              </tr>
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
    </div>
  );
};

export default WDCSub;
