import React, { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { useSelector } from "react-redux";
import { toast } from "react-toastify";
import Footer from "../components/Footer";
import SideBar from "../components/SideBar";
import Header from "../components/Header";
import SkeletonLoader from "../loader/SkeletonLoader";
import DynamicButton from "../Helpers/DynamicButton";
import { apiCallBack } from "../utils/fetchAPIs";
import { checkTypeArr } from "../utils/smallFun";
import { formatDate, formatFilePath } from "../utils/getDateTimeNow";
import { clrLegend } from "../utils/clrLegend";
import { USER_VENDOR } from "../constants/userConstants";
import { DISPATCH_FILE_ACCEPT, QR_STATUS_REJECTED, QR_STATUS_RELEASED, QR_STATUS_REQUESTED } from "../constants/dispatchConstants";
import { DispatchClearanceBadge, useDispatchClearance } from "../components/DispatchClearance";
import { groupedByRefNo } from "../utils/groupedByReq";

const parseItems = (raw) => {
  try {
    const v = typeof raw === "string" ? JSON.parse(raw) : raw;
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};

// To-Be 6.8: vendor requests the QR / Bar code with dispatching items + draft invoice; the DO uploads the QR document.
const DispatchQr = () => {
  const { id } = useParams();
  const { user, token } = useSelector((state) => state.auth);
  const isVendor = user?.user_type === USER_VENDOR || user?.user_type === 1;
  const { clearance, isCleared } = useDispatchClearance(id, token);

  const [rows, setRows] = useState([]);
  const [poLines, setPoLines] = useState([]);
  const [isDO, setIsDO] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  // vendor request form
  const [isRequestOpen, setIsRequestOpen] = useState(false);
  const [qty, setQty] = useState({});
  const [draftInvoiceNo, setDraftInvoiceNo] = useState("");
  const [requestRemarks, setRequestRemarks] = useState("");
  const draftFileRef = useRef(null);

  // DO action form
  const [actionRef, setActionRef] = useState(null);
  const [actionRemarks, setActionRemarks] = useState("");
  const qrFileRef = useRef(null);

  const getData = async () => {
    setIsLoading(true);
    try {
      const [list, details] = await Promise.all([
        apiCallBack("GET", `po/dispatchQr/list?poNo=${id}`, null, token),
        apiCallBack("GET", `po/details?id=${id}`, null, token),
      ]);
      setRows(list?.status && Array.isArray(list.data) ? list.data : []);
      const po = details?.data?.[0];
      setPoLines(checkTypeArr(po?.materialResult) ? po.materialResult : []);
      setIsDO(Boolean(po?.isDO));
    } catch (error) {
      console.error("Error fetching QR data:", error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (id && token) getData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, token]);

  // Grouped data: handles both pre-grouped backend format { reference_no, history: [...] } and flat row arrays
  const groupedData = useMemo(() => {
    if (!rows.length) return {};
    if (rows[0]?.history && Array.isArray(rows[0].history)) {
      return rows.reduce((acc, g) => {
        if (g?.reference_no) {
          acc[g.reference_no] = Array.isArray(g.history) ? g.history : [];
        }
        return acc;
      }, {});
    }
    return groupedByRefNo(rows);
  }, [rows]);

  const submitForm = async (fields, file) => {
    const fd = new FormData();
    fd.append("purchasing_doc_no", id); // must precede the file for the upload middleware
    Object.entries(fields).forEach(([k, v]) => v !== undefined && v !== null && fd.append(k, v));
    if (file) fd.append("file", file);
    const res = await apiCallBack("POST", "po/dispatchQr/qrSubmit", fd, token);
    if (res?.status) {
      toast.success(res.message);
      getData();
      return true;
    }
    toast.error(res?.message || "Failed");
    return false;
  };

  const handleRequest = async () => {
    const items = poLines
      .filter((l) => Number(qty[l.material_item_number]) > 0)
      .map((l) => ({
        po_lineitem: l.material_item_number,
        item_code: l.material_code || l.MATNR || "",
        mat_desc: l.mat_description,
        unit: l.material_unit,
        quantity: Number(qty[l.material_item_number]),
      }));
    if (!items.length) return toast.warn("Please enter the dispatch quantity for at least one item.");
    const file = draftFileRef.current?.files?.[0];
    if (!file) return toast.warn("Please upload the draft invoice.");
    const ok = await submitForm({ items: JSON.stringify(items), draft_invoice_no: draftInvoiceNo, remarks: requestRemarks }, file);
    if (ok) {
      setIsRequestOpen(false);
      setQty({});
      setDraftInvoiceNo("");
      setRequestRemarks("");
      if (draftFileRef.current) draftFileRef.current.value = null;
    }
  };

  const handleDoAction = async (statusToSubmit = QR_STATUS_RELEASED) => {
    if (!actionRemarks.trim()) {
      return toast.warn("Please enter remarks.");
    }

    const file = qrFileRef.current?.files?.[0];
    if (statusToSubmit === QR_STATUS_RELEASED && !file) {
      return toast.warn("Please upload the QR / Bar code document (PDF, JPEG, or ZIP) for release.");
    }

    const fd = new FormData();
    fd.append("purchasing_doc_no", id);
    fd.append("reference_no", actionRef);
    fd.append("status", statusToSubmit);
    fd.append("remarks", actionRemarks || "");
    if (file) fd.append("file", file);

    const res = await apiCallBack("POST", "po/dispatchQr/review", fd, token);
    if (res?.status) {
      toast.success(res.message);
      setActionRef(null);
      setActionRemarks("");
      if (qrFileRef.current) qrFileRef.current.value = null;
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
            <Header title={"QR / Bar Code Release"} id={id} />
            <div className="content d-flex flex-column flex-column-fluid">
              <div className="post d-flex flex-column-fluid">
                <div className="container">
                  <div className="row g-5 g-xl-8">
                    <div className="col-12">
                      <div className="screen_header d-flex align-items-center gap-3 flex-wrap">
                        {/* Dispatch Clearance (Design) - Commented */}
                        {/* <DispatchClearanceBadge clearance={clearance} /> */}
                        {isVendor && (
                          <button
                            className="btn fw-bold btn-primary"
                            onClick={() => setIsRequestOpen(true)}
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
                                <th>Dispatching Items</th>
                                <th>Draft Invoice</th>
                                <th>File</th>
                                <th>Status</th>
                                <th>Remarks</th>
                                <th>Action By</th>
                                {isDO && !isVendor && <th>Action</th>}
                              </tr>
                            </thead>
                            <tbody>
                              {isLoading ? (
                                <tr>
                                  <td colSpan={isDO && !isVendor ? 8 : 7}>
                                    <SkeletonLoader col={isDO && !isVendor ? 8 : 7} row={4} />
                                  </td>
                                </tr>
                              ) : !Object.keys(groupedData).length ? (
                                <tr>
                                  <td colSpan={isDO && !isVendor ? 8 : 7} className="text-center">
                                    No QR / Bar code request yet.
                                  </td>
                                </tr>
                              ) : (
                                Object.keys(groupedData).map((refNo, idx) => {
                                  const items = groupedData[refNo] || [];
                                  return (
                                    <React.Fragment key={refNo || idx}>
                                      <tr className="table-light" style={{ backgroundColor: "#f2f4f8" }}>
                                        <td colSpan={7}>
                                          <b>{refNo}</b>
                                        </td>
                                        {isDO && !isVendor && (
                                          <td className="text-center">
                                            <button
                                              className="btn btn-sm btn-primary fw-bold"
                                              onClick={() => setActionRef(refNo)}
                                            >
                                              ACTION
                                            </button>
                                          </td>
                                        )}
                                      </tr>
                                      {items.map((r, itemIdx) => (
                                        <tr key={r.id || itemIdx}>
                                          <td>{formatDate(r.created_at)}</td>
                                          <td>
                                            {parseItems(r.items).map((i) => (
                                              <div key={i.po_lineitem}>
                                                {i.po_lineitem} - {i.mat_desc}: <b>{i.quantity}</b> {i.unit}
                                              </div>
                                            ))}
                                          </td>
                                          <td>{r.draft_invoice_no || "--"}</td>
                                          <td>
                                            {r.file_path ? (
                                              <a href={formatFilePath(r.file_path)} target="_blank" rel="noreferrer">
                                                {r.status === QR_STATUS_RELEASED ? "QR / Bar Code" : "Draft Invoice"}
                                              </a>
                                            ) : (
                                              "--"
                                            )}
                                          </td>
                                          <td className={`${clrLegend(r.status)} fw-bold`}>{r.status}</td>
                                          <td>{r.remarks || "--"}</td>
                                          <td>
                                            {r.updated_by || "--"} {r.created_by_id ? `(${r.created_by_id})` : ""}
                                          </td>
                                          {isDO && !isVendor && <td></td>}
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

      {/* Vendor: request QR with dispatching items */}
      {isVendor && (
        <div
          className={isRequestOpen ? "popup active" : "popup"}
          style={{ width: "min(850px, 95vw)", maxWidth: "850px" }}
        >
          <div className="card card-xxl-stretch mb-5 mb-xxl-8">
            <div className="card-header border-0 pt-5 pb-3">
              <h3 className="card-title">
                <span className="card-label fw-bold fs-3 mb-1">REQUEST QR / BAR CODE</span>
              </h3>
              <button className="btn fw-bold btn-danger" onClick={() => setIsRequestOpen(false)}>
                Close
              </button>
            </div>
            <form onSubmit={(e) => e.preventDefault()}>
              <div className="row pb-4">
                <div className="col-12 mb-3">
                  <div className="table-responsive border rounded">
                    <table className="table table-bordered table-striped align-middle mb-0">
                      <thead className="table-light">
                        <tr>
                          <th className="text-center" style={{ width: "60px" }}>SL No</th>
                          <th style={{ width: "130px" }}>Item Code</th>
                          <th>Material</th>
                          <th className="text-center" style={{ width: "130px" }}>PO Qty</th>
                          <th className="text-center" style={{ width: "140px" }}>Dispatch Qty</th>
                        </tr>
                      </thead>
                      <tbody>
                        {poLines.map((l, index) => (
                          <tr key={l.material_item_number || index}>
                            <td className="text-center">{index + 1}</td>
                            <td>{l.material_code || l.MATNR || "--"}</td>
                            <td>{l.mat_description || "--"}</td>
                            <td className="text-center">
                              {l.material_quantity} {l.material_unit}
                            </td>
                            <td style={{ width: "140px" }}>
                              <input
                                type="number"
                                min="0"
                                className="form-control form-control-sm text-end"
                                placeholder="Enter Qty"
                                value={qty[l.material_item_number] ?? ""}
                                onChange={(e) => setQty((prev) => ({ ...prev, [l.material_item_number]: e.target.value }))}
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="col-md-6 col-12 mb-3">
                  <label className="form-label fw-semibold">Draft Invoice No</label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="Enter Draft Invoice No"
                    value={draftInvoiceNo}
                    onChange={(e) => setDraftInvoiceNo(e.target.value)}
                  />
                </div>

                <div className="col-md-6 col-12 mb-3">
                  <label className="form-label fw-semibold">
                    Draft Invoice <span className="mandatorystart">*</span>
                  </label>
                  <input type="file" className="form-control" accept={DISPATCH_FILE_ACCEPT} ref={draftFileRef} />
                </div>

                <div className="col-12 mb-3">
                  <label className="form-label fw-semibold">Remarks</label>
                  <textarea
                    rows="3"
                    className="form-control"
                    placeholder="Enter Remarks"
                    value={requestRemarks}
                    onChange={(e) => setRequestRemarks(e.target.value)}
                  />
                </div>

                <div className="col-12 mt-2">
                  <div className="d-flex justify-content-end gap-2">
                    <button
                      type="button"
                      className="btn btn-secondary fw-bold"
                      onClick={() => setIsRequestOpen(false)}
                    >
                      CANCEL
                    </button>
                    <DynamicButton
                      label="SUBMIT"
                      onClick={handleRequest}
                      className="btn fw-bold btn-primary px-5"
                    />
                  </div>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DO: release QR document */}
      {isDO && !isVendor && (
        <div
          className={actionRef ? "popup active" : "popup"}
          style={{ width: "min(650px, 95vw)", maxWidth: "650px" }}
        >
          <div className="card card-xxl-stretch mb-5 mb-xxl-8">
            <div className="card-header border-0 pt-5 pb-3">
              <h3 className="card-title">
                <span className="card-label fw-bold fs-3 mb-1">QR / Bar Code - {actionRef}</span>
              </h3>
              <button className="btn fw-bold btn-danger" onClick={() => setActionRef(null)}>
                Close
              </button>
            </div>
            <form onSubmit={(e) => e.preventDefault()}>
              <div className="row pb-4">
                <div className="col-12 mb-3">
                  <label className="form-label fw-semibold">
                    File (PDF, JPEG or ZIP)
                  </label>
                  <input type="file" className="form-control" accept=".pdf,.jpg,.jpeg,.png,.zip" ref={qrFileRef} />
                </div>

                <div className="col-12 mb-3">
                  <label className="form-label fw-semibold">
                    Remarks <span className="mandatorystart">*</span>
                  </label>
                  <textarea
                    rows="3"
                    className="form-control"
                    placeholder="Enter Remarks"
                    value={actionRemarks}
                    onChange={(e) => setActionRemarks(e.target.value)}
                  />
                </div>

                <div className="col-12 mt-2">
                  <div className="d-flex justify-content-end gap-2">
                    <button
                      type="button"
                      className="btn btn-secondary fw-bold"
                      onClick={() => setActionRef(null)}
                    >
                      CANCEL
                    </button>
                    <DynamicButton
                      label="REJECT"
                      onClick={() => handleDoAction(QR_STATUS_REJECTED)}
                      className="btn fw-bold btn-danger px-4"
                    />
                    <DynamicButton
                      label="RELEASED"
                      onClick={() => handleDoAction(QR_STATUS_RELEASED)}
                      className="btn fw-bold btn-primary px-4"
                    />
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

export default DispatchQr;
