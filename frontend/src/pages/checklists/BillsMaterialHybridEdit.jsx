import React, { Fragment, useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import SideBar from "../../components/SideBar";
import Header from "../../components/Header";
import Footer from "../../components/Footer";
import { useSelector } from "react-redux";
import { actionHandlerByDO } from "../../Helpers/BTNChecklist";
import { calculateNetPay, calculatePenalty, checkTypeArr } from "../../utils/smallFun";
import { apiCallBack } from "../../utils/fetchAPIs";
import { inputOnWheelPrevent } from "../../utils/inputOnWheelPrevent";
import { convertToEpoch, formatDate } from "../../utils/getDateTimeNow";
import BTNMaterialVendorInfo from "../../components/BTNMaterialVendorInfo";
import { initialDOData, initialData } from "../../data/btnData";
import DynamicButton from "../../Helpers/DynamicButton";
import { toast } from "react-toastify";
import { FaCaretLeft } from "react-icons/fa";
import HrSearchableSelect from "../../components/HrSearchableSelect";
import FileUploadWithProgress from "../../utils/FileUploadWithProgress";
import FileUploadInfoPopup from "../../Helpers/FileUploadInfoPopup";
import StatutoryDeductions, { SavedDeductionRows } from "../../components/StatutoryDeductions";
import GrnSelect, { grnTotalOf, isGrnValueMatched } from "../../components/GrnSelect";
import { BILL_MODE_SIMPLE } from "../../constants/BTNContants";

const RETURN_TO_DO = "RETURN_TO_DO";
// DO fills the bill while it is with him; Finance (Nodal directly, or the Dealing FO he assigned) fills the rest
const DO_EDIT_STATUSES = ["SUBMITTED_BY_VENDOR", RETURN_TO_DO];
const FINANCE_EDIT_STATUSES = ["SUBMITTED_BY_DO", "RECEIVED"];
const FINANCE_DEPT = 15;
const num = (v) => (Number.isFinite(parseFloat(v)) ? parseFloat(v) : 0);
const r2 = (v) => Math.round(num(v) * 100) / 100;
// btn_do.ld_ge_date is epoch seconds -> YYYY-MM-DD
const epochToYmd = (v) => {
  if (!v || isNaN(v)) return v || "";
  const d = new Date(Number(v) < 1e11 ? Number(v) * 1000 : Number(v));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const parseStoredGrns = (raw) => {
  try {
    const v = typeof raw === "string" ? JSON.parse(raw) : raw;
    return Array.isArray(v) ? v.filter((g) => g && typeof g === "object" && g.grn_no) : [];
  } catch {
    return [];
  }
};

const parseLdLines = (raw) => {
  try {
    const v = typeof raw === "string" ? JSON.parse(raw) : raw;
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};

const AnyOtherDynamicFields = ({ typeKey, valueKey, amountKey, remarksKey, fileKey, filenameKey, filepathKey, fileidKey, doForm, setDoForm, netClaimAmount, token, id }) => {
  const [showInfo, setShowInfo] = useState(false);
  const currentType = doForm?.[typeKey];

  return (
    <div className="d-flex flex-wrap gap-3 align-items-start">
      {/* Percent Input */}
      {currentType === "percent" && (
        <div>
          <label>Percentage (0% - 40%):</label>
          <div className="d-flex align-items-center gap-1">
            <input
              type="number"
              className="form-control"
              style={{ maxWidth: "100px" }}
              min="0"
              max="40"
              step="0.01"
              value={doForm?.[valueKey] || ""}
              onWheel={inputOnWheelPrevent}
              onChange={(e) => {
                let value = parseFloat(e.target.value) || 0;
                if (value > 40) value = 40;
                if (value < 0) value = 0;
                const net = parseFloat(netClaimAmount) || 0;
                const calculated = parseFloat(((net * value) / 100).toFixed(2));
                setDoForm((prev) => ({
                  ...prev,
                  [valueKey]: value,
                  [amountKey]: calculated,
                }));
              }}
            />
            <span>%</span>
          </div>
        </div>
      )}

      {/* Price Input */}
      {currentType === "price" && (
        <div>
          <label>Amount (₹):</label>
          <input
            type="number"
            className="form-control"
            style={{ maxWidth: "150px" }}
            min="0"
            value={doForm?.[valueKey] || ""}
            onWheel={inputOnWheelPrevent}
            onChange={(e) => {
              const value = parseFloat(e.target.value) || 0;
              setDoForm((prev) => ({
                ...prev,
                [valueKey]: value,
                [amountKey]: value,
              }));
            }}
          />
        </div>
      )}

      {/* Remarks */}
      {currentType && (
        <div>
          <label>Remarks (Reason):</label>
          <textarea
            type="text"
            className="form-control"
            style={{ minWidth: "220px" }}
            placeholder="Enter reason..."
            value={doForm?.[remarksKey] || ""}
            onChange={(e) =>
              setDoForm((prev) => ({
                ...prev,
                [remarksKey]: e.target.value,
              }))
            }
          />
        </div>
      )}

      {/* Calculated Amount */}
      {currentType && (
        <div>
          <label>Amount:</label>
          <p>
            <b>₹ {doForm?.[amountKey] || 0}</b>
          </p>
        </div>
      )}

      {/* File Upload */}
      {currentType && (
        <div>
          <label className="d-flex align-items-center gap-2">
            Document (Optional):
            <span onClick={() => setShowInfo(true)} style={{ cursor: "pointer", color: "#6b7280" }} title="View upload instructions">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
            </span>
          </label>

          {/* ✅ Popup */}
          <FileUploadInfoPopup
            show={showInfo}
            onClose={() => setShowInfo(false)}
            warningText="Uploading incorrect documents may lead to rejection of the BTN. Please ensure the document is relevant to the deduction/retention applied."
          />
          <FileUploadWithProgress
            showInfoIcon={false}
            token={token}
            vendorCode={id}
            uploadedFile={doForm?.[fileKey]}
            onUploadSuccess={(response) => {
              const fileData = response?.data || response;
              const file_id = fileData?.file_id || fileData?.id || "";
              const fileName = fileData?.fileName || fileData?.file_name || fileData?.originalName || "";
              const filePath = fileData?.filePath || fileData?.file_path || "";
              const newFileObj = { file_id, fileName, filePath, file_name: fileName, file_path: filePath };
              setDoForm((prev) => ({
                ...prev,
                [fileKey]: newFileObj,
                [filenameKey]: fileName,
                [filepathKey]: filePath,
                [fileidKey]: file_id,
              }));
            }}
            onDelete={() =>
              setDoForm((prev) => ({
                ...prev,
                [fileKey]: null,
                [filenameKey]: "",
                [filepathKey]: "",
                [fileidKey]: "",
              }))
            }
          />
          {doForm?.[filenameKey] && <small className="text-success d-block mt-1">✓ File: {doForm?.[filenameKey]}</small>}
        </div>
      )}
    </div>
  );
};

const BillsMaterialHybridEdit = () => {
  const navigate = useNavigate();
  const { isDO } = useSelector((state) => state.selectedPO);
  const { user, token } = useSelector((state) => state.auth);
  const { id } = useParams();
  const { state } = useLocation();

  const [impDates, setImpDates] = useState(null);
  const [data, setData] = useState(null);
  console.log("datadata", data);
  initialDOData.btn_num = state;
  const [form, setForm] = useState(initialData);
  const [doForm, setDoForm] = useState(initialDOData);
  const [emp, setEmp] = useState([]);
  const [showRemarks, setShowRemarks] = useState(false);
  const [remarks, setRemarks] = useState("");
  const [statutory, setStatutory] = useState({ rows: [], total: 0 });
  const [deductionDefaults, setDeductionDefaults] = useState(null);
  // GRNs: selected by the DO for SIMPLE bills (vendor only uploaded the invoice)
  const [doGrns, setDoGrns] = useState([]);
  const [btnHistory, setBtnHistory] = useState([]);
  // Saved Dealing Officer entries (btn_do) and Finance's statutory deductions (btn_deduction)
  const [doSaved, setDoSaved] = useState(null);
  const [savedDeductions, setSavedDeductions] = useState(null);
  const [financeRemarks, setFinanceRemarks] = useState("");
  const [ld, setLd] = useState(null);

  const storedGrns = parseStoredGrns(data?.grn_nos);
  const needsGrnSelection = Boolean(data) && (data?.bill_mode === BILL_MODE_SIMPLE || !storedGrns.length);
  const doGrnTotal = grnTotalOf(doGrns);
  const doGrnMatched = isGrnValueMatched(data?.invoice_value, doGrnTotal);
  // Returned by Finance with observations: the rectified bill goes back to the same Finance Officer
  const isReforward = data?.status === RETURN_TO_DO;
  const lastReturn = btnHistory.find((r) => r.status === RETURN_TO_DO);
  const latest = btnHistory[0];
  const isAssignedToMe = Boolean(latest) && String(latest.assign_to) === String(user?.vendor_code);
  const isFinanceUser = Number(user?.department_id) === FINANCE_DEPT;
  const canDoEdit = Boolean(isDO) && DO_EDIT_STATUSES.includes(latest?.status);
  const canFinanceEdit = isFinanceUser && isAssignedToMe && FINANCE_EDIT_STATUSES.includes(latest?.status);
  const showDoSection = canDoEdit || (Boolean(doSaved) && (Boolean(isDO) || isFinanceUser));
  const doNetPayable = num(doSaved?.net_payable_amount);
  const finalNetPayable = r2(doNetPayable - num(statutory?.total));

  const getBTNData = async () => {
    try {
      const d = await apiCallBack("GET", `po/btn/getBTNData?id=${id}`, null, token);
      if (d?.status) {
        setImpDates(d?.data);
      }
    } catch (error) {
      console.error("Error fetching WDC list:", error);
    }
  };

  const getDataByBTN = async () => {
    try {
      const d = await apiCallBack("GET", `po/btn/btn_num?id=${id}&btn_num=${state}`, null, token);
      if (d?.status && checkTypeArr(d?.data)) {
        setData(d?.data[0]);
      }
    } catch (error) {
      console.error("Error fetching WDC list:", error);
    }
  };

  useEffect(() => {
    if (!canDoEdit) return;
    let net = data?.net_claim_amount;
    let netWithGST = data?.net_with_gst;

    if (net && netWithGST) {
      let report = calculateNetPay(
        net,
        netWithGST,
        doForm?.ld_amount,
        doForm?.p_sdbg_amount,
        doForm?.drg_penalty,
        doForm?.qap_penalty,
        doForm?.ilms_penalty,
        doForm?.o_ret_per,
        doForm?.p_estimate_amount,
      );
      const anyOtherDeduction = parseFloat(doForm?.any_other_deduction_amount) || 0;
      const anyOtherRetention = parseFloat(doForm?.any_other_retension_amount) || 0;
      const totalDeduction = (parseFloat(report?.deduct) || 0) + anyOtherDeduction + anyOtherRetention;
      const netPayable = (parseFloat(report?.net_pay) || 0) - anyOtherDeduction - anyOtherRetention;

      setDoForm((prevForm) => ({
        ...prevForm,
        total_deduction: totalDeduction,
        net_payable_amount: netPayable,
        other_deduction: report?.other,
      }));
    }
  }, [
    data?.net_claim_amount,
    data?.net_with_gst,
    doForm?.ld_amount,
    doForm?.o_ret_per,
    doForm?.p_estimate_amount,
    doForm?.any_other_deduction_amount,
    doForm?.any_other_retension_amount,
    canDoEdit,
  ]);

  const getEmp = async () => {
    try {
      // Finance Nodal Officers (Finance department, assigner role)
      const data = await apiCallBack("GET", `po/btn/getFinanceEmpList?$select=1`, null, token);
      if (data?.status) {
        let options = data.data.map((item, index) => {
          return {
            value: item.usercode,
            label: `${item.empname} (${item.usercode})`,
          };
        });
        setEmp(options);
      }
    } catch (error) {
      console.error("Error fetching Employee list:", error);
    }
  };

  // const getGateEntryInfo = async (invoice_no) => {
  //   let response = await getGrnIcgrnByInvoice(id, invoice_no, token);
  //   console.log("response", response);
  //   if (response.status && response?.data?.gate_entry_date) {
  //     const gate_entry_date = formatDashedDate(response?.data?.gate_entry_date);
  //     setDoForm((prev) => ({
  //       ...prev,
  //       ld_ge_date: gate_entry_date,
  //     }));
  //   }
  // };

  const getBtnHistory = async () => {
    try {
      const res = await apiCallBack("GET", `po/btn?id=${id}`, null, token);
      if (res?.status && Array.isArray(res.data)) {
        setBtnHistory(res.data.filter((r) => r.btn_num === state).sort((a, b) => Number(b.created_at) - Number(a.created_at)));
      }
    } catch (error) {
      console.error("Error fetching BTN history:", error);
    }
  };

  const getDoSaved = async () => {
    try {
      const [doRes, dedRes, defRes] = await Promise.all([
        apiCallBack("GET", `po/btn/btn_do?btn_num=${state}`, null, token),
        apiCallBack("GET", `po/btn/deductions?poNo=${id}&btn_num=${state}`, null, token),
        apiCallBack("GET", `po/btn/deductionDefaults?poNo=${id}`, null, token),
      ]);
      const row = doRes?.status && Array.isArray(doRes.data) ? doRes.data.find((r) => r.purchasing_doc_no === id) || doRes.data[0] : null;
      setDoSaved(row || null);
      setSavedDeductions(dedRes?.status && Array.isArray(dedRes.data) ? dedRes.data : []);
      if (defRes?.status) handleDeductionDefaults(defRes.data);
    } catch (error) {
      console.error("Error fetching saved bill entries:", error);
    }
  };

  useEffect(() => {
    getBTNData();
    getDataByBTN();
    getEmp();
    getBtnHistory();
    getDoSaved();
  }, []);

  // Saved DO entries: shown read-only to Finance; prefilled for the DO when a returned bill is rectified
  useEffect(() => {
    if (!doSaved || !latest) return;
    if (!canDoEdit) {
      setDoForm((prev) => ({
        ...prev,
        ...doSaved,
        ld_ge_date: epochToYmd(doSaved.ld_ge_date),
        any_other_category: num(doSaved.any_other_deduction_amount) > 0 ? "deduction" : "",
      }));
    } else if (isReforward) {
      setDoForm((prev) => ({
        ...prev,
        contractual_ld: doSaved.contractual_ld || prev.contractual_ld,
        max_ld: doSaved.max_ld || prev.max_ld,
        max_penalty: doSaved.max_penalty || prev.max_penalty,
        o_ret_per: doSaved.o_ret_per ?? prev.o_ret_per,
      }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doSaved, canDoEdit, latest?.status]);

  useEffect(() => {
    if (data) setDoGrns(parseStoredGrns(data.grn_nos));
  }, [data?.grn_nos]);
  console.log("data?.grn_nos", data?.grn_nos);

  // LD per GRN line from SAP dates (PO line EINDT vs GRN document date), recalculated by the server
  const ldGrnKey = (needsGrnSelection ? doGrns : storedGrns).map((g) => g.grn_no).join(",");
  useEffect(() => {
    if (!canDoEdit) return;
    if (!ldGrnKey) {
      setLd(null);
      setDoForm((prev) => ({ ...prev, ld_amount: 0, contractual_ld: "", ld_ge_date: "" }));
      return;
    }
    let active = true;
    const maxLd = doForm?.max_ld && doForm.max_ld !== "select" ? doForm.max_ld : "";
    apiCallBack("GET", `po/btn/ldCalculation?poNo=${id}&btn_num=${state}&grn_nos=${encodeURIComponent(ldGrnKey)}&max_ld=${maxLd}`, null, token)
      .then((res) => {
        if (!active || !res?.status) return;
        setLd(res.data);
        setDoForm((prev) => ({ ...prev, ld_amount: res.data.total, contractual_ld: res.data.contractual_ld || "", ld_ge_date: res.data.ld_ge_date || "" }));
      })
      .catch((error) => console.error("Error calculating LD:", error));
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ldGrnKey, doForm?.max_ld, canDoEdit]);
  const ldLines = canDoEdit ? ld?.lines || [] : parseLdLines(doSaved?.ld_details);
  const ldRate = deductionDefaults?.ld_rate_per_week ?? 0.5;
  const ldGrace = deductionDefaults?.ld_material_grace_days ?? 7;

  console.log("doForm", doForm);

  const approveByDO = () => {
    if (needsGrnSelection) {
      if (!doGrns.length) return toast.warn("Please select the GRNs against this invoice.");
      if (!doGrnMatched) return toast.warn(`Invoice value (${data?.invoice_value}) must match the selected GRN value (${doGrnTotal}).`);
    }
    return actionHandlerByDO(
      { ...doForm, is_reforward: isReforward, grn_nos: needsGrnSelection ? doGrns.map((g) => g.grn_no) : undefined },
      setDoForm,
      initialDOData,
      data,
      navigate,
      id,
      token,
    );
  };

  // Finance: submit to SAP (ZFBC) with the statutory deductions, or return to the DO with observations
  const financeSubmit = async (action) => {
    if (!financeRemarks.trim()) return toast.warn(action === "RETURN" ? "Please enter the observations." : "Please enter the remarks.");
    if (action === "APPROVE" && !(finalNetPayable > 0)) return toast.warn("Net payable after statutory deductions must be more than 0.");
    try {
      const res = await apiCallBack(
        "POST",
        "po/btn/financeAction",
        { btn_num: state, purchasing_doc_no: id, action, remarks: financeRemarks, deductions: action === "APPROVE" ? statutory.rows : [] },
        token,
      );
      if (res?.status) {
        toast.success(res.message);
        navigate(`/invoice-and-payment-process/${id}`);
      } else {
        toast.warn(res?.message || "Could not submit the bill.");
      }
    } catch (error) {
      console.error("Error in finance action:", error);
      toast.error("Something went wrong!");
    }
  };

  const handleDeductionDefaults = (d) => {
    setDeductionDefaults(d);
    // Max LD from the PO terms when the DO has not chosen one yet
    if (d?.ld_max) setDoForm((prev) => (prev?.max_ld && prev.max_ld !== "select" ? prev : { ...prev, max_ld: String(parseFloat(d.ld_max)) }));
  };
  const maxLdOptions = [...new Set(["0", "5", "10", deductionDefaults?.ld_max ? String(parseFloat(deductionDefaults.ld_max)) : null].filter(Boolean))];

  useEffect(() => {
    if (!canDoEdit) return;
    const { a_sdbg_date, a_drawing_date, a_ilms_date, a_qap_date, c_sdbg_date, c_drawing_date, c_ilms_date, c_qap_date } = form;
    let p_sdbg = 0;
    let p_drg = 0;
    let p_qap = 0;
    let p_ilms = 0;
    let p_estimate = 0;

    if (data?.icgrn_total) {
      const icgrnData = data?.icgrn_total;

      if (a_drawing_date && c_drawing_date && icgrnData) {
        p_drg = calculatePenalty(convertToEpoch(new Date(c_drawing_date)) * 1000, Number(a_drawing_date), icgrnData, 0.25, null);
      }
      if (a_qap_date && c_qap_date && icgrnData) {
        p_qap = calculatePenalty(convertToEpoch(new Date(c_qap_date)) * 1000, Number(a_qap_date), icgrnData, 0.25, null);
      }
      if (a_ilms_date && c_ilms_date && icgrnData) {
        p_ilms = calculatePenalty(convertToEpoch(new Date(c_ilms_date)) * 1000, Number(a_ilms_date), icgrnData, 0.25, null);
      }
      let p_total = p_drg + p_qap + p_ilms;
      console.log("p_total", p_total);
      let max_penalty_amount = (icgrnData * Number(doForm?.max_penalty)) / 100;
      console.log("max_penalty_amount", max_penalty_amount);
      p_estimate = Math.min(p_total, max_penalty_amount);
    }
    setDoForm((prev) => ({
      ...prev,
      p_sdbg_amount: p_sdbg,
      drg_penalty: p_drg,
      qap_penalty: p_qap,
      ilms_penalty: p_ilms,
      p_estimate_amount: p_estimate,
    }));
  }, [form, data?.icgrn_total, doForm?.max_penalty, canDoEdit]);

  useEffect(() => {
    if (data) {
      setForm(data);
    }
    if (impDates) {
      setForm({
        ...form,
        c_sdbg_date: impDates?.c_sdbg_date || "",
        c_drawing_date: impDates?.c_drawing_date || "",
        c_qap_date: impDates?.c_qap_date || "",
        c_ilms_date: impDates?.c_ilms_date || "",
        a_sdbg_date: impDates?.a_sdbg_date || "",
        a_drawing_date: impDates?.a_drawing_date || "",
        a_qap_date: impDates?.a_qap_date || "",
        a_ilms_date: impDates?.a_ilms_date || "",
      });
    }
  }, [impDates, data]);

  const rejectBTN = async () => {
    try {
      let payload = {
        btn_num: state,
        status: "REJECTED",
        remarks,
        purchasing_doc_no: id,
      };
      const response = await apiCallBack("POST", "po/btn/BillsMaterialHybridByDO", payload, token);
      if (response.status) {
        toast.success(response.message || "Rejected successfully");
        navigate(`/invoice-and-payment-process/${id}`);
      } else {
        toast.error(response.message || "Error rejecting the BTN");
      }
    } catch (error) {
      console.error("Error rejecting the BTN:", error);
      toast.error("Error rejecting the BTN");
    }
  };

  return (
    <>
      <div className="d-flex flex-column flex-root">
        <div className="page d-flex flex-row flex-column-fluid">
          <SideBar />
          <div className="wrapper d-flex flex-column flex-row-fluid">
            <Header title={"Bills for Material PO"} id={id} />
            <div className="content d-flex flex-column flex-column-fluid">
              <div className="post d-flex flex-column-fluid">
                <div className="container">
                  <form>
                    <div className="row g-5 g-xl-8">
                      <div className="col-12">
                        <div className="card">
                          <h3 className="d-flex align-items-center m-3 styled-header">
                            <button className="btn_icon me-3" type="button" onClick={() => navigate(`/invoice-and-payment-process/${id}`)}>
                              <FaCaretLeft className="fs-20" />
                            </button>
                            <span className="header-title">
                              References - PO No: <strong>{id}</strong>
                            </span>
                            <span className="header-space"></span>
                            <span className="header-subtitle ms-4">
                              BTN NO: <strong>{state}</strong>
                            </span>
                          </h3>
                          <BTNMaterialVendorInfo navigate={navigate} id={id} />
                        </div>
                      </div>
                      {showDoSection && (
                        <div className="col-12">
                          <div className="card">
                            <h3 className="m-3">ENTRY BY DEALING OFFICER:</h3>
                            <div className="card-body p-3">
                              <div className="tab-content">
                                <div className="table-responsive">
                                  <fieldset disabled={!canDoEdit}>
                                    <table className="table table-striped table-bordered table_height">
                                      <tbody style={{ maxHeight: "100%" }}>
                                        {!canDoEdit ? null : isReforward ? (
                                          <tr>
                                            <td>Returned by Finance</td>
                                            <td className="btn_value">
                                              <div>
                                                Observations: <b>{lastReturn?.remarks || "--"}</b>
                                              </div>
                                              <div className="text-muted">
                                                After rectification the bill goes back to Finance Officer <b>{lastReturn?.assign_by || "--"}</b>.
                                              </div>
                                            </td>
                                          </tr>
                                        ) : (
                                          <tr>
                                            <td>
                                              Finance Nodal Officer <span className="red">*</span>
                                            </td>
                                            <td className="btn_value">
                                              <HrSearchableSelect
                                                options={emp}
                                                value={doForm?.assign_to}
                                                onChange={(val) =>
                                                  setDoForm((prev) => ({
                                                    ...prev,
                                                    assign_to: val ? val.value : null,
                                                  }))
                                                }
                                                placeholder="Select Finance Nodal Officer"
                                                isClearable={true}
                                                className="w-100"
                                              />
                                            </td>
                                          </tr>
                                        )}
                                        <tr>
                                          <td>BTN Number:</td>
                                          <td className="btn_value">
                                            <b>{state}</b>
                                          </td>
                                        </tr>
                                        {canDoEdit && needsGrnSelection && (
                                          <tr>
                                            <td>
                                              Select GRN(s)
                                              <div className="text-muted" style={{ fontSize: "12px" }}>
                                                Simple bill - vendor uploaded the invoice only
                                              </div>
                                            </td>
                                            {console.log("doGrns", doGrns)}
                                            <td className="btn_value" style={{ minWidth: "420px" }}>
                                              <GrnSelect poNo={id} token={token} invoiceNo={data?.invoice_no} btnNum={state} value={doGrns} onChange={setDoGrns} />
                                              <div className="mt-2">
                                                Invoice value: <b>{data?.invoice_value}</b> | GRN value: <b>{doGrns.length ? doGrnTotal : "--"}</b>{" "}
                                                {doGrns.length > 0 &&
                                                  (doGrnMatched ? <span className="badge bg-success ms-2">Matched</span> : <span className="badge bg-danger ms-2">Mismatch</span>)}
                                              </div>
                                            </td>
                                          </tr>
                                        )}
                                        <tr>
                                          <td>
                                            Liquidated damage{" "}
                                            <div className="d-flex gap-2 align-items-center">
                                              <span>Max LD </span>
                                              <select
                                                name="max_ld"
                                                id=""
                                                className="form-select"
                                                style={{ maxWidth: "100px" }}
                                                value={doForm?.max_ld ?? "select"}
                                                onChange={(e) => {
                                                  const val = e.target.value;
                                                  setDoForm((prev) => ({
                                                    ...prev,
                                                    max_ld: val,
                                                  }));
                                                }}
                                              >
                                                <option value="select">Select LD</option>
                                                {maxLdOptions.map((v) => (
                                                  <option key={v} value={v}>
                                                    {v}%
                                                  </option>
                                                ))}
                                              </select>
                                            </div>
                                          </td>
                                          <td className="btn_value">
                                            {ldLines.length ? (
                                              <table className="table table-sm table-bordered mb-2" style={{ fontSize: "12px" }}>
                                                <thead>
                                                  <tr>
                                                    <th>GRN</th>
                                                    <th>Item</th>
                                                    <th>Material</th>
                                                    <th>Contractual Date</th>
                                                    <th>GRN Date</th>
                                                    <th>Delay (days)</th>
                                                    <th>LD Weeks</th>
                                                    <th>Line Value</th>
                                                    <th>LD %</th>
                                                    <th>LD Amount</th>
                                                  </tr>
                                                </thead>
                                                <tbody>
                                                  {ldLines.map((l) => (
                                                    <tr key={`${l.grn_no}-${l.po_lineitem}`}>
                                                      <td>{l.grn_no}</td>
                                                      <td>{l.po_lineitem}</td>
                                                      <td>{[l.mat_no, l.mat_desc].filter(Boolean).join(" - ") || "--"}</td>
                                                      <td>{l.contractual_date ? formatDate(l.contractual_date) : <span className="text-danger">Not in PO</span>}</td>
                                                      <td>{l.grn_date ? formatDate(l.grn_date) : "--"}</td>
                                                      <td>{l.delay_days}</td>
                                                      <td>{l.ld_weeks}</td>
                                                      <td>&#8377; {l.value}</td>
                                                      <td>{l.ld_percent}%</td>
                                                      <td>&#8377; {l.ld_amount}</td>
                                                    </tr>
                                                  ))}
                                                </tbody>
                                              </table>
                                            ) : (
                                              <p className="text-muted mb-2">{canDoEdit ? "Select the GRNs to calculate LD." : "No LD details."}</p>
                                            )}
                                            <div>
                                              <label>Total LD Amount:</label>
                                              <p>
                                                <b>&#8377; {doForm?.ld_amount || 0}</b>
                                              </p>
                                            </div>
                                          </td>
                                        </tr>
                                        <tr>
                                          <td>Penalty for Drawing submission</td>
                                          <td className="btn_value">
                                            <div className="me-3">
                                              <label htmlFor="DADD">Actual Delivery Date:</label>
                                              <p>
                                                <b>{form?.a_drawing_date && formatDate(form?.a_drawing_date)}</b>
                                              </p>
                                            </div>
                                            <div className="me-3">
                                              <label htmlFor="DCDD">Contractual Delivery Date:</label>
                                              <p>
                                                <b>{form?.c_drawing_date && formatDate(form?.c_drawing_date)}</b>
                                              </p>
                                            </div>
                                            <div>
                                              <label>Amount:</label>
                                              <p>&#8377; {doForm?.drg_penalty}</p>
                                            </div>
                                          </td>
                                        </tr>
                                        <tr>
                                          <td>Penalty for QAP submission</td>
                                          <td className="btn_value">
                                            <div className="me-3">
                                              <label htmlFor="QADD">Actual Delivery Date:</label>
                                              <p>
                                                <b>{form?.a_qap_date && formatDate(form?.a_qap_date)}</b>
                                              </p>
                                            </div>
                                            <div className="me-3">
                                              <label htmlFor="QCDD">Contractual Delivery Date:</label>
                                              <p>
                                                <b>{form?.c_qap_date && formatDate(form?.c_qap_date)}</b>
                                              </p>
                                            </div>
                                            <div>
                                              <label>Amount:</label>
                                              <p>&#8377; {doForm?.qap_penalty}</p>
                                            </div>
                                          </td>
                                        </tr>
                                        <tr>
                                          <td>Penalty for ILMS submission</td>
                                          <td className="btn_value">
                                            <div className="me-3">
                                              <label htmlFor="LADD">Actual Delivery Date:</label>
                                              <p>
                                                <b>{form?.a_ilms_date && formatDate(form?.a_ilms_date)}</b>
                                              </p>
                                            </div>
                                            <div className="me-3">
                                              <label htmlFor="LCDD">Contractual Delivery Date:</label>
                                              <p>
                                                <b>{form?.c_ilms_date && formatDate(form?.c_ilms_date)}</b>
                                              </p>
                                            </div>
                                            <div>
                                              <label>Amount:</label>
                                              <p>&#8377; {doForm?.ilms_penalty}</p>
                                            </div>
                                          </td>
                                        </tr>
                                        <tr>
                                          <td>
                                            Estimated Penalty{" "}
                                            <div className="d-flex gap-2 align-items-center">
                                              <span>Max Penalty </span>
                                              <select
                                                name="max_penalty"
                                                id=""
                                                className="form-select"
                                                style={{ maxWidth: "100px" }}
                                                value={doForm?.max_penalty ?? "select"}
                                                onChange={(e) => {
                                                  const val = e.target.value;
                                                  setDoForm((prev) => ({
                                                    ...prev,
                                                    max_penalty: val,
                                                  }));
                                                }}
                                              >
                                                <option value="select">Select Penalty</option>
                                                <option value="0">0%</option>
                                                <option value="1">1%</option>
                                                <option value="2">2%</option>
                                                <option value="3">3%</option>
                                                <option value="4">4%</option>
                                                <option value="5">5%</option>
                                              </select>
                                            </div>
                                          </td>
                                          <td className="btn_value">
                                            <p>&#8377; {doForm?.p_estimate_amount}</p>
                                          </td>
                                        </tr>
                                        <tr>
                                          <td>Retension (BG)if any (%)</td>
                                          <td className="btn_value">
                                            <input
                                              type="number"
                                              name="o_ret_per"
                                              className="form-control"
                                              value={doForm?.o_ret_per}
                                              onChange={(e) => {
                                                let value = e.target.value;
                                                if (value > 100) value = 100;
                                                if (value < 0) value = 0;
                                                setDoForm((prev) => ({
                                                  ...prev,
                                                  o_ret_per: value,
                                                }));
                                              }}
                                              onWheel={inputOnWheelPrevent}
                                              min="0"
                                              max="100"
                                            />
                                            <span className="ms-1">%</span>
                                            <span className="ms-2">Retension Amount: {doForm?.other_deduction}</span>
                                          </td>
                                        </tr>
                                        {/* ===== ANY OTHER DEDUCTION - COMPLETE ROW ===== */}
                                        {canDoEdit ? (
                                          <tr>
                                            <td>
                                              Any Other Deduction / Retention
                                              <div className="d-flex gap-2 align-items-center mt-1">
                                                <span>Category</span>
                                                <select
                                                  className="form-select"
                                                  style={{ maxWidth: "180px" }}
                                                  value={doForm?.any_other_category || ""}
                                                  onChange={(e) => {
                                                    const cat = e.target.value;
                                                    // Reset both when category changes
                                                    setDoForm((prev) => ({
                                                      ...prev,
                                                      any_other_category: cat,
                                                      // Reset deduction
                                                      any_other_deduction_type: "",
                                                      any_other_deduction_value: "",
                                                      any_other_deduction_amount: 0,
                                                      any_other_deduction_remarks: "",
                                                      any_other_deduction_file: null,
                                                      any_other_deduction_filename: "",
                                                      any_other_deduction_file_path: "",
                                                      any_other_deduction_file_id: "",
                                                      // Reset retention
                                                      any_other_retension_type: "",
                                                      any_other_retension_value: "",
                                                      any_other_retension_amount: 0,
                                                      any_other_retension_remarks: "",
                                                      any_other_retension_file: null,
                                                      any_other_retension_filename: "",
                                                      any_other_retension_file_path: "",
                                                      any_other_retension_file_id: "",
                                                    }));
                                                  }}
                                                >
                                                  <option value="">Select Category</option>
                                                  <option value="deduction">Any Other Deduction</option>
                                                  <option value="retention">Any Other Retention</option>
                                                </select>
                                              </div>
                                              {/* Type dropdown — category select hone ke baad dikhega */}
                                              {doForm?.any_other_category && (
                                                <div className="d-flex gap-2 align-items-center mt-2">
                                                  <span>Type</span>
                                                  <select
                                                    className="form-select"
                                                    style={{ maxWidth: "130px" }}
                                                    value={
                                                      doForm?.any_other_category === "deduction" ? doForm?.any_other_deduction_type || "" : doForm?.any_other_retension_type || ""
                                                    }
                                                    onChange={(e) => {
                                                      const newType = e.target.value;
                                                      if (doForm?.any_other_category === "deduction") {
                                                        setDoForm((prev) => ({
                                                          ...prev,
                                                          any_other_deduction_type: newType,
                                                          any_other_deduction_value: "",
                                                          any_other_deduction_amount: 0,
                                                          any_other_deduction_remarks: "",
                                                          any_other_deduction_file: null,
                                                          any_other_deduction_filename: "",
                                                          any_other_deduction_file_path: "",
                                                          any_other_deduction_file_id: "",
                                                        }));
                                                      } else {
                                                        setDoForm((prev) => ({
                                                          ...prev,
                                                          any_other_retension_type: newType,
                                                          any_other_retension_value: "",
                                                          any_other_retension_amount: 0,
                                                          any_other_retension_remarks: "",
                                                          any_other_retension_file: null,
                                                          any_other_retension_filename: "",
                                                          any_other_retension_file_path: "",
                                                          any_other_retension_file_id: "",
                                                        }));
                                                      }
                                                    }}
                                                  >
                                                    <option value="">Select</option>
                                                    <option value="percent">Percent (%)</option>
                                                    <option value="price">Price (₹)</option>
                                                  </select>
                                                </div>
                                              )}
                                            </td>

                                            <td className="btn_value">
                                              {/* ───── DEDUCTION UI ───── */}
                                              {doForm?.any_other_category === "deduction" && (
                                                <AnyOtherDynamicFields
                                                  typeKey="any_other_deduction_type"
                                                  valueKey="any_other_deduction_value"
                                                  amountKey="any_other_deduction_amount"
                                                  remarksKey="any_other_deduction_remarks"
                                                  fileKey="any_other_deduction_file"
                                                  filenameKey="any_other_deduction_filename"
                                                  filepathKey="any_other_deduction_file_path"
                                                  fileidKey="any_other_deduction_file_id"
                                                  doForm={doForm}
                                                  setDoForm={setDoForm}
                                                  netClaimAmount={data?.net_claim_amount}
                                                  token={token}
                                                  id={id}
                                                />
                                              )}

                                              {/* ───── RETENTION UI ───── */}
                                              {doForm?.any_other_category === "retention" && (
                                                <AnyOtherDynamicFields
                                                  typeKey="any_other_retension_type"
                                                  valueKey="any_other_retension_value"
                                                  amountKey="any_other_retension_amount"
                                                  remarksKey="any_other_retension_remarks"
                                                  fileKey="any_other_retension_file"
                                                  filenameKey="any_other_retension_filename"
                                                  filepathKey="any_other_retension_file_path"
                                                  fileidKey="any_other_retension_file_id"
                                                  doForm={doForm}
                                                  setDoForm={setDoForm}
                                                  netClaimAmount={data?.net_claim_amount}
                                                  token={token}
                                                  id={id}
                                                />
                                              )}
                                            </td>
                                          </tr>
                                        ) : (
                                          <tr>
                                            <td>Any Other Deduction</td>
                                            <td className="btn_value">
                                              <b>&#8377; {num(doForm?.any_other_deduction_amount)}</b>
                                              {doForm?.any_other_deduction_remarks && <span className="ms-3 text-muted">{doForm.any_other_deduction_remarks}</span>}
                                            </td>
                                          </tr>
                                        )}
                                        {/* ===== ANY OTHER DEDUCTION END ===== */}
                                        <tr>
                                          <td>Total deductions (Dealing Officer)</td>
                                          <td>
                                            <b>&#8377; {isNaN(doForm?.total_deduction) ? 0 : doForm?.total_deduction}</b>
                                          </td>
                                        </tr>
                                        <tr>
                                          <td>Net payable (with GST)</td>
                                          <td>
                                            <b>&#8377; {isNaN(doForm?.net_payable_amount) ? 0 : doForm?.net_payable_amount}</b>
                                          </td>
                                        </tr>
                                        <tr>
                                          <td>
                                            Remarks (Dealing Officer) <span className="red">*</span>
                                          </td>
                                          <td>
                                            <textarea
                                              className="form-control"
                                              rows={3}
                                              placeholder="Enter remarks..."
                                              value={doForm?.remarks || ""}
                                              readOnly={!canDoEdit}
                                              onChange={(e) =>
                                                setDoForm((prev) => ({
                                                  ...prev,
                                                  remarks: e.target.value,
                                                }))
                                              }
                                              style={{ resize: "vertical", minHeight: "80px" }}
                                            />
                                          </td>
                                        </tr>
                                      </tbody>
                                    </table>
                                  </fieldset>
                                </div>
                                {canDoEdit && (
                                  <>
                                    <p>Certified that Invoice has been verified w.r.t PO and recommanded for release of payment subject to satutatory deduction.</p>
                                    <div className="row">
                                      <div className="col-6 text-start">
                                        <DynamicButton
                                          label={isReforward ? "Re-forward to Finance" : "Forward to Finance"}
                                          onClick={approveByDO}
                                          className="btn fw-bold btn-primary me-3"
                                        />
                                        <button type="button" className="btn btn-sm btn-primary me-3" onClick={() => navigate(`/invoice-and-payment-process/${id}`)}>
                                          BACK
                                        </button>
                                      </div>
                                      <div className="col-6 text-end">
                                        {showRemarks ? (
                                          <>
                                            <input
                                              type="text"
                                              placeholder="Enter remarks"
                                              value={remarks}
                                              onChange={(e) => setRemarks(e.target.value)}
                                              className="form-control mb-2"
                                            />
                                            <DynamicButton label="Submit Rejection" className="btn fw-bold btn-danger" onClick={rejectBTN} />
                                          </>
                                        ) : (
                                          <button type="button" className="btn fw-bold btn-danger" onClick={() => setShowRemarks(true)}>
                                            REJECT
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      )}
                      {(canFinanceEdit || (doSaved?.finance_at && (isDO || isFinanceUser))) && (
                        <div className="col-12">
                          <div className="card">
                            <h3 className="m-3">FINANCE DEPARTMENT:</h3>
                            <div className="card-body p-3">
                              <div className="table-responsive">
                                <table className="table table-striped table-bordered table_height">
                                  <tbody style={{ maxHeight: "100%" }}>
                                    {canFinanceEdit ? (
                                      <StatutoryDeductions
                                        poNo={id}
                                        token={token}
                                        netBasic={data?.net_claim_amount}
                                        netWithGst={data?.net_with_gst}
                                        cSdbgDate={form?.c_sdbg_date}
                                        aSdbgDate={form?.a_sdbg_date}
                                        onChange={setStatutory}
                                        initialRows={savedDeductions}
                                      />
                                    ) : (
                                      <>
                                        <SavedDeductionRows poNo={id} btnNum={state} token={token} />
                                        <tr>
                                          <td>Total Statutory Deductions</td>
                                          <td className="btn_value">
                                            <b>&#8377; {num(doSaved?.statutory_deduction)}</b>
                                          </td>
                                        </tr>
                                      </>
                                    )}
                                    <tr>
                                      <td>Net payable after DO deductions</td>
                                      <td>
                                        <b>&#8377; {doNetPayable}</b>
                                      </td>
                                    </tr>
                                    <tr>
                                      <td>Final net payable</td>
                                      <td>
                                        <b>&#8377; {canFinanceEdit ? finalNetPayable : num(doSaved?.final_net_payable)}</b>
                                      </td>
                                    </tr>
                                    {canFinanceEdit ? (
                                      <tr>
                                        <td>
                                          Remarks / Observations<span className="mandatorystart"> *</span>
                                        </td>
                                        <td>
                                          <textarea
                                            className="form-control"
                                            rows={3}
                                            placeholder="Remarks for SAP, or observations when returning to the Dealing Officer"
                                            value={financeRemarks}
                                            onChange={(e) => setFinanceRemarks(e.target.value)}
                                            style={{ resize: "vertical", minHeight: "80px" }}
                                          />
                                        </td>
                                      </tr>
                                    ) : (
                                      <>
                                        <tr>
                                          <td>Finance remarks</td>
                                          <td>{doSaved?.finance_remarks || "--"}</td>
                                        </tr>
                                        <tr>
                                          <td>SAP (ZFBC)</td>
                                          <td>
                                            {doSaved?.sap_zfbc_status === "SENT" ? (
                                              <span className="badge bg-success">Posted to SAP</span>
                                            ) : (
                                              <span className="badge bg-warning text-dark">SAP posting pending</span>
                                            )}
                                          </td>
                                        </tr>
                                      </>
                                    )}
                                  </tbody>
                                </table>
                              </div>
                              {canFinanceEdit && (
                                <div className="row">
                                  <div className="col-6 text-start">
                                    <DynamicButton label="Submit" onClick={() => financeSubmit("APPROVE")} className="btn fw-bold btn-primary me-3" />
                                    <button type="button" className="btn btn-sm btn-primary me-3" onClick={() => navigate(`/invoice-and-payment-process/${id}`)}>
                                      BACK
                                    </button>
                                  </div>
                                  <div className="col-6 text-end">
                                    <DynamicButton label="Return to DO" onClick={() => financeSubmit("RETURN")} className="btn fw-bold btn-danger" />
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </form>
                </div>
              </div>
            </div>
            <Footer />
          </div>
        </div>
      </div>
    </>
  );
};

export default BillsMaterialHybridEdit;
