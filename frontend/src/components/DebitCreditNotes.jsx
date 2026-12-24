import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiCallBack } from "../utils/fetchAPIs";
import { inputOnWheelPrevent } from "../utils/inputOnWheelPrevent";

/* Debit / Credit notes of a vendor bill (material and service), one table row per note.
   Every note has its own number and date; its GST return is checked with them. The GST of a Debit Note that is
   not filed is retained; a Credit Note is always deducted in full. The server repeats all of these calculations. */

export const DEBIT_NOTE = "DEBIT_NOTE";
export const CREDIT_NOTE = "CREDIT_NOTE";
const AMOUNT_FIELDS = ["basic_amount", "cgst_amount", "sgst_amount", "igst_amount"];

const num = (v) => (Number.isFinite(parseFloat(v)) ? parseFloat(v) : 0);
const r2 = (v) => Math.round(num(v) * 100) / 100;
const money = (v) => num(v).toFixed(2);
const noteGst = (n) => r2(num(n.cgst_amount) + num(n.sgst_amount) + num(n.igst_amount));
const noteTotal = (n) => r2(num(n.basic_amount) + noteGst(n));
const noteKey = (n) => `${n.note_type}|${String(n.note_no || "").trim().toUpperCase()}|${n.note_date || ""}`;
const toDmy = (ymd) => String(ymd || "").slice(0, 10).split("-").reverse().join("/");

let rowSeq = 0;
const newNote = (original_invoice_no = "") => ({
  row_id: ++rowSeq,
  note_type: "",
  original_invoice_no,
  note_no: "",
  note_date: "",
  basic_amount: "",
  cgst_amount: "",
  sgst_amount: "",
  igst_amount: "",
});

/** What is sent to the server */
export const toNotePayload = (notes) =>
  (notes || []).map((n) => ({
    note_type: n.note_type,
    original_invoice_no: String(n.original_invoice_no || "").trim(),
    note_no: String(n.note_no || "").trim(),
    note_date: n.note_date,
    ...Object.fromEntries(AMOUNT_FIELDS.map((f) => [f, r2(n[f])])),
  }));

/** Bill amounts: the invoice with its GST %, plus the debit notes, less the credit notes */
export const billAmounts = (invoiceValue, gstPct, notes) => {
  const total = (type, fn) => r2((notes || []).filter((n) => n.note_type === type).reduce((s, n) => s + fn(n), 0));
  const basic = num(invoiceValue);
  const invoiceGst = r2((basic * num(gstPct)) / 100);
  const debitBasic = total(DEBIT_NOTE, (n) => num(n.basic_amount));
  const creditBasic = total(CREDIT_NOTE, (n) => num(n.basic_amount));
  return {
    debitBasic,
    creditBasic,
    invoiceGst,
    netBasic: r2(basic + debitBasic - creditBasic),
    netWithGst: r2(basic + invoiceGst + total(DEBIT_NOTE, noteTotal) - total(CREDIT_NOTE, noteTotal)),
  };
};

/** First problem in the note rows, or null */
export const notesError = (notes) => {
  const seen = new Set();
  for (const [i, n] of (notes || []).entries()) {
    const at = `Debit/Credit note row ${i + 1}: `;
    if (!n.note_type) return `${at}please choose Debit Note or Credit Note.`;
    if (!String(n.original_invoice_no || "").trim()) return `${at}please enter the Original Invoice Number.`;
    if (!String(n.note_no || "").trim()) return `${at}please enter the Credit/Debit Note number.`;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(n.note_date || "")) return `${at}please enter the DN/CN Date.`;
    if (AMOUNT_FIELDS.some((f) => num(n[f]) < 0)) return `${at}amounts must be 0 or more.`;
    if (!(r2(n.basic_amount) > 0)) return `${at}Basic must be more than 0.`;
    if (num(n.igst_amount) > 0 && (num(n.cgst_amount) > 0 || num(n.sgst_amount) > 0)) return `${at}use either IGST or CGST + SGST, not both.`;
    if (r2(n.cgst_amount) !== r2(n.sgst_amount)) return `${at}CGST and SGST must be equal.`;
    const key = `${n.note_type}|${String(n.note_no).trim().toUpperCase()}`;
    if (seen.has(key)) return `${at}this note number is entered twice.`;
    seen.add(key);
  }
  return null;
};

