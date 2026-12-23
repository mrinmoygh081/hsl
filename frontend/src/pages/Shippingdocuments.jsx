import React, { Fragment, useEffect, useState } from "react";
import Footer from "../components/Footer";
import SideBar from "../components/SideBar";
import Header from "../components/Header";
import { useParams } from "react-router-dom";
import { apiCallBack } from "../utils/fetchAPIs";
import { useSelector } from "react-redux";
import { toast } from "react-toastify";
import moment from "moment";
import { SUBMITTED } from "../constants/BGconstants";
import { checkTypeArr } from "../utils/smallFun";
import { formatDate, formatFilePath } from "../utils/getDateTimeNow";
import DynamicButton from "../Helpers/DynamicButton";
import FileUploadInfoIcon from "../Helpers/FileUploadInfoIcon";
import SkeletonLoader from "../loader/SkeletonLoader";
import { groupedByShippingdocu } from "../utils/groupedByReq";
import { clrLegend } from "../utils/clrLegend";
import { reConfirm } from "../utils/reConfirm";
import { DEPT_DESIGN, DEPT_RIC, DEPT_STORE, USER_VENDOR } from "../constants/userConstants";
import { DispatchClearanceBadge, useDispatchClearance } from "../components/DispatchClearance";
import { DISPATCH_FILE_ACCEPT, DISPATCH_FILE_TYPES } from "../constants/dispatchConstants";
import { SHIPPING_DOC_TYPES } from "../constants/docActionTypes";

const MAX_LOT_FILES = 20;

