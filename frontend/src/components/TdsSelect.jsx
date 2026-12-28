import React, { useMemo } from "react";
import Select from "react-select";
import { inputOnWheelPrevent } from "../utils/inputOnWheelPrevent";

const num = (v) => (Number.isFinite(parseFloat(v)) ? parseFloat(v) : 0);

/** The tax list has no fixed rate ("Case to Case Basis"): Finance enters it */
export const isCaseToCase = (tax) => tax.rate === null || tax.rate === undefined;
export const tdsAmount = ({ tax, rate }, base) => Math.round(num(base) * (isCaseToCase(tax) ? num(rate) : tax.rate)) / 100;

/**
 * Multi-select of the TDS taxes (tds_tax_code, sent as `tds_codes` with po/btn/deductionDefaults).
 * value / onChange: [{ tax, rate }], rate being used only for case to case taxes.
 * SAP takes one tax code per tax type, so the other codes of a chosen type are disabled.
 */
const TdsSelect = ({ codes, value, onChange, base, isLoading }) => {
  const options = useMemo(() => (codes || []).map((tax) => ({ value: tax.id, tax })), [codes]);
  const selected = value.map(({ tax }) => ({ value: tax.id, tax }));
  const rateText = (tax) => (isCaseToCase(tax) ? "Case to case" : `${tax.rate}%`);

  const formatOptionLabel = ({ tax }, { context }) =>
    context === "value" ? (
      <span>
        {tax.tax_type} / {tax.tax_code} ({rateText(tax)})
      </span>
    ) : (
      <div style={{ fontSize: "12px" }}>
        <div>
          <b>
            {tax.tax_type} / {tax.tax_code}
          </b>{" "}
          | {tax.description} | <b>{rateText(tax)}</b>
          {tax.remarks && <span className="badge bg-secondary ms-2">{tax.remarks}</span>}
        </div>
        {(tax.payee_status || tax.threshold_limit) && (
          <div>
            {tax.payee_status}
            {tax.payee_status && tax.threshold_limit && " | "}
            {tax.threshold_limit && (
              <>
                <span>Threshold Limit</span>: {tax.threshold_limit}
              </>
            )}
          </div>
        )}
      </div>
    );

  return (
    <div className="w-100">
      <Select
        isMulti
        aria-label="TDS"
        isLoading={isLoading}
        options={options}
        value={selected}
        formatOptionLabel={formatOptionLabel}
        getOptionLabel={({ tax }) => [tax.tax_type, tax.tax_code, tax.description, rateText(tax), tax.payee_status, tax.remarks].filter(Boolean).join(" ")}
        isOptionDisabled={({ value: id, tax }) => value.some((v) => v.tax.id !== id && v.tax.tax_type === tax.tax_type)}
        onChange={(opts) => onChange((opts || []).map((o) => value.find((v) => v.tax.id === o.value) || { tax: o.tax, rate: "" }))}
        placeholder="Select TDS"
        noOptionsMessage={() => "No TDS found"}
        closeMenuOnSelect={false}
        menuPortalTarget={typeof document !== "undefined" ? document.body : null}
        styles={{ menuPortal: (css) => ({ ...css, zIndex: 9999 }) }}
      />
      {value.length > 0 && (
        <table className="table table-sm table-bordered mt-2 mb-0">
          <thead>
            <tr>
              <th>Tax Type</th>
              <th>Tax Code</th>
              <th>Description</th>
              <th>Rate (%)</th>
              <th>Amount</th>
            </tr>
          </thead>
          <tbody>
            {value.map((v) => (
              <tr key={v.tax.id}>
                <td>{v.tax.tax_type}</td>
                <td>{v.tax.tax_code}</td>
                <td>
                  {v.tax.description}
                  {v.tax.payee_status && ` (${v.tax.payee_status})`}
                </td>
                <td>
                  {isCaseToCase(v.tax) ? (
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      className="form-control"
                      style={{ maxWidth: "110px" }}
                      aria-label={`Rate (%) ${v.tax.tax_type} / ${v.tax.tax_code}`}
                      value={v.rate}
                      onWheel={inputOnWheelPrevent}
                      onChange={(e) => onChange(value.map((x) => (x.tax.id === v.tax.id ? { ...x, rate: e.target.value } : x)))}
                    />
                  ) : (
                    v.tax.rate
                  )}
                </td>
                <td>
                  <b>{tdsAmount(v, base).toFixed(2)}</b>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
};

export default TdsSelect;
