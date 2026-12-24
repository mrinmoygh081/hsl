import React, { useEffect, useState } from "react";
import { toast } from "react-toastify";
import { apiCallBack } from "../utils/fetchAPIs";
import DynamicButton from "../Helpers/DynamicButton";
import { formatDate } from "../utils/getDateTimeNow";
import BgInterestAlert from "./BgInterestAlert";

const money = (n) => (Number(n) || 0).toFixed(2);

/**
 * Finance: release a material bill's retentions (BG Retention, Any Other Retention, PF / ESI,
 * Security Deposit From Contractors, Advance Adjustment) in SAP, fully or partly, against its F-41 document.
 */
const RetentionReleasePopup = ({ item, token, onClose }) => {
  const [info, setInfo] = useState(null);
  const [rows, setRows] = useState({});
  const [remarks, setRemarks] = useState("");

  const load = async () => {
    const res = await apiCallBack(
      "GET",
      `po/btn/retention-release?btn_num=${encodeURIComponent(item.btn_num)}&purchasing_doc_no=${encodeURIComponent(item.purchasing_doc_no)}`,
      null,
      token,
    );
    if (!res?.status) {
      toast.error(res?.message || "Could not load the retentions.");
      return;
    }
    setInfo(res.data);
    setRows(
      Object.fromEntries(
        (res.data?.items || []).map((i) => [i.deduction_key, { checked: false, amount: i.remaining > 0 ? money(i.remaining) : "" }]),
      ),
    );
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.btn_num, item.purchasing_doc_no]);

  const setRow = (key, patch) => setRows((prev) => ({ ...prev, [key]: { ...prev[key], ...patch } }));

  const chosen = (info?.items || []).filter((i) => rows[i.deduction_key]?.checked);
  const total = chosen.reduce((s, i) => s + (Number(rows[i.deduction_key]?.amount) || 0), 0);

  const submit = async () => {
    if (!chosen.length) return toast.warn("Please choose at least one retention to release.");
    for (const i of chosen) {
      const amount = Number(rows[i.deduction_key]?.amount);
      if (!(amount > 0) || amount > i.remaining + 0.001) {
        return toast.warn(`${i.label}: the release amount must be more than 0 and at most ${money(i.remaining)}.`);
      }
    }
    if (!remarks.trim()) return toast.warn("Please enter remarks.");

    const res = await apiCallBack(
      "POST",
      "po/btn/retention-release",
      {
        btn_num: item.btn_num,
        purchasing_doc_no: item.purchasing_doc_no,
        remarks: remarks.trim(),
        lines: chosen.map((i) => ({ deduction_key: i.deduction_key, amount: Number(rows[i.deduction_key].amount) })),
      },
      token,
    );
    if (res?.status) {
      toast.success(res.message);
      (res.data?.sap_messages || []).forEach((m) => toast.warn(`SAP: ${m}`));
      setRemarks("");
      await load();
    } else {
      toast.error(res?.message || "Retention release failed.");
    }
  };

  const canRelease = info && !info.blocker;

  return (
    <div className="popup active">
      <div className="card card-xxl-stretch mb-5 mb-xxl-8">
        <div className="card-header border-0 pt-5">
          <h3 className="card-title align-items-start flex-column">
            <span className="card-label fw-bold fs-3 mb-1">{`Retention Release — BTN ${item.btn_num}`}</span>
            {info?.ref_doc && (
              <span className="text-muted fs-7">
                {`Retention (F-41) document: ${info.ref_doc}/${info.ref_fiscal_year}`}
              </span>
            )}
          </h3>
          <button type="button" className="btn fw-bold btn-danger" onClick={onClose}>
            Close
          </button>
        </div>

        {!info ? (
          <p className="p-3">Loading...</p>
        ) : (
          <div className="p-3" style={{ overflow: "auto", maxHeight: "70vh" }}>
            {info.items.some((i) => i.deduction_key === "BG_RETENTION" && i.remaining > 0) && (
              <BgInterestAlert interest={info.bg_interest}>
                <span>Recover it from a bill of this PO, or keep this amount back from the BG Retention release.</span>
              </BgInterestAlert>
            )}
            {info.blocker && <p className="text-danger fw-bold">{info.blocker}</p>}
            {info.items.length > 0 && (
              <table className="table table-bordered table-sm">
                <thead>
                  <tr>
                    <th>Release</th>
                    <th>Retention</th>
                    <th>GL Account</th>
                    <th>Retained</th>
                    <th>Released</th>
                    <th>Remaining</th>
                    <th>Release Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {info.items.map((i) => {
                    const row = rows[i.deduction_key] || {};
                    const disabled = !canRelease || !(i.remaining > 0);
                    return (
                      <tr key={i.deduction_key}>
                        <td>
                          <input
                            type="checkbox"
                            aria-label={`Release ${i.label}`}
                            checked={!!row.checked}
                            disabled={disabled}
                            onChange={(e) => setRow(i.deduction_key, { checked: e.target.checked })}
                          />
                        </td>
                        <td>{i.label}</td>
                        <td>{i.gl_account || "-"}</td>
                        <td>{money(i.retained)}</td>
                        <td>{money(i.released)}</td>
                        <td>{money(i.remaining)}</td>
                        <td>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            className="form-control form-control-sm"
                            aria-label={`Release amount for ${i.label}`}
                            value={row.amount ?? ""}
                            disabled={disabled || !row.checked}
                            onChange={(e) => setRow(i.deduction_key, { amount: e.target.value })}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}

            {canRelease && (
              <>
                <div className="mb-3">
                  <label htmlFor="retentionReleaseRemarks">
                    Remarks <span className="red">*</span>
                  </label>
                  <textarea
                    id="retentionReleaseRemarks"
                    className="form-control"
                    rows="2"
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                  />
                </div>
                <div className="d-flex align-items-center gap-3 mb-3">
                  <strong>{`Total to release: ${money(total)}`}</strong>
                  <DynamicButton
                    label="RELEASE IN SAP"
                    onClick={submit}
                    className="btn fw-bold btn-primary"
                    confirmMessage={`Release ${money(total)} of retention for BTN ${item.btn_num} in SAP?`}
                  />
                </div>
              </>
            )}

            {info.releases.length > 0 && (
              <>
                <h5 className="mt-3">Release History</h5>
                <table className="table table-bordered table-sm">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>SAP Retention Document</th>
                      <th>Retentions</th>
                      <th>Amount</th>
                      <th>Released By</th>
                      <th>Remarks</th>
                    </tr>
                  </thead>
                  <tbody>
                    {info.releases.map((r) => (
                      <tr key={r.id}>
                        <td>{r.released_at ? formatDate(r.released_at) : "-"}</td>
                        <td>
                          {r.sap_retention_doc_no}
                          {r.sap_retention_fiscal_year ? `/${r.sap_retention_fiscal_year}` : ""}
                          {r.sap_messages && <small className="d-block text-warning">{r.sap_messages}</small>}
                        </td>
                        <td>
                          {(r.lines || []).map((l) => (
                            <div key={l.deduction_key}>
                              {l.item_text}: {money(l.amount)}
                            </div>
                          ))}
                        </td>
                        <td>{money(r.total_amount)}</td>
                        <td>{r.released_by_name || r.released_by}</td>
                        <td>{r.remarks}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default RetentionReleasePopup;
