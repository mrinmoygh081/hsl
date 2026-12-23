import React, { Fragment, useEffect, useState } from "react";
import SideBar from "../components/SideBar";
import Header from "../components/Header";
import Footer from "../components/Footer";
import { useParams } from "react-router-dom";
import { apiCallBack } from "../utils/fetchAPIs";
import { useDispatch, useSelector } from "react-redux";
import { doHandler, poRemoveHandler } from "../redux/slices/poSlice";
import { toast } from "react-toastify";
import axios from "axios";
import { clrLegend } from "../utils/clrLegend";
import { logOutFun } from "../utils/logOutFun";
import { logoutHandler } from "../redux/slices/loginSlice";
import FileUploadInfoIcon from "../Helpers/FileUploadInfoIcon";
import { MdCloudDownload } from "react-icons/md";
import { checkTypeArr } from "../utils/smallFun";
import { formatDate } from "../utils/getDateTimeNow";
import DynamicButton from "../Helpers/DynamicButton";

// Every contractual milestone date SAP sends in zpo_milestone; flag links the ones OVMS tracks to their status
const TIMELINE_MILESTONES = [
  { flag: "01", label: "BG", dateKey: "bg_date", ackLabel: "BG ACKNOWLEDGEMENT DATE" },
  { label: "ADVANCE BG", dateKey: "abg_date" },
  { flag: "02", label: "DRAWING", dateKey: "draw_date", ackLabel: "DRAWING ACKNOWLEDGEMENT DATE" },
  { flag: "03", label: "QAP", dateKey: "qap_date", ackLabel: "QAP ACKNOWLEDGEMENT DATE" },
  { label: "INSPECTION", dateKey: "ins_date" },
  { flag: "04", label: "ILMS", dateKey: "ilms_date", ackLabel: "ILMS ACKNOWLEDGEMENT DATE" },
  { label: "SHIPPING", dateKey: "ship_date" },
  { label: "DISPATCH", dateKey: "dispatch_date" },
  { label: "JRI", dateKey: "jri_date" },
];

const getStatusText = (currentStatus, flag) => {
  if (!currentStatus) return "";
  if (typeof currentStatus === "string") return currentStatus;
  if (typeof currentStatus === "object") {
    const val = flag ? currentStatus[flag] : Object.values(currentStatus)[0];
    return typeof val === "string" ? val : "";
  }
  return "";
};

