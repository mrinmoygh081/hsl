import React, { useEffect, useRef, useState } from "react";
import Footer from "../components/Footer";
import SideBar from "../components/SideBar";
import Header from "../components/Header";
import { useParams } from "react-router-dom";
import { useSelector } from "react-redux";
import { apiCallBack } from "../utils/fetchAPIs";
import { toast } from "react-toastify";
import { checkTypeArr } from "../utils/smallFun";
import { formatDate, formatFilePath } from "../utils/getDateTimeNow";
import DynamicButton from "../Helpers/DynamicButton";
import SkeletonLoader from "../loader/SkeletonLoader";
import FileUploadInfoIcon from "../Helpers/FileUploadInfoIcon";
import { DEPT_DESIGN, USER_VENDOR } from "../constants/userConstants";
import { DISPATCH_FILE_ACCEPT, DISPATCH_FILE_TYPES, INSP_DESIGN_COMMENT } from "../constants/dispatchConstants";
import { ICL_ACTIONS, INSPECTION_STATUS_ACTIONS } from "../constants/docActionTypes";
import usePoIsDO from "../hooks/usePoIsDO";
import { DispatchClearanceBadge, useDispatchClearance } from "../components/DispatchClearance";

// Vendor uploads inspection documents; the DO replies and the Design dept comments (To-Be 6.7).
// The same screen serves the Inspection Call Letter and the Inspection Status (visit reports) pages.
export const ICL_CONFIG = {
  title: "Inspection Call Letter",
  api: "po/inspectionCallLetter",
  submitPath: "insp",
  vendorActions: ICL_ACTIONS,
  withDates: true,
};
export const INSPECTION_STATUS_CONFIG = {
  title: "Inspection Status",
  api: "po/inspectionStatus",
  submitPath: "inspStatus",
  vendorActions: INSPECTION_STATUS_ACTIONS,
  withDates: false,
};