const Shippingdocuments = () => {
  const [isPopup, setIsPopup] = useState(false);
  const [data, setData] = useState([]);
  const [groupedIlms, setGroupeIlms] = useState([]);
  const { id } = useParams();

  const { user, token, userType } = useSelector((state) => state.auth);
  // To-Be 6.7/6.9: vendor uploads dispatch documents only after Design's dispatch clearance.
  // The Dealing Officer only views; Store / RIC take action.
  const { clearance, isCleared } = useDispatchClearance(id, token);
  // one lot = several documents (type + file) submitted under one reference no
  const emptyRow = () => ({ key: Math.random().toString(36).slice(2), type: "", file: null });
  const [lotRows, setLotRows] = useState([emptyRow()]);
  const [remarks, setRemarks] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const getData = async () => {
    try {
      const data = await apiCallBack("GET", `po/ListOfShippingDocuments?poNo=${id}`, null, token);
      if (data?.status) {
        setData(data?.data);
      }
    } catch (error) {
      console.error("Error fetching shipping documents:", error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (data && data.length > 0) {
      const gData = groupedByShippingdocu(data);
      setGroupeIlms(gData);
    }
  }, [data]);

  useEffect(() => {
    getData();
  }, [id, token]);

  const updateRow = (key, change) => setLotRows((rows) => rows.map((r) => (r.key === key ? { ...r, ...change } : r)));
  const closePopup = () => {
    setIsPopup(false);
    setLotRows([emptyRow()]);
    setRemarks("");
  };

  const submitLot = async () => {
    if (lotRows.some((r) => !r.type || !r.file)) return toast.warn("Please choose the document type and file of every row!");
    if (!remarks.trim()) return toast.warn("Remarks are required!");

    // purchasing_doc_no goes first: the server names the files with it
    const formDataToSend = new FormData();
    formDataToSend.append("purchasing_doc_no", id);
    formDataToSend.append("remarks", remarks);
    formDataToSend.append("status", SUBMITTED);
    formDataToSend.append("file_type_names", JSON.stringify(lotRows.map((r) => r.type)));
    lotRows.forEach((r) => formDataToSend.append("file", r.file));

    setIsSubmitting(true);
    try {
      const response = await apiCallBack("POST", "po/shippingDocuments/sdoc", formDataToSend, token);
      if (response?.status) {
        toast.success(response.message || "Shipping documents submitted successfully!");
        closePopup();
        getData();
      } else {
        toast.error(response?.message || "Failed to submit the shipping documents!");
      }
    } catch (error) {
      console.error("Error submitting shipping documents:", error);
      toast.error("An unexpected error occurred while submitting the documents.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <div className="d-flex flex-column flex-root">
        <div className="page d-flex flex-row flex-column-fluid">
          <SideBar />
          <div className="wrapper d-flex flex-column flex-row-fluid">
            <Header title={"Shipping Documents"} id={id} />
            <div className="content d-flex flex-column flex-column-fluid">
              <div className="post d-flex flex-column-fluid">
                <div className="container">
                  <div className="row g-5 g-xl-8">
                    <div className="col-12">
                      <div className="screen_header d-flex align-items-center gap-3 flex-wrap">
                        {/* Dispatch Clearance (Design) - Commented/Removed */}
                        {/* <DispatchClearanceBadge clearance={clearance} /> */}
                        {(user?.user_type === 1 || user?.user_type === USER_VENDOR) && (
                          <>
                            <button
                              onClick={() => setIsPopup(true)}
                              className="btn fw-bold btn-primary me-3"
                            >
                              ACTION
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="col-12">
                      <div className="card-body p-3">
                        <div className="tab-content">
                          <div className="table-responsive">
                            <table className="table table-striped table-bordered table_height">
                              <thead>
                                <tr className="border-0">
                                  <th>DateTime</th>
                                  <th>Shipping Documents</th>
                                  <th>Action Type</th>
                                  <th>Action By</th>
                                  <th className="min-w-150px">Remarks</th>
                                  <th className="min-w-150px">Status</th>
                                  {/* {(user.department_id === DEPT_STORE || user.department_id === DEPT_RIC || user.department_id === DEPT_DESIGN) && <th>Action</th>} */}
                                </tr>
                              </thead>
                              <tbody style={{ maxHeight: "100%" }}>
                                {isLoading ? (
                                  <>
                                    <tr></tr>
                                    <tr>
                                      <td colSpan={10}>
                                        <SkeletonLoader col={6} row={7} />
                                      </td>
                                    </tr>
                                  </>
                                ) : (
                                  <>
                                    {Object.keys(groupedIlms).map((it, index) => {
                                      let items = groupedIlms[it];
                                      let firstItem = items[0];
                                      return (
                                        <Fragment key={index}>
                                          <tr>
                                            <td colSpan={6}>
                                              <b>{it}</b>
                                            </td>
                                            {/* Action button for other departments commented: other departments view only */}
                                            {/* {(user.department_id === DEPT_STORE || user.department_id === DEPT_RIC || user.department_id === DEPT_DESIGN) &&
                                              firstItem.status === "SUBMITTED" && (
                                                <td>
                                                  <button
                                                    onClick={() => {
                                                      setIsPopup(true);
                                                      setreferenceNo(firstItem.reference_no);
                                                    }}
                                                    className="btn fw-bold btn-primary mx-3"
                                                  >
                                                    ACTION
                                                  </button>
                                                </td>
                                              )} */}
                                          </tr>
                                          {items.map((item, i) => (
                                            <tr key={i}>
                                              <td
                                                style={{
                                                  border: "none",
                                                  background: "none",
                                                }}
                                              >
                                                {formatDate(item?.created_at)}
                                              </td>
                                              <td>
                                                {item.file_name && (
                                                  <a href={formatFilePath(item.file_path)} target="_blank" rel="noreferrer">
                                                    View File
                                                  </a>
                                                )}
                                              </td>
                                              <td>{item?.file_type_name}</td>
                                              <td>{item?.updated_by}</td>
                                              <td>{item?.remarks}</td>
                                              <td className={`${clrLegend(item?.status)} bold`}>{item.status}</td>
                                            </tr>
                                          ))}
                                        </Fragment>
                                      );
                                    })}
                                  </>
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
            </div>
            <Footer />
          </div>
        </div>
      </div>

      {/* vendor */}
      {(user?.user_type === USER_VENDOR || user?.user_type === 1 || userType === 1) && (
        <div className={isPopup ? "popup active" : "popup"}>
          <div className="card card-xxl-stretch mb-5 mb-xxl-8">
            <div className="card-header border-0 pt-5 pb-3">
              <h3 className="card-title align-items-start flex-column">
                <span className="card-label fw-bold fs-3 mb-1">Upload Shipping Documents</span>
              </h3>
              <button className="btn fw-bold btn-danger" onClick={closePopup}>
                Close
              </button>
            </div>
            <form onSubmit={(e) => e.preventDefault()}>
              <div className="row">
                <div className="col-12">
                  <p className="text-muted mb-2">All documents of this lot get one reference number.</p>
                  {lotRows.map((row, i) => (
                    <div className="row align-items-end mb-3" key={row.key}>
                      <div className="col-md-5 col-12">
                        <label className="form-label" htmlFor={`sd_type_${row.key}`}>
                          Document Type <span className="mandatorystart">*</span>
                        </label>
                        <select id={`sd_type_${row.key}`} className="form-select" value={row.type} onChange={(e) => updateRow(row.key, { type: e.target.value })}>
                          <option value="">Select...</option>
                          {SHIPPING_DOC_TYPES.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="col-md-5 col-12">
                        <label className="form-label d-flex align-items-center gap-2" htmlFor={`sd_file_${row.key}`}>
                          Shipping Documents File <span className="mandatorystart">*</span>
                          <FileUploadInfoIcon allowedTypes={DISPATCH_FILE_TYPES} />
                        </label>
                        <input
                          id={`sd_file_${row.key}`}
                          type="file"
                          className="form-control"
                          accept={DISPATCH_FILE_ACCEPT}
                          onChange={(e) => updateRow(row.key, { file: e.target.files[0] || null })}
                        />
                      </div>
                      <div className="col-md-2 col-12">
                        {lotRows.length > 1 && (
                          <button type="button" className="btn btn-danger btn-sm" onClick={() => setLotRows((rows) => rows.filter((r) => r.key !== row.key))} aria-label={`Remove document ${i + 1}`}>
                            Remove
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                  {lotRows.length < MAX_LOT_FILES && (
                    <button type="button" className="btn btn-light-primary btn-sm mb-3" onClick={() => setLotRows((rows) => [...rows, emptyRow()])}>
                      + Add Document
                    </button>
                  )}
                </div>
                <div className="col-12">
                  <div className="mb-3">
                    <label className="form-label" htmlFor="sd_remarks">
                      Remarks
                    </label>
                    &nbsp;&nbsp;
                    <span className="mandatorystart">*</span>
                    <textarea id="sd_remarks" rows="4" className="form-control" value={remarks} onChange={(e) => setRemarks(e.target.value)}></textarea>
                  </div>
                </div>
                <div className="col-12">
                  <div className="mb-3 d-flex justify-content-between">
                    <DynamicButton label="SUBMIT" onClick={submitLot} className="btn fw-bold btn-primary" disabled={isSubmitting} />
                  </div>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* store  ric*/}
    </>
  );
};

export default Shippingdocuments;
