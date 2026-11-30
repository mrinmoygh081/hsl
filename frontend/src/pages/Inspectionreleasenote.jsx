import React, { useEffect, useRef, useState } from "react";
import Footer from "../components/Footer";
import SideBar from "../components/SideBar";
import Header from "../components/Header";
import { useParams } from "react-router-dom";
import { useSelector } from "react-redux";
import { apiCallBack } from "../utils/fetchAPIs";
import { toast } from "react-toastify";
import moment from "moment";
import { checkTypeArr } from "../utils/smallFun";
import { formatDate, formatFilePath } from "../utils/getDateTimeNow";
import DynamicButton from "../Helpers/DynamicButton";
import SkeletonLoader from "../loader/SkeletonLoader";
import FileUploadInfoIcon from "../Helpers/FileUploadInfoIcon";
import { DEPT_DESIGN, USER_VENDOR } from "../constants/userConstants";

const VENDOR_ACTIONS = [
  "TEST REPORTS",
  "CLASS/FATS CERTIFICATE",
  "REQUEST FOR DISPATCH CLEARANCE",
  "OTHERS",
];

const Inspectionreleasenote = () => {
  const inputFileRef = useRef(null);
  const [isPopup, setIsPopup] = useState(false);
  const [data, setData] = useState([]);
  const { id } = useParams();

  const { user, token } = useSelector((state) => state.auth);
  const { isDO: isDOFromStore } = useSelector((state) => state.selectedPO || {});
  const [poIsDO, setPoIsDO] = useState(false);

  const isVendor = Number(user?.user_type) === USER_VENDOR;
  const isDesign = !isVendor && Number(user?.department_id) === DEPT_DESIGN;
  const isDO = !isVendor && (Boolean(isDOFromStore) || Boolean(poIsDO));
  const isOfficer = isDesign || isDO;
  const canAct = isVendor || isOfficer;

  const [formData, setFormData] = useState({
    actionType: "",
    dataFile: null,
    remarks: "",
  });
  const [isLoading, setIsLoading] = useState(false);

  const getData = async () => {
    setIsLoading(true);
    try {
      const [dataRes, poRes] = await Promise.all([
        apiCallBack("GET", `po/inspectionReleaseNote/list?poNo=${id}`, null, token),
        apiCallBack("GET", `po/details?id=${id}`, null, token),
      ]);
      if (dataRes?.status) {
        setData(dataRes?.data);
      }
      if (poRes?.status && poRes?.data?.[0]?.isDO !== undefined) {
        setPoIsDO(Boolean(poRes.data[0].isDO));
      }
    } catch (error) {
      console.error("Error fetching data:", error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    getData();
  }, [id, token]);

  const actionHandler = async () => {
    const { dataFile, remarks, actionType } = formData;

    if (isVendor) {
      if (!actionType) {
        return toast.warn("Please choose Action Type.");
      }
      if (!dataFile) {
        return toast.warn("Please select a file to upload.");
      }
    }

    if (!remarks || remarks.trim() === "") {
      return toast.warn("Please enter remarks.");
    }

    try {
      const finalActionType = isVendor
        ? actionType
        : isDesign
        ? "DESIGN OBSERVATION"
        : isDO
        ? "DO OBSERVATION"
        : "REPLY";

      const formDataToSend = new FormData();
      formDataToSend.append("purchasing_doc_no", id);
      if (dataFile) formDataToSend.append("file", dataFile);
      formDataToSend.append("remarks", remarks);
      formDataToSend.append("action_type", finalActionType);

      const response = await apiCallBack(
        "POST",
        "po/inspectionReleaseNote/submitIRN",
        formDataToSend,
        token
      );

      if (response?.status) {
        toast.success("Data sent successfully!");
        setIsPopup(false);
        setFormData({
          actionType: "",
          dataFile: null,
          remarks: "",
        });
        if (inputFileRef.current) inputFileRef.current.value = null;
        getData();
      } else {
        toast.error(response?.message || "Failed to upload data!");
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
            <Header title={"Dispatch Clearance"} id={id} />
            <div className="content d-flex flex-column flex-column-fluid">
              <div className="post d-flex flex-column-fluid">
                <div className="container">
                  <div className="row g-5 g-xl-8">
                    <div className="col-12">
                      <div className="screen_header">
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
                                  <th className="min-w-150px">Remarks</th>
                                </tr>
                              </thead>
                              <tbody style={{ maxHeight: "100%" }}>
                                {isLoading ? (
                                  <>
                                    <tr></tr>
                                    <tr>
                                      <td colSpan={10}>
                                        <SkeletonLoader col={4} row={6} />
                                      </td>
                                    </tr>
                                  </>
                                ) : (
                                  <>
                                    {checkTypeArr(data) &&
                                      data.map((item, index) => {
                                        return (
                                          <tr key={index}>
                                            <td className="table_center">
                                              {item.created_at &&
                                                formatDate(item.created_at)}
                                            </td>
                                            <td>
                                              {item.file_name && (
                                                <a
                                                  href={formatFilePath(
                                                    item.file_path
                                                  )}
                                                  target="_blank"
                                                  rel="noreferrer"
                                                >
                                                  View File
                                                </a>
                                              )}
                                            </td>
                                            <td>
                                              {item.updated_by} (
                                              {item.created_by_id})
                                            </td>
                                            <td>{item.action_type}</td>
                                            <td>{item.remarks}</td>
                                          </tr>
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
      {canAct && (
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
                {/* Action Type - Shown only for Vendor */}
                {isVendor && (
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
                        {VENDOR_ACTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                {/* File Info - Mandatory for Vendor, Optional for Officer */}
                <div className="col-12">
                  <div className="mb-3">
                    <label className="form-label d-flex align-items-center gap-2">
                      File Info
                      {isVendor && <span className="mandatorystart">*</span>}
                      <FileUploadInfoIcon />
                    </label>
                    <input
                      ref={inputFileRef}
                      type="file"
                      className="form-control"
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          dataFile: e.target.files[0],
                        })
                      }
                      accept=".pdf"
                    />
                  </div>
                </div>

                {/* Remarks - Mandatory for both */}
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
                      onClick={() => actionHandler()}
                      className="btn fw-bold btn-primary"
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

export default Inspectionreleasenote;
