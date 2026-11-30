import React, { useEffect, useMemo, useRef, useState } from "react";
import Select from "react-select";
import { apiCallBack } from "../utils/fetchAPIs";
import { formatDate } from "../utils/getDateTimeNow";

const num = (v) => (Number.isFinite(parseFloat(v)) ? parseFloat(v) : 0);
const round2 = (v) => Math.round(num(v) * 100) / 100;
export const GRN_MATCH_TOLERANCE = 1;
export const grnTotalOf = (grns) => round2((grns || []).reduce((s, g) => s + num(g.value ?? g.price), 0));
export const isGrnValueMatched = (invoiceValue, grnTotal) => num(invoiceValue) > 0 && Math.abs(num(invoiceValue) - num(grnTotal)) <= GRN_MATCH_TOLERANCE;

/**
 * Multi-select of the PO's unused GRNs (GET po/btn/grns?unused=1). Each option shows the GRN's SAP invoice no.
 * (bktxt), value and its items (item code, material description, quantity). GRNs whose invoice no. matches
 * `invoiceNo` come first and are pre-selected once. `btnNum` = bill being edited (its own GRNs stay selectable).
 * onChange receives the selected GRN objects ({ grn_no, value, quantity, gate_entry_no, items, ... }).
 */
const GrnSelect = ({ poNo, token, invoiceNo, btnNum, value = [], onChange, isDisabled }) => {
  const [grns, setGrns] = useState([]);
  const [loading, setLoading] = useState(false);
  const preselectedFor = useRef(null);

  useEffect(() => {
    if (!poNo || !token) return;
    let active = true;
    (async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ poNo, unused: "1" });
        if (invoiceNo) params.append("invoice_no", invoiceNo);
        if (btnNum) params.append("btn_num", btnNum);
        const res = await apiCallBack("GET", `po/btn/grns?${params.toString()}`, null, token);
        if (active) setGrns(res?.status && Array.isArray(res.data) ? res.data : []);
      } catch (error) {
        console.error("Error fetching GRNs:", error);
        if (active) setGrns([]);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [poNo, token, invoiceNo, btnNum]);

  // Pre-select GRNs carrying the same invoice no. (once per invoice no., only when nothing is chosen yet)
  useEffect(() => {
    console.log("inv", invoiceNo);
    console.log("grns", grns);
    console.log("preselectedFor", preselectedFor);
    if (!invoiceNo || !grns.length || preselectedFor.current === invoiceNo) return;
    preselectedFor.current = invoiceNo;
    const matches = grns.filter((g) => g.matches_invoice);
    console.log("matches", matches);
    if (matches.length && !(value || []).length) onChange(matches);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grns, invoiceNo]);

  const options = useMemo(() => grns.map((g) => ({ value: g.grn_no, grn: g })), [grns]);
  const selectedNos = (value || []).map((g) => g.grn_no);
  const selected = options.filter((o) => selectedNos.includes(o.value));

  const formatOptionLabel = ({ grn }, { context }) =>
    context === "value" ? (
      <span>
        {grn.grn_no} (&#8377; {grn.value})
      </span>
    ) : (
      <div style={{ fontSize: "12px" }}>
        <div>
          <b>GRN {grn.grn_no}</b> | {grn.grn_date ? formatDate(grn.grn_date) : "--"} | Invoice: <b>{grn.invoice_no || "--"}</b> | Value: <b>&#8377; {grn.value}</b>
          {grn.matches_invoice && <span className="badge bg-success ms-2">Invoice match</span>}
        </div>
        {(grn.items || []).map((i, idx) => (
          <div key={idx} className="text-muted">
            Item {i.po_lineitem} | {i.mat_no || "--"} | {i.mat_desc || "--"} | Qty {i.quantity} {i.mat_unit || ""}
          </div>
        ))}
      </div>
    );

  return (
    <div>
      <Select
        isMulti
        isLoading={loading}
        isDisabled={isDisabled}
        options={options}
        value={selected}
        formatOptionLabel={formatOptionLabel}
        getOptionLabel={(o) => `${o.grn.grn_no} ${o.grn.invoice_no || ""} ${(o.grn.items || []).map((i) => `${i.mat_no} ${i.mat_desc}`).join(" ")}`}
        onChange={(opts) => onChange((opts || []).map((o) => o.grn))}
        placeholder={loading ? "Loading GRNs..." : options.length ? "Select GRN(s)" : "No unused GRN for this PO"}
        noOptionsMessage={() => "No unused GRN"}
        closeMenuOnSelect={false}
        menuPortalTarget={typeof document !== "undefined" ? document.body : null}
        styles={{ menuPortal: (base) => ({ ...base, zIndex: 9999 }) }}
      />
      {selected.length > 0 && (
        <table className="table table-sm table-bordered mt-2 mb-0">
          <thead>
            <tr>
              <th>GRN</th>
              <th>Item</th>
              <th>Item Code</th>
              <th>Material Description</th>
              <th>Quantity</th>
            </tr>
          </thead>
          <tbody>
            {selected.flatMap(({ grn }) =>
              (grn.items || []).map((i, idx) => (
                <tr key={`${grn.grn_no}-${idx}`}>
                  <td>{idx === 0 ? grn.grn_no : ""}</td>
                  <td>{i.po_lineitem}</td>
                  <td>{i.mat_no || "--"}</td>
                  <td>{i.mat_desc || "--"}</td>
                  <td>
                    {i.quantity} {i.mat_unit || ""}
                  </td>
                </tr>
              )),
            )}
          </tbody>
        </table>
      )}
    </div>
  );
};

export default GrnSelect;
