import React, { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { useSelector } from "react-redux";
import { toast } from "react-toastify";
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";
import Footer from "../components/Footer";
import SideBar from "../components/SideBar";
import Header from "../components/Header";
import SkeletonLoader from "../loader/SkeletonLoader";
import DynamicButton from "../Helpers/DynamicButton";
import { apiCallBack } from "../utils/fetchAPIs";
import { formatDate, formatFilePath } from "../utils/getDateTimeNow";
import { DEPT_RIC, USER_VENDOR } from "../constants/userConstants";
import { DISPATCH_FILE_ACCEPT, JRI_COMPLETED, JRI_DOC_REQUEST, JRI_RIC_ACTIONS, JRI_SCHEDULED, JRI_VENDOR_REPLY } from "../constants/dispatchConstants";

const toYmd = (d) => (d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : "");

// To-Be 6.10: RIC requests missing documents, intimates the JRI date and shares the JRI document; vendor replies.
const JriIntimation = () => {
  const { id } = useParams();
  const { user, token } = useSelector((state) => state.auth);
  const isVendor = user?.user_type === USER_VENDOR;
  const isRic = !isVendor && user?.department_id === DEPT_RIC;

  const [rows, setRows] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isOpen, setIsOpen] = useState(false);
  const [form, setForm] = useState({ reference_no: "", action_type: isVendor ? JRI_VENDOR_REPLY : JRI_DOC_REQUEST, remarks: "", jri_date: null });
  const fileRef = useRef(null);

  const getData = async () => {
    setIsLoading(true);
    try {
      const res = await apiCallBack("GET", `po/jri/list?poNo=${id}`, null, token);
      setRows(res?.status && Array.isArray(res.data) ? res.data : []);
    } catch (error) {
      console.error("Error fetching JRI:", error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (id && token) getData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, token]);

  // Open threads (latest action not JRI COMPLETED); rows come newest first
  const latestByRef = rows.reduce((acc, r) => (acc[r.reference_no] ? acc : { ...acc, [r.reference_no]: r }), {});
  const openRefs = Object.values(latestByRef)
    .filter((r) => r.action_type !== JRI_COMPLETED)
    .map((r) => r.reference_no);

  const handleSubmit = async () => {
    const file = fileRef.current?.files?.[0];
    const { action_type, remarks, jri_date, reference_no } = form;
    if ((action_type === JRI_DOC_REQUEST || action_type === JRI_VENDOR_REPLY) && !remarks.trim()) return toast.warn("Please enter remarks.");
    if (action_type === JRI_SCHEDULED && !jri_date) return toast.warn("Please select the JRI date.");
    if ((action_type === JRI_COMPLETED || action_type === JRI_VENDOR_REPLY) && !file) return toast.warn("Please upload the document.");
    if (isVendor && !reference_no) return toast.warn("Please choose the JRI request you are replying to.");

    const fd = new FormData();
    fd.append("purchasing_doc_no", id); // must precede the file for the upload middleware
    fd.append("action_type", action_type);
    fd.append("remarks", remarks);
    if (reference_no) fd.append("reference_no", reference_no);
    if (action_type === JRI_SCHEDULED) fd.append("jri_date", toYmd(jri_date));
    if (file) fd.append("file", file);

    const res = await apiCallBack("POST", "po/jri/jriSubmit", fd, token);
    if (res?.status) {
      toast.success(res.message);
      setIsOpen(false);
      setForm((prev) => ({ ...prev, reference_no: "", remarks: "", jri_date: null }));
      if (fileRef.current) fileRef.current.value = null;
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
            <Header title={"JRI Intimation"} id={id} />
            <div className="content d-flex flex-column flex-column-fluid">
              <div className="post d-flex flex-column-fluid">
                <div className="container">
                  <div className="row g-5 g-xl-8">
                    <div className="col-12">
                      <div className="screen_header">
                        {(isRic || (isVendor && openRefs.length > 0)) && (
                          <button className="btn fw-bold btn-primary" onClick={() => setIsOpen(true)}>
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
                                <th>Reference No</th>
                                <th>DateTime</th>
                                <th>Action</th>
                                <th>JRI Date</th>
                                <th>File</th>
                                <th>Remarks</th>
                                <th>Action By</th>
                              </tr>
                            </thead>
                            <tbody>
                              {isLoading ? (
                                <tr>
                                  <td colSpan={7}>
                                    <SkeletonLoader col={7} row={4} />
                                  </td>
                                </tr>
                              ) : !rows.length ? (
                                <tr>
                                  <td colSpan={7} className="text-center">
                                    No JRI intimation yet.
                                  </td>
                                </tr>
                              ) : (
                                rows.map((r) => (
                                  <tr key={r.id}>
                                    <td>{r.reference_no}</td>
                                    <td>{formatDate(r.created_at)}</td>
                                    <td className="fw-bold">{r.action_type}</td>
                                    <td>{r.jri_date ? formatDate(r.jri_date) : "--"}</td>
                                    <td>
                                      {r.file_path ? (
                                        <a href={formatFilePath(r.file_path)} target="_blank" rel="noreferrer">
                                          View File
                                        </a>
                                      ) : (
                                        "--"
                                      )}
                                    </td>
                                    <td>{r.remarks || "--"}</td>
                                    <td>
                                      {r.updated_by} ({r.created_by_id})
                                    </td>
                                  </tr>
                                ))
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

      {(isRic || isVendor) && (
        <div className={isOpen ? "popup active" : "popup"}>
          <div className="card card-xxl-stretch mb-5 mb-xxl-8">
            <div className="card-header border-0 pt-5 pb-3">
              <h3 className="card-title">
                <span className="card-label fw-bold fs-3 mb-1">JRI - Take Your Action</span>
              </h3>
              <button className="btn fw-bold btn-danger" onClick={() => setIsOpen(false)}>
                Close
              </button>
            </div>
            {isRic && (
              <div className="mb-3">
                <label className="form-label">Action</label>
                <select className="form-select" value={form.action_type} onChange={(e) => setForm({ ...form, action_type: e.target.value })}>
                  {JRI_RIC_ACTIONS.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="mb-3">
              <label className="form-label">JRI Reference {isVendor && <span className="mandatorystart">*</span>}</label>
              <select className="form-select" value={form.reference_no} onChange={(e) => setForm({ ...form, reference_no: e.target.value })}>
                <option value="">{isVendor ? "Choose request" : "New JRI reference"}</option>
                {openRefs.map((ref) => (
                  <option key={ref} value={ref}>
                    {ref}
                  </option>
                ))}
              </select>
            </div>
            {form.action_type === JRI_SCHEDULED && (
              <div className="mb-3">
                <label className="form-label">
                  JRI Schedule Date <span className="mandatorystart">*</span>
                </label>
                <DatePicker selected={form.jri_date} onChange={(d) => setForm({ ...form, jri_date: d })} dateFormat="dd/MM/yyyy" className="form-control" minDate={new Date()} />
              </div>
            )}
            <div className="mb-3">
              <label className="form-label">
                {form.action_type === JRI_COMPLETED ? "JRI Document" : "Document"}
                {(form.action_type === JRI_COMPLETED || form.action_type === JRI_VENDOR_REPLY) && <span className="mandatorystart"> *</span>}
              </label>
              <input type="file" className="form-control" accept={DISPATCH_FILE_ACCEPT} ref={fileRef} />
            </div>
            <div className="mb-3">
              <label className="form-label">Remarks</label>
              <textarea rows="3" className="form-control" value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} />
            </div>
            <DynamicButton label="SUBMIT" onClick={handleSubmit} className="btn fw-bold btn-primary" />
          </div>
        </div>
      )}
    </>
  );
};

export default JriIntimation;