const InspectionCall = ({ config = ICL_CONFIG }) => {
  const [isPopup, setIsPopup] = useState(false);
  const [inspectioncall, setInspectioncall] = useState([]);
  const { id } = useParams();
  const inputFileRef = useRef(null);

  const { user, token } = useSelector((state) => state.auth);
  const isVendor = Number(user?.user_type) === USER_VENDOR;
  const isDesign = !isVendor && Number(user?.department_id) === DEPT_DESIGN;
  // Vendor uploads; the PO's Dealing Officer replies (Design department can also respond)
  const isDO = usePoIsDO(id);
  const canAct = isVendor || isDesign || isDO;
  const actionOptions = config.vendorActions;
  const { clearance, reload: reloadClearance } = useDispatchClearance(id, token);
  const [formData, setFormData] = useState({
    actionType: "",
    InspectioncallFile: null,
    remarks: "",
    fromDate: "",
    toDate: "",
  });
  const [isLoading, setIsLoading] = useState(false);

  const getData = async () => {
    setIsLoading(true);
    try {
      const data = await apiCallBack(
        "GET",
        `${config.api}/list?poNo=${id}`,
        null,
        token
      );
      if (data?.status) {
        setInspectioncall(data?.data);
        setIsLoading(false);
      }
    } catch (error) {
      console.error("Error fetching drawing list:", error);
      setIsLoading(false);
    }
  };

  useEffect(() => {
    getData();
  }, [id, token]);

  const updateInspectionCall = async () => {
    const { InspectioncallFile, remarks, actionType, fromDate, toDate } = formData;

    if (isVendor) {
      if (!actionType) {
        return toast.warn("Please choose Action Type.");
      }
      if (!InspectioncallFile) {
        return toast.warn("Please select a file to upload.");
      }
      if (config.withDates && (!fromDate || !toDate)) {
        return toast.warn("Please provide valid From Date and To Date.");
      }
      if (config.withDates && fromDate > toDate) {
        return toast.warn("From Date cannot be greater than To Date.");
      }
    }

    if (!remarks || remarks.trim() === "") {
      return toast.warn("Please enter remarks.");
    }

    try {
      const formDataToSend = new FormData();
      formDataToSend.append("purchasing_doc_no", id);
      if (InspectioncallFile) formDataToSend.append("file", InspectioncallFile);
      formDataToSend.append("remarks", remarks);

      if (isDesign) {
        formDataToSend.append("action_type", actionType || INSP_DESIGN_COMMENT);
      } else if (isVendor) {
        formDataToSend.append("action_type", actionType);
        if (config.withDates) {
          formDataToSend.append("from_date", fromDate);
          formDataToSend.append("to_date", toDate);
        }
      }

      const response = await apiCallBack(
        "POST",
        `${config.api}/${config.submitPath}`,
        formDataToSend,
        token
      );

      if (response?.status) {
        toast.success("Data sent successfully!");
        setIsPopup(false);
        setFormData({
          InspectioncallFile: null,
          remarks: "",
          actionType: "",
          fromDate: "",
          toDate: "",
        });
        if (inputFileRef.current) inputFileRef.current.value = null;
        getData();
        reloadClearance();
      } else {
        toast.error(response?.message);
      }
    } catch (error) {
      console.error("Error uploading data:", error);
    }
  };

  return (
    <>
      <div className="d-flex flex-column flex-root">
        <div className="page d-flex flex-row flex-column-fluid">
          <SideBar />
          <div className="wrapper d-flex flex-column flex-row-fluid">
            <Header title={config.title} id={id} />
            <div className="content d-flex flex-column flex-column-fluid">
              <div className="post d-flex flex-column-fluid">
                <div className="container">
                  <div className="row g-5 g-xl-8">
                    <div className="col-12">
                      <div className="screen_header d-flex align-items-center gap-3 flex-wrap">
                        {/* Dispatch Clearance (Design) - Commented as not needed */}
                        {/* <DispatchClearanceBadge clearance={clearance} /> */}
                        {canAct && (
                          <button
                            onClick={() => setIsPopup(true)}
                            className="btn fw-bold btn-primary"
                          >
                            ACTION
                          </button>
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
                                  <th>DateTime </th>
                                  <th>File Info</th>
                                  <th>Action By</th>
                                  <th>Action Type</th>
                                  {config.withDates && (
                                    <>
                                      <th>From Date</th>
                                      <th>To Date</th>
                                    </>
                                  )}
                                  <th className="min-w-150px">Remarks</th>
                                </tr>
                              </thead>
                              <tbody style={{ maxHeight: "100%" }}>
                                {isLoading ? (
                                  <>
                                    <tr></tr>
                                    <tr>
                                      <td colSpan={10}>
                                        <SkeletonLoader col={config.withDates ? 7 : 5} row={6} />
                                      </td>
                                    </tr>
                                  </>
                                ) : (
                                  <>
                                    {checkTypeArr(inspectioncall) &&
                                      inspectioncall.map((inspection) => (
                                        <tr key={inspection.id}>
                                          <td className="table_center">
                                            {inspection.created_at &&
                                              formatDate(inspection.created_at)}
                                          </td>
                                          <td>
                                            {inspection.file_name && (
                                              <a
                                                href={formatFilePath(
                                                  inspection.file_path
                                                )}
                                                target="_blank"
                                                rel="noreferrer"
                                              >
                                                View File
                                              </a>
                                            )}
                                          </td>
                                          <td>
                                            {inspection.updated_by} (
                                            {inspection.created_by_id})
                                          </td>
                                          <td>{inspection.action_type}</td>
                                          {config.withDates && (
                                            <>
                                              <td className="table_center">
                                                {inspection.from_date ? formatDate(inspection.from_date) : "--"}
                                              </td>
                                              <td className="table_center">
                                                {inspection.to_date ? formatDate(inspection.to_date) : "--"}
                                              </td>
                                            </>
                                          )}
                                          <td>{inspection.remarks}</td>
                                        </tr>
                                      ))}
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

      {canAct && (
        <>
          <div className={isPopup ? "popup active" : "popup"}>
            <div className="card card-xxl-stretch mb-5 mb-xxl-8">
              <div className="card-header border-0 pt-5 pb-3">
                <h3 className="card-title align-items-start flex-column">
                  <span className="card-label fw-bold fs-3 mb-1">
                    Take Your Action
                  </span>
                </h3>
                <button
                  className="btn fw-bold btn-danger"
                  onClick={() => setIsPopup(false)}
                >
                  Close
                </button>
              </div>
              <form onSubmit={(e) => e.preventDefault()}>
                <div className="row">
                  {/* Action Type, From Date, To Date - Only for Vendor */}
                  {isVendor && (
                    <>
                      <div className="col-12">
                        <div className="mb-3">
                          <label className="form-label">
                            Action Type &nbsp;
                            <span className="mandatorystart">*</span>
                          </label>
                          <select
                            name="actionType"
                            id="actionType"
                            className="form-select"
                            value={formData?.actionType}
                            onChange={(e) => {
                              setFormData({
                                ...formData,
                                actionType: e.target.value,
                              });
                            }}
                          >
                            <option value="">Choose Action Type</option>
                            {actionOptions.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {config.withDates && (
                        <>
                      <div className="col-md-6 col-12">
                        <div className="mb-3">
                          <label className="form-label">
                            From Date &nbsp;
                            <span className="mandatorystart">*</span>
                          </label>
                          <input
                            type="date"
                            className="form-control"
                            value={formData?.fromDate || ""}
                            onChange={(e) =>
                              setFormData({
                                ...formData,
                                fromDate: e.target.value,
                              })
                            }
                          />
                        </div>
                      </div>

                      <div className="col-md-6 col-12">
                        <div className="mb-3">
                          <label className="form-label">
                            To Date &nbsp;
                            <span className="mandatorystart">*</span>
                          </label>
                          <input
                            type="date"
                            className="form-control"
                            value={formData?.toDate || ""}
                            min={formData?.fromDate || undefined}
                            onChange={(e) =>
                              setFormData({
                                ...formData,
                                toDate: e.target.value,
                              })
                            }
                          />
                        </div>
                      </div>
                        </>
                      )}
                    </>
                  )}

                  {/* File Info */}
                  <div className="col-12">
                    <div className="mb-3">
                      <label className="form-label d-flex align-items-center gap-2">
                        File Info
                        {isVendor && <span className="mandatorystart">*</span>}
                        <FileUploadInfoIcon allowedTypes={DISPATCH_FILE_TYPES} />
                      </label>
                      <input
                        type="file"
                        className="form-control"
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            InspectioncallFile: e.target.files[0],
                          })
                        }
                        ref={inputFileRef}
                        accept={DISPATCH_FILE_ACCEPT}
                      />
                    </div>
                  </div>
                  <div className="col-12">
                    <div className="mb-3">
                      <label className="form-label">
                        Remarks &nbsp;
                        <span className="mandatorystart">*</span>
                      </label>
                      <textarea
                        name="remarks"
                        id="remarks"
                        rows="4"
                        className="form-control"
                        value={formData?.remarks}
                        onChange={(e) =>
                          setFormData({ ...formData, remarks: e.target.value })
                        }
                      ></textarea>
                    </div>
                  </div>
                  <div className="col-12">
                    <div className="mb-3 d-flex justify-content-between">
                      <DynamicButton
                        label="SUBMIT"
                        onClick={() => updateInspectionCall()}
                        className="btn fw-bold btn-primary"
                      />
                    </div>
                  </div>
                </div>
              </form>
            </div>
          </div>
        </>
      )}
    </>
  );
};

export default InspectionCall;
