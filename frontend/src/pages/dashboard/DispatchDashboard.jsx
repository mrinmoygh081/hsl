import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import ReactPaginate from "react-paginate";
import { FiSearch } from "react-icons/fi";
import MainHeader from "../../components/MainHeader";
import Footer from "../../components/Footer";
import SkeletonLoader from "../../loader/SkeletonLoader";
import { apiCallBack } from "../../utils/fetchAPIs";
import { formatDate } from "../../utils/getDateTimeNow";
import { clrLegend } from "../../utils/clrLegend";
import useDebounce from "../../customhooks/useDebounce";
import { poHandler } from "../../redux/slices/poSlice";
import { MSME, MsmeBadge } from "../../components/Msme";

const TABS = [
  ["All", "All Vendors"],
  [MSME, "MSME Vendors"],
];

// To-Be 6.9: dispatch documents across POs for Store / Inspection to plan unloading, JRI and GRN.
// MSME vendors get their own tab so they can be expedited.
const DispatchDashboard = () => {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const { token } = useSelector((state) => state.auth);
  const [tab, setTab] = useState("All");
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(10);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const debouncedSearch = useDebounce(search, 800);

  useEffect(() => {
    if (!token) return;
    (async () => {
      setLoading(true);
      try {
        const vt = tab !== "All" ? `&vendor_type=${tab}` : "";
        const res = await apiCallBack("GET", `po/shippingDocuments/dashboard?pageNo=${page + 1}&pageSize=${pageSize}&search=${encodeURIComponent(debouncedSearch)}${vt}`, null, token);
        setRows(res?.status && Array.isArray(res.data) ? res.data : []);
        setTotal(Number(res?.count) || 0);
      } catch (error) {
        console.error("Error fetching dispatch documents:", error);
        setRows([]);
      } finally {
        setLoading(false);
      }
    })();
  }, [token, tab, page, pageSize, debouncedSearch]);

  const openPo = (poNumber) => {
    dispatch(poHandler({ poNumber }));
    navigate(`/shipping-documents/${poNumber}`);
  };

  return (
    <div className="d-flex flex-column flex-row-fluid">
      <div className="page d-flex flex-row flex-column-fluid">
        <div className="d-flex flex-column flex-row-fluid">
          <MainHeader title="Dispatch Documents" />
          <div className="card">
            <div className="d-flex align-items-end justify-content-between flex-wrap gap-3 m-3">
              <ul className="nav nav-tabs">
                {TABS.map(([key, label]) => (
                  <li className="nav-item" key={key}>
                    <button
                      className={`nav-link ${tab === key ? "active fw-bold" : ""}`}
                      onClick={() => {
                        setTab(key);
                        setPage(0);
                      }}
                    >
                      {label}
                    </button>
                  </li>
                ))}
              </ul>
              <div className="d-flex align-items-end gap-2">
                <div className="input_search">
                  <input
                    type="text"
                    className="form-control"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(0);
                    }}
                    placeholder="Search PO / reference / vendor"
                  />
                  <button className="search_btn">
                    <FiSearch />
                  </button>
                </div>
                <select
                  className="form-select"
                  style={{ width: "90px" }}
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(0);
                  }}
                >
                  {[10, 20, 50, 100].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="table-responsive">
              <table className="table table-striped table-bordered table_height">
                <thead>
                  <tr className="border-0">
                    <th>Reference No</th>
                    <th>PO Number</th>
                    <th>Vendor</th>
                    <th>Document</th>
                    <th>Status</th>
                    <th>Date</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={6}>
                        <SkeletonLoader col={6} row={5} />
                      </td>
                    </tr>
                  ) : !rows.length ? (
                    <tr>
                      <td colSpan={6} className="text-center">
                        No dispatch documents.
                      </td>
                    </tr>
                  ) : (
                    rows.map((r) => (
                      <tr key={r.reference_no}>
                        <td>{r.reference_no}</td>
                        <td>
                          <button className="btn_simple text-primary text-decoration-underline" onClick={() => openPo(r.purchasing_doc_no)}>
                            {r.purchasing_doc_no}
                          </button>
                        </td>
                        <td>
                          {r.vendor_name || r.vendor_code || "--"}
                          <MsmeBadge row={r} />
                        </td>
                        <td>{r.file_type_name || "--"}</td>
                        <td className={`${clrLegend(r.status)} fw-bold`}>{r.status || "--"}</td>
                        <td>{formatDate(r.created_at)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            {total > pageSize && (
              <ReactPaginate
                previousLabel="<"
                nextLabel=">"
                pageCount={Math.ceil(total / pageSize)}
                forcePage={page}
                onPageChange={(e) => setPage(e.selected)}
                containerClassName="pagination justify-content-center"
                pageClassName="page-item"
                pageLinkClassName="page-link"
                previousClassName="page-item"
                previousLinkClassName="page-link"
                nextClassName="page-item"
                nextLinkClassName="page-link"
                activeClassName="active"
              />
            )}
          </div>
          <Footer />
        </div>
      </div>
    </div>
  );
};

export default DispatchDashboard;