/**
 * GST return check of the notes being entered.
 * checkNow() is for submission: it returns the GST to be retained, or null when the check failed.
 */
export const useNotesGst = ({ poNo, gstNo, token, notes }) => {
  const [filing, setFiling] = useState({}); // noteKey -> { filed, reason }
  const latest = useRef(notes);
  latest.current = notes;

  const run = useCallback(
    async (rows) => {
      const res = await apiCallBack("POST", "po/btn/debitCreditNotesGst", { poNo, gst_no: gstNo || "", notes: toNotePayload(rows) }, token);
      if (!res?.status) return null;
      setFiling(Object.fromEntries((res.data?.notes || []).map((n) => [noteKey(n), { filed: n.gst_filed, reason: n.gst_reason }])));
      return num(res.data?.note_gst_retention);
    },
    [poNo, gstNo, token],
  );

  // Checked again only when a number, date or type changes, once every row is complete
  const complete = notes?.length > 0 && !notesError(notes);
  const key = complete ? notes.map(noteKey).join(";") : "";
  useEffect(() => {
    if (!key) return undefined;
    const timer = setTimeout(() => run(latest.current).catch((error) => console.error("Error checking the GST return of the notes:", error)), 700);
    return () => clearTimeout(timer);
  }, [key, run]);

  const retention = useMemo(
    () => r2((notes || []).reduce((s, n) => s + (n.note_type === DEBIT_NOTE && filing[noteKey(n)]?.filed === false ? noteGst(n) : 0), 0)),
    [notes, filing],
  );
  const checkNow = async () => {
    if (!notes?.length) return 0;
    try {
      return await run(notes);
    } catch (error) {
      console.error("Error checking the GST return of the notes:", error);
      return null;
    }
  };
  return { filing, retention, checkNow };
};

const FilingBadge = ({ filing }) =>
  !filing ? (
    <span className="text-muted">--</span>
  ) : (
    <>
      <span className={`badge ${filing.filed ? "bg-success" : "bg-danger"}`}>{filing.filed ? "Filed" : "Not filed"}</span>
      {!filing.filed && filing.reason && <small className="d-block text-muted">{filing.reason}</small>}
    </>
  );

const HeadRow = ({ editable }) => (
  <thead>
    <tr>
      <th>SL No</th>
      <th>Type</th>
      <th>Original Invoice Number</th>
      <th>Credit/Debit Note number</th>
      <th>DN/CN Date</th>
      <th>Basic</th>
      <th>CGST</th>
      <th>SGST</th>
      <th>IGST</th>
      <th>Total</th>
      <th>GST Return Status</th>
      <th>GST Retained</th>
      {editable && <th></th>}
    </tr>
  </thead>
);

