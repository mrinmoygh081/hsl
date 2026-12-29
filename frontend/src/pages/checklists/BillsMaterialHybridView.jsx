import React, { Fragment, useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import SideBar from "../../components/SideBar";
import Header from "../../components/Header";
import Footer from "../../components/Footer";
import { useSelector } from "react-redux";
import { actionHandlerByDO } from "../../Helpers/BTNChecklist";
import { calculateNetPay, calculatePenalty, checkTypeArr } from "../../utils/smallFun";
import { apiCallBack } from "../../utils/fetchAPIs";
import { formatDate, formatFilePath } from "../../utils/getDateTimeNow";
import { initialDOData, initialData } from "../../data/btnData";
import BTNMaterialVendorInfo from "../../components/BTNMaterialVendorInfo";
import { FaCaretLeft } from "react-icons/fa";
import { SavedDeductionRows } from "../../components/StatutoryDeductions";
import { BILL_CATEGORY_SERVICE } from "../../constants/BTNContants";

const BillsMaterialHybridView = () => {
  const navigate = useNavigate();
  const { isDO } = useSelector((state) => state.selectedPO);
  const { user, token } = useSelector((state) => state.auth);
  const { id } = useParams();
  const { state } = useLocation();
  const [doData, setDoData] = useState(null);
  const [data, setData] = useState(null);
  const isService = data?.bill_category === BILL_CATEGORY_SERVICE;
  const [form, setForm] = useState(initialData);
  initialDOData.btn_num = state;
  const [doForm, setDoForm] = useState(initialDOData);
  const [loading, setLoading] = useState(false);
  const [impDates, setImpDates] = useState(null);
  const [financeDeductions, setFinanceDeductions] = useState([]);

  const getBTNDOData = async () => {
    try {
      const d = await apiCallBack(
        "GET",
        `po/btn/btn_do?btn_num=${state}`,
        null,
        token,
      );

      console.log("Finance deductions API response:", d?.data);
      if (d?.status && checkTypeArr(d?.data)) {
        setDoData(d?.data[0]);
      }
    } catch (error) {
      console.error("Error fetching WDC list:", error);
    }
  };

  const getDataByBTN = async () => {
    setLoading(true);
    try {
      const d = await apiCallBack(
        "GET",
        `po/btn/btn_num?id=${id}&btn_num=${state}`,
        null,
        token,
      );
      if (d?.status && checkTypeArr(d?.data)) {
        setData(d?.data[0]);
      }
    } catch (error) {
      console.error("Error fetching WDC list:", error);
    } finally {
      setLoading(false);
    }
  };

  const getBTNData = async () => {
    try {
      const d = await apiCallBack(
        "GET",
        `po/btn/getBTNData?id=${id}`,
        null,
        token,
      );
      if (d?.status) {
        setImpDates(d?.data);
      }
    } catch (error) {
      console.error("Error fetching WDC list:", error);
    }
  };

  const getFinanceDeductions = async () => {
    try {
      const d = await apiCallBack(
        "GET",
        `po/btn/deductions?poNo=${id}&btn_num=${state}`,
        null,
        token,
      );

      if (d?.status && Array.isArray(d?.data)) {
        setFinanceDeductions(d.data);
      }
    } catch (error) {
      console.error("Error fetching Finance deductions:", error);
    }
  };

  const normalizeDeductionType = (value = "") =>
    value.toUpperCase().replace(/[^A-Z0-9]/g, "");

  const getFinanceDeduction = (rows, types) => {
    return rows.find((item) =>
      types.includes(normalizeDeductionType(item.deduction_type)),
    );
  };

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

  useEffect(() => {
    getBTNDOData();
    getDataByBTN();
    getBTNData();
    getFinanceDeductions();
  }, []);

  useEffect(() => {
    const { ld_c_date, ld_ge_date, total_price } = doForm;
    if (ld_c_date && ld_ge_date) {
      let p_amt = calculatePenalty(ld_c_date, ld_ge_date, total_price, 0.5, 5);
      setDoForm({ ...doForm, ld_amount: p_amt });
    }
  }, [doForm?.ld_c_date, doForm?.ld_ge_date]);

  console.log("data", data);
  console.log("doData", doData);

  // ✅ Helper — any other deduction ya retention ka data hai ki nahi
  const hasDeduction = doData?.any_other_deduction_amount > 0;
  const hasRetention = doData?.any_other_retension_amount > 0;

  return (
    <>
      <div className="d-flex flex-column flex-root">
        <div className="page d-flex flex-row flex-column-fluid">
          <SideBar />
          <div className="wrapper d-flex flex-column flex-row-fluid">
            <Header title={isService ? "Bills for Service PO" : "Bills for Material PO"} id={id} />
            <div className="content d-flex flex-column flex-column-fluid">
              <div className="post d-flex flex-column-fluid">
                <div className="container">
                  <form>
                    <div className="row g-5 g-xl-8">
                      <div className="col-12">
                        <div className="card">
                          <h3 className="d-flex align-items-center m-3 styled-header">
                            <button
                              className="btn_icon me-3"
                              type="button"
                              onClick={() =>
                                navigate(`/invoice-and-payment-process/${id}`)
                              }
                            >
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

                      {doData ? (
                        <div className="col-12">
                          <div className="card">
                            <h3 className="m-3">ENTRY BY DEALING OFFICER:</h3>
                            <div className="card-body p-3">
                              <div className="tab-content">
                                <div className="table-responsive">
                                  <table className="table table-striped table-bordered table_height">
                                    <tbody style={{ maxHeight: "100%" }}>
                                      {/* BTN Number */}
                                      <tr>
                                        <td>BTN Number:</td>
                                        <td className="btn_value">
                                          <b>{doData?.btn_num}</b>
                                        </td>
                                      </tr>

                                      {/* Liquidated Damage */}
                                      <tr>
                                        <td>Liquidated damage</td>
                                        <td className="btn_value">
                                          <div className="me-3">
                                            <label htmlFor="GED">
                                              {isService ? "Work Completion Date:" : "Gate Entry Date:"}
                                            </label>
                                            <br />
                                            <b>
                                              {doData?.ld_ge_date &&
                                                formatDate(
                                                  doData?.ld_ge_date * 1000,
                                                )}
                                            </b>
                                          </div>
                                          <div className="me-3">
                                            <label htmlFor="CLD">
                                              Contractual Delivery Date:
                                            </label>
                                            <br />
                                            <b>
                                              {doData?.contractual_ld &&
                                                formatDate(
                                                  doData?.contractual_ld,
                                                )}
                                            </b>
                                          </div>
                                          <div>
                                            <label>Amount:</label>
                                            <p>{doData?.ld_amount}</p>
                                          </div>
                                        </td>
                                      </tr>

                                      {/* Penalty for Drawing */}
                                      <tr>
                                        <td>Penalty for Drawing submission</td>
                                        <td className="btn_value">
                                          <div className="me-3">
                                            <label>Actual Delivery Date:</label>
                                            <p>
                                              <b>
                                                {form?.a_drawing_date &&
                                                  formatDate(
                                                    form?.a_drawing_date,
                                                  )}
                                              </b>
                                            </p>
                                          </div>
                                          <div className="me-3">
                                            <label>
                                              Contractual Delivery Date:
                                            </label>
                                            <p>
                                              <b>
                                                {form?.c_drawing_date &&
                                                  formatDate(
                                                    form?.c_drawing_date,
                                                  )}
                                              </b>
                                            </p>
                                          </div>
                                          <div>
                                            <label>Amount:</label>
                                            <p>{doData?.drg_penalty}</p>
                                          </div>
                                        </td>
                                      </tr>

                                      {/* Penalty for QAP */}
                                      <tr>
                                        <td>Penalty for QAP submission</td>
                                        <td className="btn_value">
                                          <div className="me-3">
                                            <label>Actual Delivery Date:</label>
                                            <p>
                                              <b>
                                                {form?.a_qap_date &&
                                                  formatDate(form?.a_qap_date)}
                                              </b>
                                            </p>
                                          </div>
                                          <div className="me-3">
                                            <label>
                                              Contractual Delivery Date:
                                            </label>
                                            <p>
                                              <b>
                                                {form?.c_qap_date &&
                                                  formatDate(form?.c_qap_date)}
                                              </b>
                                            </p>
                                          </div>
                                          <div>
                                            <label>Amount:</label>
                                            <p>{doData?.qap_penalty}</p>
                                          </div>
                                        </td>
                                      </tr>

                                      {/* Penalty for ILMS */}
                                      <tr>
                                        <td>Penalty for ILMS submission</td>
                                        <td className="btn_value">
                                          <div className="me-3">
                                            <label>Actual Delivery Date:</label>
                                            <p>
                                              <b>
                                                {form?.a_ilms_date &&
                                                  formatDate(form?.a_ilms_date)}
                                              </b>
                                            </p>
                                          </div>
                                          <div className="me-3">
                                            <label>
                                              Contractual Delivery Date:
                                            </label>
                                            <p>
                                              <b>
                                                {form?.c_ilms_date &&
                                                  formatDate(form?.c_ilms_date)}
                                              </b>
                                            </p>
                                          </div>
                                          <div>
                                            <label>Amount:</label>
                                            <p>{doData?.ilms_penalty}</p>
                                          </div>
                                        </td>
                                      </tr>

                                      {/* Estimated Penalty */}
                                      <tr>
                                        <td>
                                          Estimated Penalty (Max LD:{" "}
                                          {doData?.max_ld || 0}%, Max Penalty:{" "}
                                          {doData?.max_penalty || 0}%)
                                        </td>
                                        <td className="btn_value">
                                          <p>
                                            {Math.min(
                                              (parseFloat(
                                                data?.icgrn_total || 0,
                                              ) *
                                                Number(
                                                  doData?.max_penalty || 0,
                                                )) /
                                                100,
                                              parseFloat(
                                                doData?.ilms_penalty || 0,
                                              ) +
                                                parseFloat(
                                                  doData?.qap_penalty || 0,
                                                ) +
                                                parseFloat(
                                                  doData?.drg_penalty || 0,
                                                ),
                                            ).toFixed(2)}
                                          </p>
                                        </td>
                                      </tr>

                                      {/* Retention Amount */}
                                      <tr>
                                        <td>Retention Amount</td>
                                        <td className="btn_value">
                                          <b>{doData?.other_deduction || 0}</b>
                                        </td>
                                      </tr>

                                      {/* ✅ Any Other Deduction */}
                                      <tr>
                                        <td>Any Other Deduction</td>
                                        <td className="btn_value">
                                          {hasDeduction ? (
                                            <div className="d-flex flex-wrap gap-3 align-items-start">
                                              {/* Amount */}
                                              <div>
                                                <label
                                                  className="text-muted"
                                                  style={{ fontSize: "12px" }}
                                                >
                                                  Deduction Amount:
                                                </label>
                                                <p className="mb-0">
                                                  <b>
                                                    {
                                                      doData?.any_other_deduction_amount
                                                    }
                                                  </b>
                                                </p>
                                              </div>

                                              {/* Rate — sirf percent type mein hoga */}
                                              {doData?.any_other_deduction_rate && (
                                                <div>
                                                  <label
                                                    className="text-muted"
                                                    style={{ fontSize: "12px" }}
                                                  >
                                                    Rate:
                                                  </label>
                                                  <p className="mb-0">
                                                    <b>
                                                      {
                                                        doData?.any_other_deduction_rate
                                                      }
                                                      %
                                                    </b>
                                                  </p>
                                                </div>
                                              )}

                                              {/* Remarks */}
                                              {doData?.any_other_deduction_remarks && (
                                                <div>
                                                  <label
                                                    className="text-muted"
                                                    style={{ fontSize: "12px" }}
                                                  >
                                                    Remarks:
                                                  </label>
                                                  <p className="mb-0">
                                                    <b>
                                                      {
                                                        doData?.any_other_deduction_remarks
                                                      }
                                                    </b>
                                                  </p>
                                                </div>
                                              )}

                                              {/* Document */}
                                              {doData?.any_other_deduction_file_path && (
                                                <div>
                                                  <label
                                                    className="text-muted"
                                                    style={{ fontSize: "12px" }}
                                                  >
                                                    Document:
                                                  </label>
                                                  <p className="mb-0">
                                                    <a
                                                      href={formatFilePath(
                                                        doData?.any_other_deduction_file_path,
                                                      )}
                                                      target="_blank"
                                                      rel="noreferrer"
                                                      className="btn btn-sm btn-outline-primary"
                                                    >
                                                      📄{" "}
                                                      {doData?.any_other_deduction_filename ||
                                                        "View File"}
                                                    </a>
                                                  </p>
                                                </div>
                                              )}
                                            </div>
                                          ) : (
                                            <span className="text-muted">
                                              No deduction applied
                                            </span>
                                          )}
                                        </td>
                                      </tr>

                                      {/* ✅ Any Other Retention — NEW */}
                                      <tr>
                                        <td>Any Other Retention</td>
                                        <td className="btn_value">
                                          {hasRetention ? (
                                            <div className="d-flex flex-wrap gap-3 align-items-start">
                                              {/* Amount */}
                                              <div>
                                                <label
                                                  className="text-muted"
                                                  style={{ fontSize: "12px" }}
                                                >
                                                  Retention Amount (BG):
                                                </label>
                                                <p className="mb-0">
                                                  <b>
                                                    {
                                                      doData?.any_other_retension_amount
                                                    }
                                                  </b>
                                                </p>
                                              </div>

                                              {/* Rate — sirf percent type mein hoga */}
                                              {doData?.any_other_retension_rate && (
                                                <div>
                                                  <label
                                                    className="text-muted"
                                                    style={{ fontSize: "12px" }}
                                                  >
                                                    Rate:
                                                  </label>
                                                  <p className="mb-0">
                                                    <b>
                                                      {
                                                        doData?.any_other_retension_rate
                                                      }
                                                      %
                                                    </b>
                                                  </p>
                                                </div>
                                              )}

                                              {/* Remarks */}
                                              {doData?.any_other_retension_remarks && (
                                                <div>
                                                  <label
                                                    className="text-muted"
                                                    style={{ fontSize: "12px" }}
                                                  >
                                                    Remarks:
                                                  </label>
                                                  <p className="mb-0">
                                                    <b>
                                                      {
                                                        doData?.any_other_retension_remarks
                                                      }
                                                    </b>
                                                  </p>
                                                </div>
                                              )}

                                              {/* Document */}
                                              {doData?.any_other_retension_file_path && (
                                                <div>
                                                  <label
                                                    className="text-muted"
                                                    style={{ fontSize: "12px" }}
                                                  >
                                                    Document:
                                                  </label>
                                                  <p className="mb-0">
                                                    <a
                                                      href={formatFilePath(
                                                        doData?.any_other_retension_file_path,
                                                      )}
                                                      target="_blank"
                                                      rel="noreferrer"
                                                      className="btn btn-sm btn-outline-primary"
                                                    >
                                                      📄{" "}
                                                      {doData?.any_other_retension_filename ||
                                                        "View File"}
                                                    </a>
                                                  </p>
                                                </div>
                                              )}
                                            </div>
                                          ) : (
                                            <span className="text-muted">
                                              No retention applied
                                            </span>
                                          )}
                                        </td>
                                      </tr>

                                      <SavedDeductionRows
                                        poNo={id}
                                        btnNum={state}
                                        token={token}
                                      />

                                      {/* Total Deductions */}
                                      <tr>
                                        <td>Total deductions</td>
                                        <td>
                                          <b>{doData?.total_deduction}</b>
                                        </td>
                                      </tr>

                                      {/* Net Payable Amount */}
                                      <tr>
                                        <td>Net payable amount</td>
                                        <td>
                                          <b>{doData?.net_payable_amount}</b>
                                        </td>
                                      </tr>

                                      {/* ✅ Remarks — NEW */}
                                      {doData?.remarks && (
                                        <tr>
                                          <td>Remarks</td>
                                          <td>
                                            <div
                                              style={{
                                                background: "#f8f9fa",
                                                border: "1px solid #dee2e6",
                                                borderRadius: "6px",
                                                padding: "10px 14px",
                                                fontSize: "14px",
                                                color: "#374151",
                                                lineHeight: "1.6",
                                                whiteSpace: "pre-wrap",
                                              }}
                                            >
                                              {doData?.remarks}
                                            </div>
                                          </td>
                                        </tr>
                                      )}
                                    </tbody>
                                  </table>
                                </div>

                                <p>
                                  Certified that Invoice has been verified w.r.t
                                  PO and recommanded for release of payment
                                  subject to satutatory deduction.
                                </p>

                                {/* <div className="text-center">
                                  <button
                                    className="btn fw-bold btn-primary"
                                    onClick={() =>
                                      navigate(
                                        `/invoice-and-payment-process/${id}`,
                                      )
                                    }
                                  >
                                    BACK
                                  </button>
                                </div> */}
                              </div>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="col-12">
                          Waiting for the action from HSL.
                        </div>
                      )}

                      {doData?.finance_at && doData?.finance_by && (
                        <div className="col-12">
                          <div className="card">
                            <h3 className="m-3">
                              ENTRY BY FINANCE DEPARTMENT:
                            </h3>

                            <div className="card-body p-3">
                              <div className="table-responsive">
                                <table className="table table-striped table-bordered table_height">
                                  <tbody>
                                    {(() => {
                                      const tdsRows = financeDeductions.filter(
                                        (item) => item.deduction_type === "TDS",
                                      );
                                      // Bills approved before the TDS list
                                      const gstTds = getFinanceDeduction(
                                        financeDeductions,
                                        ["GSTTDS"],
                                      );
                                      const securityDeposit =
                                        getFinanceDeduction(financeDeductions, [
                                          "SECURITYDEPOSITCONTRACTORS",
                                        ]);
                                      const itTds = getFinanceDeduction(
                                        financeDeductions,
                                        ["ITTDS"],
                                      );
                                      const builderCess = getFinanceDeduction(
                                        financeDeductions,
                                        ["BUILDERCESS", "CESS"],
                                      );
                                      const pfEsi = getFinanceDeduction(
                                        financeDeductions,
                                        ["PFESI"],
                                      );
                                      const gstRetention = getFinanceDeduction(
                                        financeDeductions,
                                        ["GSTRETENTION", "GSTNOTPAID"],
                                      );
                                      const tcs = getFinanceDeduction(
                                        financeDeductions,
                                        ["TCS"],
                                      );
                                      const advance = getFinanceDeduction(
                                        financeDeductions,
                                        ["ADVANCEADJUSTMENT"],
                                      );
                                      const recoveries =
                                        financeDeductions.filter((item) =>
                                          [
                                            "OTHERRECOVERY",
                                            "OTHERRECOVERIES",
                                          ].includes(
                                            normalizeDeductionType(
                                              item.deduction_type,
                                            ),
                                          ),
                                        );

                                      const renderAmount = (item) =>
                                        Number(item?.amount || 0).toFixed(2);

                                      const renderRate = (item) =>
                                        item?.rate ? `${item.rate}%` : "None";

                                      const renderApplicable = (item) => (
                                        <span>
                                          {item
                                            ? "Applicable"
                                            : "Not Applicable"}
                                        </span>
                                      );

                                      return (
                                        <>
                                          {(tdsRows.length > 0 ||
                                            (!gstTds && !itTds)) && (
                                            <tr>
                                              <td>TDS</td>
                                              <td>
                                                {tdsRows.length
                                                  ? tdsRows.map((item) => (
                                                      <div key={item.tds_id}>
                                                        {item.tax_type} /{" "}
                                                        {item.tax_code} -{" "}
                                                        {item.tax_desc} (
                                                        {Number(item.rate)}%)
                                                        <b className="ms-4">
                                                          {renderAmount(item)}
                                                        </b>
                                                      </div>
                                                    ))
                                                  : renderApplicable(null)}
                                              </td>
                                            </tr>
                                          )}

                                          {gstTds && (
                                            <tr>
                                              <td>
                                                GST TDS ({Number(gstTds.rate)}%)
                                              </td>
                                              <td>
                                                {renderApplicable(gstTds)}
                                                <b className="ms-4">
                                                  {renderAmount(gstTds)}
                                                </b>
                                              </td>
                                            </tr>
                                          )}

                                          <tr>
                                            <td>
                                              Security Deposit From Contractors
                                              (
                                              {parseFloat(
                                                renderRate(securityDeposit),
                                              )}
                                              %)
                                            </td>
                                            <td>
                                              {renderApplicable(
                                                securityDeposit,
                                              )}
                                              <b className="ms-4">
                                                {renderAmount(securityDeposit)}
                                              </b>
                                            </td>
                                          </tr>

                                          {itTds && (
                                            <tr>
                                              <td>IT TDS</td>
                                              <td>
                                                {renderApplicable(itTds)}
                                                <b className="ms-4">
                                                  {renderAmount(itTds)}
                                                </b>
                                              </td>
                                            </tr>
                                          )}

                                          <tr>
                                            <td>Builder CESS (1%)</td>
                                            <td>
                                              {renderApplicable(builderCess)}
                                              <b className="ms-4">
                                                {renderAmount(builderCess)}
                                              </b>
                                            </td>
                                          </tr>

                                          <tr>
                                            <td>PF / ESI (30%)</td>
                                            <td>
                                              {renderApplicable(pfEsi)}
                                              <b className="ms-4">
                                                {renderAmount(pfEsi)}
                                              </b>
                                            </td>
                                          </tr>

                                          <tr>
                                            <td>GST Retention</td>
                                            <td>
                                              {renderApplicable(gstRetention)}
                                              <b className="ms-4">
                                                {renderAmount(gstRetention)}
                                              </b>
                                            </td>
                                          </tr>

                                          <tr>
                                            <td>TCS</td>
                                            <td>
                                              {renderApplicable(tcs)}

                                              <b className="ms-4">
                                                {renderAmount(tcs)}
                                              </b>
                                            </td>
                                          </tr>

                                          <tr>
                                            <td>
                                              Advance Adjustment (as per PO
                                              payment terms)
                                            </td>
                                            <td>
                                              <b>{renderAmount(advance)}</b>
                                              {advance?.remarks && (
                                                <p className="mb-0 mt-2">
                                                  Remarks: {advance.remarks}
                                                </p>
                                              )}
                                            </td>
                                          </tr>

                                          <tr>
                                            <td>
                                              Other Recoveries (water,
                                              electricity ...)
                                            </td>
                                            <td>
                                              {recoveries.length ? (
                                                recoveries.map(
                                                  (item, index) => (
                                                    <div
                                                      key={index}
                                                      className="mb-2"
                                                    >
                                                      <b>
                                                        {renderAmount(item)}
                                                      </b>
                                                      {item.remarks && (
                                                        <span className="ms-3">
                                                          {item.remarks}
                                                        </span>
                                                      )}
                                                    </div>
                                                  ),
                                                )
                                              ) : (
                                                <b>0.00</b>
                                              )}
                                            </td>
                                          </tr>
                                        </>
                                      );
                                    })()}

                                    <tr>
                                      <td>Total Statutory Deductions</td>
                                      <td>
                                        <b>
                                          {Number(
                                            doData?.statutory_deduction || 0,
                                          ).toFixed(2)}
                                        </b>
                                      </td>
                                    </tr>

                                    <tr>
                                      <td>Net Payable After DO Deductions</td>
                                      <td>
                                        <b>
                                          {Number(
                                            doData?.net_payable_amount || 0,
                                          ).toFixed(2)}
                                        </b>
                                      </td>
                                    </tr>

                                    <tr>
                                      <td>Final Net Payable</td>
                                      <td>
                                        <b>
                                          {Number(
                                            doData?.final_net_payable || 0,
                                          ).toFixed(2)}
                                        </b>
                                      </td>
                                    </tr>

                                    <tr>
                                      <td>Remarks / Observations</td>
                                      <td>
                                        <div
                                          style={{
                                            background: "#f8f9fa",
                                            border: "1px solid #dee2e6",
                                            borderRadius: "6px",
                                            padding: "10px 14px",
                                            whiteSpace: "pre-wrap",
                                          }}
                                        >
                                          {doData?.finance_remarks ||
                                            "No remarks provided"}
                                        </div>
                                      </td>
                                    </tr>

                                    <tr>
                                      <td>Finance Officer</td>
                                      <td>
                                        <b>{doData?.finance_by || "-"}</b>
                                      </td>
                                    </tr>

                                    <tr>
                                      <td>Finance Submission Date</td>
                                      <td>
                                        <b>
                                          {doData?.finance_at
                                            ? formatDate(
                                                Number(doData.finance_at),
                                              )
                                            : "-"}
                                        </b>
                                      </td>
                                    </tr>
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      <div className="col-12 text-center mb-5">
                        <button
                          type="button"
                          className="btn fw-bold btn-primary"
                          onClick={() =>
                            navigate(`/invoice-and-payment-process/${id}`)
                          }
                        >
                          BACK
                        </button>
                      </div>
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

export default BillsMaterialHybridView;