const PODetails = () => {
  const dispatch = useDispatch();
  const [poDetails, setPoDetails] = useState([]);
  const [file, setFile] = useState(null);
  const { id } = useParams();
  const { token } = useSelector((state) => state.auth);
  const [isPopup, setIsPopup] = useState(false);
  const [loading, setLoading] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);

  window.addEventListener("popstate", () => {
    dispatch(poRemoveHandler());
  });

  useEffect(() => {
    (async () => {
      if (id) {
        const data = await apiCallBack("GET", `po/details?id=${id}`, null, token);
        if (data?.status) {
          setPoDetails(data?.data || []);
          dispatch(doHandler(data?.data?.[0].isDO));
        } else if (data?.response?.data?.message === "INVALID_EXPIRED_TOKEN") {
          logOutFun(dispatch, logoutHandler, poRemoveHandler);
        }
      }
    })();
  }, [id, token]);

  const handleFileChange = (e) => {
    const selectedFile = e.target.files[0];
    setFile(selectedFile);
  };

  const handleUploadTNCMinutes = async (event) => {
    event.preventDefault();
    setLoading(true); // Start loading

    try {
      const formData = new FormData();
      formData.append("purchasing_doc_no", id);
      formData.append("file", file);

      const response = await apiCallBack("POST", "upload/tncminutes", formData, token);

      if (response.status === true) {
        toast.success("TNC Minutes uploaded successfully!");
        setIsPopup(false);
      } else {
        toast.error("TNC Minutes not uploaded! Please try again.");
      }
    } catch (error) {
      console.error("Error uploading TNC Minutes:", error.message);
      toast.error("Error uploading TNC Minutes. Please try again.");
    } finally {
      setLoading(false); // Stop loading
    }
  };
  // Stop loading
  const handleViewTNCMinutes = async () => {
    try {
      // Step 1: Fetch file info JSON
      const apiUrl = `${process.env.REACT_APP_PDF_URL}/api/v1/po/download/tnc?purchesing_doc_no=${id}`;
      console.log("Fetching:", apiUrl);

      const infoResponse = await axios.get(apiUrl, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      // Check if API returned data correctly
      if (!infoResponse.data?.data || infoResponse.data.data.length === 0) {
        toast.warn("TNC Minutes not found!");
        return;
      }

      // Extract file path
      let filePath = infoResponse.data.data[0].full_file_path;

      // Replace backslash with forward slash
      filePath = filePath.replace(/\\/g, "/");

      // Final PDF URL
      const pdfUrl = `${process.env.REACT_APP_PDF_URL}/${filePath}`;
      console.log("PDF URL:", pdfUrl);

      // Direct open – NO BLOB
      window.open(pdfUrl, "_blank");
    } catch (error) {
      console.error("Error viewing TNC Minutes:", error);
      toast.error("Unable to view TNC Minutes. Please try again later.");
    }
  };

  const isLanEnv =
    String(process.env.REACT_APP_SERVER_ENV || "")
      .trim()
      .toUpperCase() === "LAN";

  const handleSyncLatestPO = async () => {
    if (isSyncing) return;
    setIsSyncing(true);
    try {
      const response = await apiCallBack("GET", `po/download/syncLatestPo?po=${id}`, null, token);
      if (response?.status) {
        toast.success(response?.message || "PO PDF synchronized successfully from SAP.");
      } else {
        toast.error(response?.message || "Unable to synchronize PO PDF from SAP.");
      }
    } catch (error) {
      console.error("Error syncing latest PO:", error.message);
      toast.error(error?.message || "Unable to synchronize PO PDF from SAP.");
    } finally {
      setIsSyncing(false);
    }
  };

  const handleDownloadSAPPO = async () => {
    try {
      const response = await apiCallBack("GET", `po/download/latestDocFile?poNo=${id}`, null, token);
      if (response?.status) {
        const url = `${process.env.REACT_APP_ROOT_URL}uploads/po/${response?.data[0].file_name}`;
        window.open(url, "_blank");
      }
    } catch (error) {
      console.error("Error downloading SAP PO:", error.message);
      toast.warn("PO DOCUMENT NOT AVAILABLE.");
    }
  };

  // const getData = async () => {
  //   try {
  //     const data = await apiCallBack("GET", `po/download/getPoFileList?poNo=${id}`, null, token);
  //     console.log(data);
  //     if (data?.status) {
  //       if (data?.data && data?.data.length > 0) {
  //         navigate(`/poarchive/${id}`);
  //       } else {
  //         toast.warn("PO AMMENDMENT NOT AVAILABLE.");
  //       }
  //     }
  //   } catch (error) {
  //     console.error("Error fetching drawing list:", error);
  //   }
  // };

  return (
    <>
      <main>
        <div className="d-flex flex-column flex-root">
          <div className="page d-flex flex-row flex-column-fluid">
            <SideBar id={id} />
            <div className="wrapper d-flex flex-column flex-row-fluid">
              <Header title={""} id={id} />
              <div className="content d-flex flex-column flex-column-fluid" id="kt_content">
                <div className="post d-flex flex-column-fluid">
                  <div className="container-xxl">
                    <div className="row g-5 g-xl-8">
                      <div className="col-12">
                        <div className="screen_header">
                          <div className="screen_header_top"></div>
                        </div>
                        <div>
                          <div className="d-flex align-items-center pb-3 justify-content-between">
                            <h1>Purchase Order Details</h1>
                            <div className="d-flex">
                              {console.log("poDetails", poDetails)}
                              {/* <button
                                className="btn btn-primary me-3"
                                onClick={() => setIsPopup(true)}
                                style={{
                                  display: checkTypeArr(poDetails) && poDetails?.[0]?.isDO ? "inline-block" : "none",
                                }}
                              >
                                Upload TNC Minutes
                              </button>
                              <button className="btn btn-primary me-2" onClick={handleViewTNCMinutes}>
                                Document Attachement
                              </button> */}
                              {isLanEnv && (
                                <button type="button" className="btn btn-primary me-2" onClick={handleSyncLatestPO} disabled={isSyncing} title="Pull" aria-label="Pull Latest PO">
                                  {isSyncing ? (
                                    <span className="spinner-border spinner-border-sm" role="status" aria-hidden="true" />
                                  ) : (
                                    <MdCloudDownload style={{ fontSize: "20px" }} />
                                  )}
                                </button>
                              )}
                              <DynamicButton label="Download PO" className="btn  btn-primary me-2" onClick={handleDownloadSAPPO} />
                              {/* {user?.user_type !== 1 && (
                                <>
                                  <button onClick={getData} className="btn btn-primary">
                                    <MdArchive style={{ fontSize: "20px" }} />
                                  </button>
                                </>
                              )} */}
                            </div>
                          </div>
                          {poDetails &&
                            poDetails.length > 0 &&
                            poDetails.map((po, i) => (
                              <div key={i}>
                                <div className="row">
                                  <div className="col-4">
                                    <div className="card card-xxl-stretch mb-5 mb-xxl-8">
                                      <div className="card-body py-3">
                                        <div className="card_header_data">
                                          <span className="label">PO Number:</span>
                                          <span className="label_data">{po.EBELN}</span>
                                        </div>
                                        <div className="card_header_data">
                                          <span className="label">PO Date:</span>
                                          <span className="label_data">{po?.AEDAT ? formatDate(po?.AEDAT) : "Not Updated"}</span>
                                        </div>
                                        <div className="card_header_data">
                                          <span className="label">Vendor:</span>
                                          <span className="label_data">
                                            {po?.NAME1} (<span>{po?.LIFNR}</span>)
                                          </span>
                                        </div>

                                        <div className="card_header_data">
                                          <span className="label">Dealing Officer:</span>
                                          <span className="label_data">
                                            {po?.doInfo?.CNAME} ({po?.doInfo?.ERNAM})
                                          </span>
                                        </div>
                                        {po?.vendor_type && (
                                          <div className="card_header_data">
                                            <span className="label">Vendor Type:</span>
                                            <span className="label_data" style={{ textTransform: "uppercase" }}>
                                              {po.vendor_type}
                                            </span>
                                          </div>
                                        )}
                                        <div className="card_header_data">
                                          <span className="label">Currency:</span>
                                          <span className="label_data">{po?.currency || ""}</span>
                                        </div>
                                        <div className="card_header_data">
                                          <span className="label">BG Percentage:</span>
                                          <span className="label_data">{po?.bg_value ?? ""}</span>
                                        </div>
                                        <div className="card_header_data">
                                          <span className="label">Advance BG Percentage:</span>
                                          <span className="label_data">{po?.abg_value ?? ""}</span>
                                        </div>
                                        <div className="card_header_data">
                                          <span className="label">Payment Term:</span>
                                          <span className="label_data">{po?.zterm || ""}</span>
                                        </div>
                                        <div className="card_header_data">
                                          <span className="label">Payment Term Description:</span>
                                          <span className="label_data">{po?.text1 || ""}</span>
                                        </div>
                                        <div className="card_header_data">
                                          <span className="label_data">{/* PO Acceptance Date */}</span>
                                        </div>
                                      </div>
                                    </div>
                                  </div>
                                  {po?.timeline === "" ? (
                                    ""
                                  ) : (
                                    <div className="col-8">
                                      <div className="card card-xxl-stretch mb-5 mb-xxl-8">
                                        <div className="card-body py-3">
                                          {po?.timeline &&
                                            checkTypeArr(po.timeline) &&
                                            po.timeline.map((item, i) => {
                                              const isStatusObj = item?.current_status && typeof item.current_status === "object";
                                              const actualList = checkTypeArr(item?.actualSubmissionData)
                                                ? item.actualSubmissionData.filter((sub, idx, arr) => arr.findIndex((x) => x.milestoneid === sub.milestoneid) === idx)
                                                : [];

                                              return (
                                                <Fragment key={i}>
                                                  {/* Milestones SAP sends as MID / MTEXT / PLAN_DATE rows */}
                                                  {checkTypeArr(item?.milestones) &&
                                                    item.milestones.map((ms) => {
                                                      const msStatus = getStatusText(item?.current_status, ms.mid);
                                                      const milestoneName = String(ms.mtext || ms.mid).trim().toUpperCase() === "SDBG" ? "BG" : ms.mtext || ms.mid;
                                                      return (
                                                        <div className="card_header_data" key={ms.mid || ms.mtext}>
                                                          <span className="label">{milestoneName} :</span>
                                                          <span className="label_data">
                                                            {ms.plan_date ? formatDate(ms.plan_date) : "Not Updated"}
                                                            {msStatus && (
                                                              <>
                                                                (<span className={`${clrLegend(msStatus)} bold`}>{msStatus}</span>)
                                                              </>
                                                            )}
                                                          </span>
                                                        </div>
                                                      );
                                                    })}

                                                  {isStatusObj &&
                                                    TIMELINE_MILESTONES.map((m) => {
                                                      const stageStatus = m.flag ? getStatusText(item.current_status, m.flag) : "";
                                                      const stagePlanDate = item?.[m.dateKey];
                                                      const ackDate = item?.acknowledgement_dates?.[m.flag];
                                                      if (!stageStatus && !stagePlanDate && !ackDate) return null;
                                                      return (
                                                        <Fragment key={m.flag}>
                                                          {(stagePlanDate || stageStatus) && (
                                                            <div className="card_header_data">
                                                              <span className="label">{m.label} :</span>
                                                              <span className="label_data">
                                                                {stagePlanDate ? formatDate(stagePlanDate) : "Not Updated"}
                                                                {m.flag && (
                                                                  <>
                                                                    (<span className={`${clrLegend(stageStatus)} bold`}>{stageStatus || "Not Uploaded"}</span>)
                                                                  </>
                                                                )}
                                                              </span>
                                                            </div>
                                                          )}
                                                          {ackDate && (
                                                            <div className="card_header_data">
                                                              <span className="label">{m.ackLabel} :</span>
                                                              <span className="label_data">{formatDate(ackDate)}</span>
                                                            </div>
                                                          )}
                                                        </Fragment>
                                                      );
                                                    })}

                                                  {actualList.map((sub, idx) =>
                                                    sub?.milestonetext && sub?.actualsubmissiondate ? (
                                                      <div className="card_header_data" key={sub.id || idx}>
                                                        <span className="label">{sub.milestonetext} :</span>
                                                        <span className="label_data">{formatDate(sub.actualsubmissiondate)}</span>
                                                      </div>
                                                    ) : null,
                                                  )}

                                                  {item?.milestonetext && item?.actualsubmissiondate && (
                                                    <div className="card_header_data">
                                                      <span className="label">{item?.milestonetext} :</span>
                                                      <span className="label_data">{item?.actualsubmissiondate ? formatDate(item?.actualsubmissiondate) : "Not Updated"} </span>
                                                    </div>
                                                  )}

                                                  {item?.acknowledgementnt_date && typeof item.acknowledgementnt_date !== "object" && (
                                                    <div className="card_header_data">
                                                      <span className="label">RECEIVED DATE :</span>
                                                      <span className="label_data">{item?.acknowledgementnt_date ? formatDate(item?.acknowledgementnt_date) : "Not Updated"}</span>
                                                    </div>
                                                  )}

                                                  {item?.acknowledgement_text && (
                                                    <div className="card_header_data">
                                                      <span className="label">{item.acknowledgement_text} :</span>
                                                      <span className="label_data">{item.acknowledgement_date ? formatDate(item.acknowledgement_date) : "Not Updated"}</span>
                                                    </div>
                                                  )}
                                                </Fragment>
                                              );
                                            })}
                                        </div>
                                      </div>
                                    </div>
                                  )}
                                </div>

                                <div className="card card-xxl-stretch mb-5 mb-xxl-8 customer_feedback">{/* Add customer feedback information here */}</div>
                              </div>
                            ))}
                        </div>
                      </div>

                      <div className="col-12 customer_feedback">
                        <div className="card card-xxl-stretch mb-5 mb-xxl-8">
                          <div className="card-body py-3">
                            <div className="tab-content">
                              <div className="table-responsive">
                                <table className="table table-striped table-bordered table_height">
                                  <thead>
                                    <tr className="border-0">
                                      <th className="">Item number</th>
                                      <th>Material code</th>
                                      <th>Description</th>
                                      <th>Quantity</th>
                                      <th>UOM</th>
                                      <th>Contractual delivery date </th>
                                    </tr>
                                  </thead>
                                  <tbody style={{ maxHeight: "100%" }}>
                                    {poDetails.length > 0 ? (
                                      poDetails.map((po) =>
                                        po.materialResult.map((item, index) => (
                                          <tr key={index}>
                                            <td>{item.material_item_number}</td>
                                            <td>{item.material_code}</td>
                                            <td>{item.mat_description}</td>
                                            <td>{item.material_quantity}</td>
                                            <td>{item.material_unit}</td>

                                            <td>{!item?.contractual_delivery_date ? "No date found" : formatDate(item?.contractual_delivery_date)}</td>
                                          </tr>
                                        )),
                                      )
                                    ) : (
                                      <tr>
                                        <td colSpan="6">Loading PO Details...</td>
                                      </tr>
                                    )}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className={isPopup ? "popup active" : "popup"}>
                        <div className="card card-xxl-stretch mb-5 mb-xxl-8">
                          <div className="card-header border-0 pt-5">
                            <h3 className="card-title align-items-start flex-column">
                              <span className="card-label fw-bold fs-3 mb-1">Upload TNC Minutes</span>
                            </h3>
                            <button className="btn fw-bold btn-danger" onClick={() => setIsPopup(false)}>
                              Close
                            </button>
                          </div>
                          <form>
                            <div className="row">
                              <div className="col-12">
                                <div className="mb-3">
                                  <label className="form-label d-flex align-items-center gap-2">
                                    Choose File
                                    <FileUploadInfoIcon />
                                  </label>
                                  <input type="file" className="form-control" onChange={handleFileChange} accept=".pdf" />
                                </div>
                              </div>
                              <div className="col-12">
                                <div className="mb-3">
                                  <button className="btn fw-bold btn-primary" onClick={handleUploadTNCMinutes} disabled={loading}>
                                    {loading ? "Uploading..." : "UPDATE"}{" "}
                                  </button>
                                </div>
                              </div>
                            </div>
                          </form>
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
      </main>
    </>
  );
};

export default PODetails;
