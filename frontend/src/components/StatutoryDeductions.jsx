import React, { useEffect, useMemo, useRef, useState } from "react";
import { apiCallBack } from "../utils/fetchAPIs";
import { inputOnWheelPrevent } from "../utils/inputOnWheelPrevent";
import { formatDate } from "../utils/getDateTimeNow";

/* To-Be 6.15 statutory deductions on material bills, entered by Finance (Nodal / Dealing Finance Officer).
   Renders <tr> rows. `initialRows` = deductions saved earlier (e.g. bill returned to the DO and re-forwarded). */

export const DEDUCTION_LABELS = {
  BG_INTEREST: "BG Interest",
  GST_TDS: "GST TDS",
  SECURITY_DEPOSIT_CONTRACTORS: "Security Deposit From Contractors",
  IT_TDS: "IT TDS",
  BUILDER_CESS: "Builder CESS",
  PF_ESI: "PF / ESI",
  GST_NOT_PAID: "GST not paid by vendor",
  TCS: "TCS",
  ADVANCE_ADJUSTMENT: "Advance Adjustment",
  OTHER_RECOVERY: "Other Recovery",
};
const RECOVERY_TYPES = [
  "Water",
  "Electricity",
  "Rent",
  "Buy-back / Scrap",
  "Other",
];

const num = (v) => (Number.isFinite(parseFloat(v)) ? parseFloat(v) : 0);
const r2 = (v) => Math.round(num(v) * 100) / 100;
// epoch seconds / ms, or a date string -> ms
const toMs = (v) => {
  if (!v || v === "--") return null;
  if (!isNaN(v)) return Number(v) < 1e11 ? Number(v) * 1000 : Number(v);
  const t = new Date(v).getTime();
  return isNaN(t) ? null : t;
};

/** "% or amount" input used for IT TDS and TCS */
const PercentOrAmount = ({ value, onChange, base }) => (
  <div className="d-flex align-items-center gap-2 flex-wrap">
    <select
      className="form-select"
      style={{ maxWidth: "110px" }}
      value={value.mode}
      onChange={(e) => onChange({ mode: e.target.value, value: "" })}
    >
      <option value="">None</option>
      <option value="percent">%</option>
      <option value="amount">Amount</option>
    </select>
    {value.mode && (
      <input
        type="number"
        min="0"
        step="0.01"
        className="form-control"
        style={{ maxWidth: "140px" }}
        value={value.value}
        onWheel={inputOnWheelPrevent}
        onChange={(e) => onChange({ ...value, value: e.target.value })}
      />
    )}
    {value.mode === "percent" && <span>of {r2(base)}</span>}
  </div>
);

/* gstNotFiled: result of the live GST return check (true = not filed, false = filed, null = unknown).
   When known it decides "GST not paid by vendor" automatically and the checkbox is locked. */