/** Editable table for the vendor's bill screens */
const DebitCreditNotes = ({ notes, onChange, invoiceNo, filing }) => {
  const list = notes || [];
  const setNote = (id, patch) => onChange(list.map((n) => (n.row_id === id ? { ...n, ...patch } : n)));
  const input = (n, i, field, label, props = {}) => (
    <input
      type="text"
      className="form-control form-control-sm"
      style={{ minWidth: "110px" }}
      aria-label={`${label}, row ${i + 1}`}
      value={n[field] ?? ""}
      onChange={(e) => setNote(n.row_id, { [field]: e.target.value })}
      {...props}
    />
  );
  const amount = (n, i, field, label) => input(n, i, field, label, { type: "number", min: "0", step: "0.01", onWheel: inputOnWheelPrevent, style: { minWidth: "95px" } });

  return (
    <div style={{ overflowX: "auto" }}>
      {list.length > 0 && (
        <table className="table table-bordered table-sm align-middle mb-2">
          <HeadRow editable />
          <tbody style={{ maxHeight: "100%" }}>
            {list.map((n, i) => {
              const f = filing?.[noteKey(n)];
              return (
                <tr key={n.row_id}>
                  <td>{i + 1}</td>
                  <td>
                    <select
                      className="form-select form-select-sm"
                      style={{ minWidth: "125px" }}
                      aria-label={`Type, row ${i + 1}`}
                      value={n.note_type}
                      onChange={(e) => setNote(n.row_id, { note_type: e.target.value })}
                    >
                      <option value="">Select</option>
                      <option value={DEBIT_NOTE}>Debit Note</option>
                      <option value={CREDIT_NOTE}>Credit Note</option>
                    </select>
                  </td>
                  <td>{input(n, i, "original_invoice_no", "Original Invoice Number", { maxLength: 50 })}</td>
                  <td>{input(n, i, "note_no", "Credit/Debit Note number", { maxLength: 50 })}</td>
                  <td>{input(n, i, "note_date", "DN/CN Date", { type: "date" })}</td>
                  <td>{amount(n, i, "basic_amount", "Basic")}</td>
                  <td>{amount(n, i, "cgst_amount", "CGST")}</td>
                  <td>{amount(n, i, "sgst_amount", "SGST")}</td>
                  <td>{amount(n, i, "igst_amount", "IGST")}</td>
                  <td>
                    <b>{money(noteTotal(n))}</b>
                  </td>
                  <td>
                    <FilingBadge filing={f} />
                  </td>
                  <td>
                    <b>{money(n.note_type === DEBIT_NOTE && f?.filed === false ? noteGst(n) : 0)}</b>
                  </td>
                  <td>
                    <button type="button" className="btn btn-sm btn-light-danger" aria-label={`Remove row ${i + 1}`} onClick={() => onChange(list.filter((x) => x.row_id !== n.row_id))}>
                      Remove
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <button type="button" className="btn btn-sm btn-light-primary" onClick={() => onChange([...list, newNote(String(invoiceNo || "").trim())])}>
        + Add Debit/Credit Note
      </button>
      {list.length > 0 && <small className="d-block text-muted mt-1">Enter GST as amounts. GST of a Debit Note is retained until its GST return is filed. A Credit Note is deducted in full.</small>}
    </div>
  );
};

/** Notes of a saved bill */
export const useSavedNotes = ({ poNo, btnNum, token }) => {
  const [saved, setSaved] = useState(null);
  useEffect(() => {
    if (!poNo || !btnNum || !token) return;
    apiCallBack("GET", `po/btn/debitCreditNotes?poNo=${encodeURIComponent(poNo)}&btn_num=${encodeURIComponent(btnNum)}`, null, token)
      .then((res) => setSaved(res?.status ? res.data : null))
      .catch((error) => console.error("Error fetching Debit/Credit notes:", error));
  }, [poNo, btnNum, token]);
  return saved;
};

/** Read-only table row for the review screens; nothing when the bill has no note rows */
export const SavedDebitCreditNotes = ({ poNo, btnNum, token }) => {
  const saved = useSavedNotes({ poNo, btnNum, token });
  if (!saved?.notes?.length) return null;
  return (
    <tr>
      <td colSpan={2}>
        <div style={{ overflowX: "auto" }}>
          <table className="table table-bordered table-sm align-middle mb-0">
            <HeadRow />
            <tbody style={{ maxHeight: "100%" }}>
              {saved.notes.map((n, i) => (
                <tr key={n.id}>
                  <td>{i + 1}</td>
                  <td>{n.note_type === DEBIT_NOTE ? "Debit Note" : "Credit Note"}</td>
                  <td>{n.original_invoice_no}</td>
                  <td>{n.note_no}</td>
                  <td>{toDmy(n.note_date)}</td>
                  <td>{money(n.basic_amount)}</td>
                  <td>{money(n.cgst_amount)}</td>
                  <td>{money(n.sgst_amount)}</td>
                  <td>{money(n.igst_amount)}</td>
                  <td>
                    <b>{money(n.total_amount)}</b>
                  </td>
                  <td>
                    <FilingBadge filing={{ filed: n.gst_filed, reason: n.gst_reason }} />
                  </td>
                  <td>
                    <b>{money(n.gst_retention_amt)}</b>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </td>
    </tr>
  );
};

export default DebitCreditNotes;
