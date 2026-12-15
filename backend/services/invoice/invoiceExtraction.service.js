/* eslint-disable no-undef */
const fs = require("fs/promises");

/**
 * Invoice extraction through the external extraction API (To-Be bill flow, step 1).
 * Endpoint: INVOICE_EXTRACTION_API_URL in the env file (dev.env / .env). Optional INVOICE_EXTRACTION_API_KEY
 * (sent as Bearer token) and INVOICE_EXTRACTION_TIMEOUT_MS (default 60000).
 *
 * Request : multipart/form-data, field "file" (the invoice PDF) and "po_no".
 * Response: JSON { success: true, data: { invoice_no, invoice_date, amount, ... } }. Common alternative
 *           key names (invoiceNo, invoice_number, invoiceDate, subtotal, sub_total, basic_value) are accepted.
 *           invoice_date may be YYYY-MM-DD or DD/MM/YYYY (or DD-MM-YYYY).
 */
class ExtractionNotConfiguredError extends Error {}

const pick = (obj, keys) => keys.map((k) => obj?.[k]).find((v) => v !== undefined && v !== null && v !== "");

/** -> YYYY-MM-DD or null */
const normaliseDate = (value) => {
  if (!value) return null;
  const s = String(value).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
};

const extractInvoiceData = async (file, poNo) => {
  if (!file?.path) throw new Error("Invoice file is required");

  const apiUrl = process.env.INVOICE_EXTRACTION_API_URL;
  if (!apiUrl) {
    throw new ExtractionNotConfiguredError("Invoice extraction service is not available yet. Please use Manual Entry.");
  }

  const fileBuffer = await fs.readFile(file.path);
  const formData = new FormData();
  formData.append(
    "File",
    new Blob([fileBuffer], { type: file.mimetype || "application/pdf" }),
    file.originalname || "invoice.pdf",
  );
  if (poNo) formData.append("po_no", poNo);

  const headers = process.env.INVOICE_EXTRACTION_API_KEY ? { Authorization: `Bearer ${process.env.INVOICE_EXTRACTION_API_KEY}` } : {};
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), Number(process.env.INVOICE_EXTRACTION_TIMEOUT_MS) || 60000);

  try {
    const response = await fetch(apiUrl, { method: "POST", body: formData, headers, signal: controller.signal });
    if (!response.ok) throw new Error(`Invoice extraction failed (HTTP ${response.status}).`);

    const result = await response.json();
    if (result?.success === false) throw new Error(result.error || result.message || "Invoice extraction failed.");

    const data = result?.data || result || {};
    const amount = Number(pick(data, ["amount", "invoice_amount", "basic_value", "subtotal", "sub_total"]));
    return {
      invoice_no: pick(data, ["invoice_no", "invoiceNo", "invoice_number"]) || null,
      invoice_date: normaliseDate(pick(data, ["invoice_date", "invoiceDate", "date"])),
      amount: Number.isFinite(amount) ? amount : null,
      po_no: pick(data, ["po_no", "poNo"]) || null,
      gst_no: pick(data, ["gst_no", "gstin"]) || null,
      company_name: pick(data, ["company_name", "vendor_name"]) || null,
    };
  } catch (error) {
    if (error.name === "AbortError") throw new Error("Invoice extraction timed out. Please try again or use Manual Entry.");
    throw error;
  } finally {
    clearTimeout(timeout);
  }
};

module.exports = { extractInvoiceData, ExtractionNotConfiguredError };