const StatutoryDeductions = ({
  poNo,
  token,
  netBasic,
  netWithGst,
  cSdbgDate,
  aSdbgDate,
  onChange,
  onDefaults,
  initialRows,
  gstNotFiled = null,
  retentionDisabled = false,
}) => {
  const [defaults, setDefaults] = useState(null);
  const [bgInterest, setBgInterest] = useState({ on: false, bgAmount: "" });
  const [gstTdsOn, setGstTdsOn] = useState(false);
  const [sdContractorsOn, setSdContractorsOn] = useState(false);
  const [itTds, setItTds] = useState({ mode: "", value: "" });
  const [cessOn, setCessOn] = useState(false);
  const [pfEsiOn, setPfEsiOn] = useState(false);
  const [gstNotPaidOn, setGstNotPaidOn] = useState(false);
  const [tcs, setTcs] = useState({ mode: "", value: "" });
  const [advance, setAdvance] = useState({ amount: "", remarks: "" });
  const [recoveries, setRecoveries] = useState([]);

  useEffect(() => {
    if (!poNo || !token) return;
    (async () => {
      try {
        const res = await apiCallBack(
          "GET",
          `po/btn/deductionDefaults?poNo=${poNo}`,
          null,
          token,
        );
        // console.log(500, res.data.bg_percent);
        console.log(500, res);
        if (res?.status) {
          setDefaults(res.data);
          setGstTdsOn(Boolean(res.data?.gst_tds_applicable));
          setSdContractorsOn(Boolean(res.data?.sdc_applicable));

          setBgInterest((prev) => ({
            ...prev,
            bgAmount: res.data?.bg_amount ?? "",
          }));
          if (onDefaults) onDefaults(res.data);
        }
      } catch (error) {
        console.error("Error fetching deduction defaults:", error);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [poNo, token]);

  // Re-open with the saved deductions (once, after the PO defaults so they do not override them)
  const hydrated = useRef(false);
  useEffect(() => {
    if (hydrated.current || !defaults || !Array.isArray(initialRows)) return;
    hydrated.current = true;
    if (!initialRows.length) return;
    const one = (t) => initialRows.find((d) => d.deduction_type === t);
    const pctOrAmt = (d) =>
      d
        ? d.rate != null
          ? { mode: "percent", value: String(num(d.rate)) }
          : { mode: "amount", value: String(num(d.amount)) }
        : { mode: "", value: "" };
    const bg = one("BG_INTEREST");
    setBgInterest((prev) => ({
      on: !retentionDisabled && Boolean(bg),
      bgAmount: bg?.base_amount != null ? num(bg.base_amount) : prev.bgAmount,
    }));
    setGstTdsOn(Boolean(one("GST_TDS")));
    setSdContractorsOn(!retentionDisabled && Boolean(one("SECURITY_DEPOSIT_CONTRACTORS")));
    setItTds(pctOrAmt(one("IT_TDS")));
    setCessOn(Boolean(one("BUILDER_CESS")));
    setPfEsiOn(Boolean(one("PF_ESI")));
    setGstNotPaidOn(!retentionDisabled && Boolean(one("GST_NOT_PAID")));
    setTcs(pctOrAmt(one("TCS")));
    const adv = one("ADVANCE_ADJUSTMENT");
    if (adv)
      setAdvance({
        amount: String(num(adv.amount)),
        remarks: adv.remarks || "",
      });
    setRecoveries(
      initialRows
        .filter((d) => d.deduction_type === "OTHER_RECOVERY")
        .map((d) => {
          const [type, ...rest] = String(d.remarks || "").split(" - ");
          return RECOVERY_TYPES.includes(type)
            ? { type, amount: String(num(d.amount)), remarks: rest.join(" - ") }
            : {
                type: "Other",
                amount: String(num(d.amount)),
                remarks: d.remarks || "",
              };
        }),
    );
  }, [defaults, initialRows, retentionDisabled]);

  useEffect(() => {
    if (retentionDisabled) {
      setBgInterest((prev) => ({ ...prev, on: false }));
      setSdContractorsOn(false);
      setGstNotPaidOn(false);
    }
  }, [retentionDisabled]);

  // const rates = useMemo(
  //   () =>
  //     defaults?.rates || {
  //       BG_INTEREST: 8.75,
  //       GST_TDS: 2,
  //       BUILDER_CESS: 1,
  //       PF_ESI: 30,
  //     },
  //   [defaults],
  // );

  const rates = useMemo(
    () => ({
      BG_INTEREST: defaults?.rates?.BG_INTEREST ?? 8.75,
      GST_TDS: defaults?.rates?.GST_TDS ?? 2,
      SECURITY_DEPOSIT_CONTRACTORS: Number(defaults?.bg_percent ?? 0),
      BUILDER_CESS: defaults?.rates?.BUILDER_CESS ?? 1,
      PF_ESI: defaults?.rates?.PF_ESI ?? 30,
    }),
    [defaults],
  );

  const base = num(netBasic);
  const gstAmount = Math.max(0, num(netWithGst) - base);
  const cMs = toMs(cSdbgDate);
  const aMs = toMs(aSdbgDate);
  const bgDelayDays =
    cMs && aMs && aMs > cMs ? Math.ceil((aMs - cMs) / 86400000) : 0;

  const rows = useMemo(() => {
    const list = [];
    const pctOrAmt = (type, v) => {
      if (!v.mode || v.value === "") return;
      const amount =
        v.mode === "percent" ? (base * num(v.value)) / 100 : num(v.value);
      list.push({
        deduction_type: type,
        base_amount: v.mode === "percent" ? base : null,
        rate: v.mode === "percent" ? num(v.value) : null,
        amount: r2(amount),
      });
    };
    if (bgInterest.on && bgDelayDays > 0) {
      const amount =
        (num(bgInterest.bgAmount) * rates.BG_INTEREST * bgDelayDays) / 36500;
      list.push({
        deduction_type: "BG_INTEREST",
        base_amount: num(bgInterest.bgAmount),
        rate: rates.BG_INTEREST,
        amount: r2(amount),
        remarks: `${bgDelayDays} days BG submission delay`,
      });
    }
    if (gstTdsOn)
      list.push({
        deduction_type: "GST_TDS",
        base_amount: base,
        rate: rates.GST_TDS,
        amount: r2((base * rates.GST_TDS) / 100),
      });

    // console.log(base, rates.SECURITY_DEPOSIT_CONTRACTORS);
    if (sdContractorsOn)
      list.push({
        deduction_type: "SECURITY_DEPOSIT_CONTRACTORS",
        base_amount: base,
        rate: rates.SECURITY_DEPOSIT_CONTRACTORS,
        amount: r2((base * rates.SECURITY_DEPOSIT_CONTRACTORS) / 100),
      });

    pctOrAmt("IT_TDS", itTds);
    if (cessOn)
      list.push({
        deduction_type: "BUILDER_CESS",
        base_amount: base,
        rate: rates.BUILDER_CESS,
        amount: r2((base * rates.BUILDER_CESS) / 100),
      });
    if (pfEsiOn)
      list.push({
        deduction_type: "PF_ESI",
        base_amount: base,
        rate: rates.PF_ESI,
        amount: r2((base * rates.PF_ESI) / 100),
      });
    if (gstNotPaidOn)
      list.push({
        deduction_type: "GST_NOT_PAID",
        base_amount: base,
        amount: r2(gstAmount),
      });
    pctOrAmt("TCS", tcs);
    if (num(advance.amount) > 0)
      list.push({
        deduction_type: "ADVANCE_ADJUSTMENT",
        amount: r2(advance.amount),
        remarks: advance.remarks,
      });
    recoveries.forEach(
      (rc) =>
        num(rc.amount) > 0 &&
        list.push({
          deduction_type: "OTHER_RECOVERY",
          amount: r2(rc.amount),
          remarks: [rc.type, rc.remarks].filter(Boolean).join(" - "),
        }),
    );
    return list.filter((d) => d.amount > 0);
  }, [
    bgInterest,
    bgDelayDays,
    gstTdsOn,
    sdContractorsOn,
    itTds,
    cessOn,
    pfEsiOn,
    gstNotPaidOn,
    tcs,
    advance,
    recoveries,
    base,
    gstAmount,
    rates,
  ]);

  // GST compliance (gst_records: GSTR-1 and GSTR-3B = Y) applies the GST retention automatically
  useEffect(() => {
    if (gstNotFiled !== null && defaults) setGstNotPaidOn(gstNotFiled);
  }, [gstNotFiled, defaults, initialRows]);

  const total = r2(rows.reduce((s, d) => s + d.amount, 0));
  useEffect(() => {
    onChange({ rows, total });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(rows)]);

  const amountOf = (type) =>
    rows
      .filter((d) => d.deduction_type === type)
      .reduce((s, d) => s + d.amount, 0);
  const Amt = ({ type }) => <b className="ms-3">{r2(amountOf(type))}</b>;
  const check = (checked, set, label, disabled = false) => (
    <div className="form-check form-check-inline mb-0">
      <input
        className="form-check-input"
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => set(e.target.checked)}
      />
      <label className="form-check-label">{label}</label>
    </div>
  );

  return (
    <>
      {/* <tr>
        <td>BG Interest ({rates.BG_INTEREST}% p.a.)</td>
        <td className="btn_value">
          <div className="d-flex align-items-center gap-3 flex-wrap">
            {check(bgInterest.on, (v) => setBgInterest((p) => ({ ...p, on: v })), "Applicable")}
            <span>BG Amount</span>
            <input
              type="number"
              min="0"
              className="form-control"
              style={{ maxWidth: "150px" }}
              value={bgInterest.bgAmount ?? ""}
              onWheel={inputOnWheelPrevent}
              onChange={(e) => setBgInterest((p) => ({ ...p, bgAmount: e.target.value }))}
            />
            <span>
              Delay: <b>{bgDelayDays}</b> days ({cSdbgDate ? formatDate(cMs) : "--"} to {aSdbgDate ? formatDate(aMs) : "--"})
            </span>
            <Amt type="BG_INTEREST" />
          </div>
          {bgDelayDays > 0 && !bgInterest.on && <small className="text-warning d-block">BG was submitted late - BG interest may be recovered from future bills or at BG retention release.</small>}
        </td>
      </tr> */}
      <tr>
        <td>
          GST TDS ({rates.GST_TDS}% if PO value &gt;{" "}
          {defaults?.gst_tds_threshold ?? 250000})
        </td>
        <td className="btn_value">
          {check(
            gstTdsOn,
            setGstTdsOn,
            `Applicable `,
            // `Applicable (PO value ${defaults?.po_value ?? "--"})`,
          )}
          <Amt type="GST_TDS" />
        </td>
      </tr>
      <tr>
        <td>
          Security Deposit From Contactors ({rates.SECURITY_DEPOSIT_CONTRACTORS}
          %)
        </td>
        <td className="btn_value">
          {check(
            sdContractorsOn,
            setSdContractorsOn,
            `Applicable `,
            // `Applicable (PO value ${defaults?.po_value ?? "--"})`,
            retentionDisabled,
          )}
          <Amt type="SECURITY_DEPOSIT_CONTRACTORS" />
        </td>
      </tr>
      <tr>
        <td>IT TDS</td>
        <td className="btn_value">
          <div className="d-flex align-items-center gap-2">
            <PercentOrAmount value={itTds} onChange={setItTds} base={base} />
            <Amt type="IT_TDS" />
          </div>
        </td>
      </tr>
      <tr>
        <td>Builder CESS ({rates.BUILDER_CESS}%)</td>
        <td className="btn_value">
          {check(cessOn, setCessOn, "Applicable")}
          <Amt type="BUILDER_CESS" />
        </td>
      </tr>
      <tr>
        <td>PF / ESI ({rates.PF_ESI}%)</td>
        <td className="btn_value">
          {check(pfEsiOn, setPfEsiOn, "Applicable")}
          <Amt type="PF_ESI" />
        </td>
      </tr>
      <tr>
        <td>GST Retension</td>
        <td className="btn_value">
          {check(
            gstNotPaidOn,
            setGstNotPaidOn,
            `Deduct GST amount ${r2(gstAmount)}`,
            retentionDisabled || gstNotFiled !== null,
          )}
          {retentionDisabled && (
            <small className="d-block text-warning">
              Retention is disabled until the F-41 retention reversal is completed.
            </small>
          )}
          {gstNotFiled !== null && (
            <small
              className={`d-block ${gstNotFiled ? "text-danger" : "text-success"}`}
            >
              {gstNotFiled
                ? "GST not filed yet (GSTR-1 / GSTR-3B) - GST amount retained automatically"
                : "GST filed (GSTR-1 and GSTR-3B) - no retention"}
            </small>
          )}
          <Amt type="GST_NOT_PAID" />
        </td>
      </tr>
      <tr>
        <td>TCS</td>
        <td className="btn_value">
          <div className="d-flex align-items-center gap-2">
            <PercentOrAmount value={tcs} onChange={setTcs} base={base} />
            <Amt type="TCS" />
          </div>
        </td>
      </tr>
      <tr>
        <td>Advance Adjustment (as per PO payment terms)</td>
        <td className="btn_value">
          <div className="d-flex align-items-center gap-2 flex-wrap">
            <input
              type="number"
              min="0"
              className="form-control"
              style={{ maxWidth: "150px" }}
              placeholder="Amount"
              value={advance.amount}
              onWheel={inputOnWheelPrevent}
              onChange={(e) =>
                setAdvance((p) => ({ ...p, amount: e.target.value }))
              }
            />
            <input
              type="text"
              className="form-control"
              style={{ maxWidth: "280px" }}
              placeholder="Remarks"
              value={advance.remarks}
              onChange={(e) =>
                setAdvance((p) => ({ ...p, remarks: e.target.value }))
              }
            />
          </div>
        </td>
      </tr>
      <tr>
        <td>Other Recoveries (water, electricity ...)</td>
        <td className="btn_value">
          {recoveries.map((rc, i) => (
            <div
              className="d-flex align-items-center gap-2 mb-2 flex-wrap"
              key={i}
            >
              <select
                className="form-select"
                style={{ maxWidth: "170px" }}
                value={rc.type}
                onChange={(e) =>
                  setRecoveries((l) =>
                    l.map((x, j) =>
                      j === i ? { ...x, type: e.target.value } : x,
                    ),
                  )
                }
              >
                {RECOVERY_TYPES.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
              <input
                type="number"
                min="0"
                className="form-control"
                style={{ maxWidth: "140px" }}
                placeholder="Amount"
                value={rc.amount}
                onWheel={inputOnWheelPrevent}
                onChange={(e) =>
                  setRecoveries((l) =>
                    l.map((x, j) =>
                      j === i ? { ...x, amount: e.target.value } : x,
                    ),
                  )
                }
              />
              <input
                type="text"
                className="form-control"
                style={{ maxWidth: "240px" }}
                placeholder="Remarks"
                value={rc.remarks}
                onChange={(e) =>
                  setRecoveries((l) =>
                    l.map((x, j) =>
                      j === i ? { ...x, remarks: e.target.value } : x,
                    ),
                  )
                }
              />
              <button
                type="button"
                className="btn btn-sm btn-light-danger"
                onClick={() =>
                  setRecoveries((l) => l.filter((_, j) => j !== i))
                }
              >
                Remove
              </button>
            </div>
          ))}
          <button
            type="button"
            className="btn btn-sm btn-light-primary"
            onClick={() =>
              setRecoveries((l) => [
                ...l,
                { type: RECOVERY_TYPES[0], amount: "", remarks: "" },
              ])
            }
          >
            + Add Recovery
          </button>
        </td>
      </tr>
      <tr>
        <td>Total Statutory Deductions</td>
        <td className="btn_value">
          <b>{total}</b>
        </td>
      </tr>
    </>
  );
};

/** Read-only rows of the statutory deductions saved by Finance (View screens). */
export const SavedDeductionRows = ({ poNo, btnNum, token }) => {
  const [list, setList] = useState([]);
  useEffect(() => {
    if (!poNo || !btnNum || !token) return;
    apiCallBack("GET", `po/btn/deductions?poNo=${poNo}&btn_num=${btnNum}`, null, token)
      .then((res) => setList(res?.status && Array.isArray(res.data) ? res.data : []))
      .catch((error) => console.error("Error fetching deductions:", error));
  }, [poNo, btnNum, token]);
  if (!list.length) return null;
  return (
    <>
      <tr>
        <td colSpan={2} className="fw-bold bg-light">
          Statutory Deductions
        </td>
      </tr>
      {list.map((d, i) => (
        <tr key={i}>
          <td>
            {DEDUCTION_LABELS[d.deduction_type] || d.deduction_type}
            {d.rate ? ` (${num(d.rate)}%)` : ""}
          </td>
          <td className="btn_value">
            <b>{num(d.amount)}</b>
            {d.remarks && <span className="ms-3 text-muted">{d.remarks}</span>}
          </td>
        </tr>
      ))}
    </>
  );
};

export default StatutoryDeductions;
