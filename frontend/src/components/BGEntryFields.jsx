import React from "react";
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";
import { BANK_ADDRESS_FIELDS, BANK_EMAIL_FIELDS, todayEpochSec } from "../Helpers/BG";

const toEpochSec = (date) => (date ? Math.floor(new Date(date).getTime() / 1000) : "");
const fromEpochSec = (epoch) => (epoch ? new Date(Number(epoch) * 1000) : null);

const Field = ({ label, children }) => (
  <div className="col-md-6 col-12">
    <div className="mb-3">
      <label className="form-label">{label}</label>&nbsp;&nbsp;
      <span className="mandatorystart">*</span>
      {children}
    </div>
  </div>
);

/**
 * Bank email ids (issuing / confirming / invocation-claim) and the three bank addresses,
 * with "same as issuing bank address" copying address 1 into addresses 2 and 3.
 * onTextChange is the screen's text handler (upper-cases, 45-character limit).
 */
export const BGBankDetailsFields = ({ bg, setBg, onTextChange }) => {
  const [issuing, confirming, claim] = BANK_ADDRESS_FIELDS;
  const sameAddress = bg?.same_bank_addr ?? (!!bg?.bank_addr1 && bg.bank_addr1 === bg.bank_addr2 && bg.bank_addr1 === bg.bank_addr3);

  const copyIssuingAddress = (prev) => ({ ...prev, bank_addr2: prev.bank_addr1, bank_addr3: prev.bank_addr1 });

  const onIssuingAddressChange = (e) => {
    onTextChange(e);
    if (sameAddress) setBg(copyIssuingAddress);
  };

  const onSameAddressToggle = (e) => {
    const checked = e.target.checked;
    setBg((prev) => (checked ? { ...copyIssuingAddress(prev), same_bank_addr: true } : { ...prev, same_bank_addr: false }));
  };

  const addressInput = (f, onChange, disabled = false) => (
    <Field key={f.name} label={f.label}>
      <input type="text" className="form-control" name={f.name} value={bg?.[f.name] || ""} onChange={onChange} maxLength={45} disabled={disabled} />
      <small>{bg?.[f.name]?.length || 0}/45 characters</small>
    </Field>
  );

  return (
    <>
      {BANK_EMAIL_FIELDS.map((f) => (
        <Field key={f.name} label={f.label}>
          <input
            type="email"
            className="form-control"
            name={f.name}
            value={bg?.[f.name] || ""}
            onChange={(e) => setBg((prev) => ({ ...prev, [f.name]: e.target.value.trim() }))}
          />
        </Field>
      ))}
      {addressInput(issuing, onIssuingAddressChange)}
      <div className="col-md-6 col-12 d-flex align-items-center">
        <div className="form-check mb-3">
          <input type="checkbox" className="form-check-input" id="same_bank_addr" checked={sameAddress} onChange={onSameAddressToggle} />
          <label className="form-check-label" htmlFor="same_bank_addr">
            Confirming and invocation / claim branch address same as BG issuing bank address
          </label>
        </div>
      </div>
      {addressInput(confirming, onTextChange, sameAddress)}
      {addressInput(claim, onTextChange, sameAddress)}
    </>
  );
};

/** BG validity and claim dates: no past dates, and the claim date not before the validity date */
export const BGValidityClaimFields = ({ bg, setBg }) => {
  const today = fromEpochSec(todayEpochSec());
  const validity = fromEpochSec(bg?.validity_date);
  const claimMin = validity && validity > today ? validity : today;

  const setDate = (name) => (date) => setBg((prev) => ({ ...prev, [name]: toEpochSec(date) }));

  return (
    <>
      <Field label="BG Validity Date">
        <DatePicker selected={validity} onChange={setDate("validity_date")} minDate={today} dateFormat="dd/MM/yyyy" className="form-control" />
      </Field>
      <Field label="Claim Date">
        <DatePicker selected={fromEpochSec(bg?.claim_priod)} onChange={setDate("claim_priod")} minDate={claimMin} dateFormat="dd/MM/yyyy" className="form-control" />
      </Field>
    </>
  );
};
