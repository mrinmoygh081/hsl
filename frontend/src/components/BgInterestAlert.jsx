import React from "react";

const money = (v) => (Number(v) || 0).toFixed(2);
const toDmy = (ymd) => String(ymd || "").slice(0, 10).split("-").reverse().join("/");

/** How the BG interest was worked out, e.g. "20 days (21/11/2026 to 11/12/2026) on BG amount 50000.00" */
export const bgInterestBasis = (i) => `${i.delay_days} days (${toDmy(i.due_date)} to ${toDmy(i.bg_date)}) on BG amount ${money(i.bg_amount)}`;

/** Alert while BG interest of a PO (deductionDefaults.bg_interest) is still to be recovered */
const BgInterestAlert = ({ interest, children }) => {
  if (!(Number(interest?.pending) > 0)) return null;
  return (
    <div className="alert alert-warning py-2 mb-2" role="alert">
      <b>{`BG interest of ${money(interest.pending)} is to be recovered for PO ${interest.purchasing_doc_no}.`}</b>
      <span className="d-block">
        {`${interest.rate}% p.a. for ${bgInterestBasis(interest)}`}
        {Number(interest.recovered) > 0 ? `. Recovered so far: ${money(interest.recovered)}` : ""}
      </span>
      {children}
    </div>
  );
};

export default BgInterestAlert;
