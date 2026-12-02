const { randomUUID } = require("crypto");
const { Readable } = require("stream");
const csv = require("csv-parser");
const ExcelJS = require("exceljs");
const { poolClient, query } = require("../config/pgDbConfig");
const { responseSend } = require("../lib/resSend");
const { getEpochTime } = require("../lib/utils");
const Message = require("../utils/messages");

const FINANCE_DEPARTMENT_ID = 15;

const normalizeHeader = (value) =>
  String(value ?? "")
    .replace(/^\uFEFF/, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

const dateToIso = (value) => {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }

  const text = String(value ?? "").trim();
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;

  const [, year, month, day] = match;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  return date.getUTCFullYear() === Number(year) &&
    date.getUTCMonth() === Number(month) - 1 &&
    date.getUTCDate() === Number(day)
    ? text
    : null;
};

const readCsvRows = (buffer) => new Promise((resolve, reject) => {
  const rows = [];
  Readable.from([buffer])
    .pipe(csv())
    .on("data", (row) => rows.push(row))
    .on("end", () => resolve(rows))
    .on("error", reject);
});

const readExcelRows = async (buffer) => {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  const sheet = workbook.worksheets[0];
  if (!sheet) return [];

  const headers = sheet.getRow(1).values.slice(1).map((value) => String(value ?? "").trim());
  const rows = [];
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    rows.push(Object.fromEntries(headers.map((header, index) => [header, row.getCell(index + 1).value])));
  });
  return rows;
};

const uploadGstRecords = async (req, res) => {
  if (Number(req.tokenData?.department_id) !== FINANCE_DEPARTMENT_ID) {
    return responseSend(res, "F", 403, "Only Finance department users can upload GST records.", null, null);
  }

  if (!req.file) {
    return responseSend(res, "F", 400, "Please upload a CSV or XLSX file in the 'file' field.", null, null);
  }

  let client;
  try {
    const extension = req.file.originalname.toLowerCase().split(".").pop();
    let sourceRows;
    if (extension === "csv") {
      sourceRows = await readCsvRows(req.file.buffer);
    } else if (extension === "xlsx") {
      sourceRows = await readExcelRows(req.file.buffer);
    } else {
      return responseSend(res, "F", 400, "Only CSV and XLSX files are supported.", null, null);
    }

    const records = [];
    const invalidRows = [];
    sourceRows.forEach((source, index) => {
      const values = Object.fromEntries(
        Object.entries(source).map(([key, value]) => [normalizeHeader(key), value]),
      );
      const gstNo = String(values.gstin ?? values.gstno ?? "").trim();
      const vendorCode = String(values.vendorcode ?? "").trim();
      const startDate = dateToIso(values.startdate ?? values.gstrstartdate);
      const endDate = dateToIso(values.enddate ?? values.gstrenddate);

      if (!gstNo || !vendorCode || !startDate || !endDate || startDate > endDate) {
        invalidRows.push(index + 2);
        return;
      }

      records.push({ gstNo, vendorCode, startDate, endDate });
    });

    if (invalidRows.length) {
      return responseSend(
        res,
        "F",
        400,
        `Invalid or missing GSTIN, Vendor Code, Start Date, or End Date in row(s): ${invalidRows.join(", ")}`,
        null,
        null,
      );
    }
    if (!records.length) {
      return responseSend(res, "F", 400, "The uploaded file contains no GST records.", null, null);
    }

    const vendorCodes = [...new Set(records.map((record) => record.vendorCode))];
    const vendorResult = await query({
      query: "SELECT lifnr::text AS vendor_code, name AS vendor_name FROM lfa1 WHERE lifnr::text = ANY($1::text[])",
      values: [vendorCodes],
    });
    const vendorNames = new Map(vendorResult.rows.map((row) => [row.vendor_code.trim(), row.vendor_name]));

    const now = getEpochTime();
    const values = [];
    const placeholders = records.map((record, index) => {
      const row = [
        record.gstNo,
        record.vendorCode,
        vendorNames.get(record.vendorCode) ?? null,
        record.startDate,
        record.endDate,
        now,
        now,
        randomUUID(),
        false,
        new Date().toISOString(),
      ];
      values.push(...row);
      const start = index * row.length;
      return `(${row.map((_, columnIndex) => `$${start + columnIndex + 1}`).join(", ")})`;
    });

    client = await poolClient();
    await client.query("BEGIN");
    const result = await client.query(
      `INSERT INTO gst_records
        (gst_no, vendor_code, vendor_name, gstr_start_date, gstr_end_date,
         created_at, last_changed_at, sync_id, sync, sync_updated_at)
       VALUES ${placeholders.join(", ")}
       RETURNING gstrec_id, gst_no, vendor_code, vendor_name, gstr_start_date, gstr_end_date`,
      values,
    );
    await client.query("COMMIT");

    return responseSend(
      res,
      "S",
      200,
      `${result.rowCount} GST record(s) uploaded successfully.`,
      result.rows,
      null,
    );
  } catch (error) {
    if (client) await client.query("ROLLBACK");
    console.error("uploadGstRecords error:", error);
    return responseSend(res, "F", 400, Message.DATA_INSERT_FAILED, error.message, null);
  } finally {
    if (client) client.release();
  }
};

module.exports = { uploadGstRecords };
