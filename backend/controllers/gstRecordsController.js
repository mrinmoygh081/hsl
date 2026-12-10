const { randomUUID } = require("crypto");
const { Readable } = require("stream");
const csv = require("csv-parser");
const ExcelJS = require("exceljs");
const { poolClient, query, getQuery } = require("../config/pgDbConfig");
const { responseSend, resSend } = require("../lib/resSend");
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
  let match = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  let year;
  let month;
  let day;

  if (match) {
    [, year, month, day] = match;
  } else {
    // GST portal exports commonly use DD-MM-YYYY or DD/MM/YYYY.
    match = text.match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/);
    if (match) {
      [, day, month, year] = match;
    } else {
      match = text.match(/^(\d{1,2})[-\s]([A-Za-z]{3})[-\s](\d{2}|\d{4})$/);
      if (!match) return null;
      const [, dayText, monthText, yearText] = match;
      const monthNumber = {
        jan: 1,
        feb: 2,
        mar: 3,
        apr: 4,
        may: 5,
        jun: 6,
        jul: 7,
        aug: 8,
        sep: 9,
        oct: 10,
        nov: 11,
        dec: 12,
      }[monthText.toLowerCase()];
      if (!monthNumber) return null;
      day = dayText;
      month = monthNumber;
      year =
        yearText.length === 2
          ? String(
              Number(yearText) < 50
                ? 2000 + Number(yearText)
                : 1900 + Number(yearText),
            )
          : yearText;
    }
  }

  year = Number(year);
  month = Number(month);
  day = Number(day);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
    ? `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
    : null;
};

const readCsvRows = (buffer) =>
  new Promise((resolve, reject) => {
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

  // Some GST portal workbooks have a report title above the actual column headers.
  // Find the row containing the expected GST columns rather than assuming row 1.
  let headerRowNumber = 1;
  let bestHeaderScore = 0;
  sheet.eachRow((row, rowNumber) => {
    const normalizedHeaders = row.values
      .slice(1)
      .map(normalizeHeader)
      .filter(Boolean);
    const score = [
      "type",
      "gstinofsupplier",
      "invoicenumbernotenumber",
      "invoicenotenotedate",
    ].filter((header) => normalizedHeaders.includes(header)).length;

    if (score > bestHeaderScore) {
      bestHeaderScore = score;
      headerRowNumber = rowNumber;
    }
  });

  const headers = sheet
    .getRow(headerRowNumber)
    .values.slice(1)
    .map((value) => String(value ?? "").trim());
  const rows = [];
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber <= headerRowNumber) return;
    const source = Object.fromEntries(
      headers.map((header, index) => [header, row.getCell(index + 1).value]),
    );
    source.__rowNumber = rowNumber;
    rows.push(source);
  });
  return rows;
};

// const uploadGstRecords = async (req, res) => {
//   if (Number(req.tokenData?.department_id) !== FINANCE_DEPARTMENT_ID) {
//     return responseSend(res, "F", 403, "Only Finance department users can upload GST records.", null, null);
//   }

//   if (!req.file) {
//     return responseSend(res, "F", 400, "Please upload a CSV or XLSX file in the 'file' field.", null, null);
//   }

//   let client;
//   try {
//     const extension = req.file.originalname.toLowerCase().split(".").pop();
//     let sourceRows;
//     if (extension === "csv") {
//       sourceRows = await readCsvRows(req.file.buffer);
//     } else if (extension === "xlsx") {
//       sourceRows = await readExcelRows(req.file.buffer);
//     } else {
//       return responseSend(res, "F", 400, "Only CSV and XLSX files are supported.", null, null);
//     }

//     const records = [];
//     const invalidRows = [];
//     sourceRows.forEach((source, index) => {
//       const values = Object.fromEntries(
//         Object.entries(source).map(([key, value]) => [normalizeHeader(key), value]),
//       );
//       const gstNo = String(values.gstin ?? values.gstno ?? "").trim();
//       const vendorCode = String(values.vendorcode ?? "").trim();
//       const startDate = dateToIso(values.startdate ?? values.gstrstartdate);
//       const endDate = dateToIso(values.enddate ?? values.gstrenddate);

//       if (!gstNo || !vendorCode || !startDate || !endDate || startDate > endDate) {
//         invalidRows.push(index + 2);
//         return;
//       }

//       records.push({ gstNo, vendorCode, startDate, endDate });
//     });

//     if (invalidRows.length) {
//       return responseSend(
//         res,
//         "F",
//         400,
//         `Invalid or missing GSTIN, Vendor Code, Start Date, or End Date in row(s): ${invalidRows.join(", ")}`,
//         null,
//         null,
//       );
//     }
//     if (!records.length) {
//       return responseSend(res, "F", 400, "The uploaded file contains no GST records.", null, null);
//     }

//     const vendorCodes = [...new Set(records.map((record) => record.vendorCode))];
//     const vendorResult = await query({
//       query: "SELECT lifnr::text AS vendor_code, name AS vendor_name FROM lfa1 WHERE lifnr::text = ANY($1::text[])",
//       values: [vendorCodes],
//     });
//     const vendorNames = new Map(vendorResult.rows.map((row) => [row.vendor_code.trim(), row.vendor_name]));

//     const now = getEpochTime();
//     const values = [];
//     const placeholders = records.map((record, index) => {
//       const row = [
//         record.gstNo,
//         record.vendorCode,
//         vendorNames.get(record.vendorCode) ?? null,
//         record.startDate,
//         record.endDate,
//         now,
//         now,
//         randomUUID(),
//         false,
//         new Date().toISOString(),
//       ];
//       values.push(...row);
//       const start = index * row.length;
//       return `(${row.map((_, columnIndex) => `$${start + columnIndex + 1}`).join(", ")})`;
//     });

//     client = await poolClient();
//     await client.query("BEGIN");
//     const result = await client.query(
//       `INSERT INTO gst_records
//         (gst_no, vendor_code, vendor_name, gstr_start_date, gstr_end_date,
//          created_at, last_changed_at, sync_id, sync, sync_updated_at)
//        VALUES ${placeholders.join(", ")}
//        RETURNING gstrec_id, gst_no, vendor_code, vendor_name, gstr_start_date, gstr_end_date`,
//       values,
//     );
//     await client.query("COMMIT");

//     return responseSend(
//       res,
//       "S",
//       200,
//       `${result.rowCount} GST record(s) uploaded successfully.`,
//       result.rows,
//       null,
//     );
//   } catch (error) {
//     if (client) await client.query("ROLLBACK");
//     console.error("uploadGstRecords error:", error);
//     return responseSend(res, "F", 400, Message.DATA_INSERT_FAILED, error.message, null);
//   } finally {
//     if (client) client.release();
//   }
// };

const uploadGstRecords = async (req, res) => {
  let client;
  let transactionStarted = false;

  try {
    // -----------------------------------------
    // 1. Finance Department Authorization
    // -----------------------------------------
    if (Number(req.tokenData?.department_id) !== FINANCE_DEPARTMENT_ID) {
      return responseSend(
        res,
        "F",
        403,
        "Only Finance department users can upload GST records.",
        null,
        null,
      );
    }

    // -----------------------------------------
    // 2. File Validation
    // -----------------------------------------
    if (!req.file) {
      return responseSend(
        res,
        "F",
        400,
        "Please upload a CSV or XLSX file in the 'file' field.",
        null,
        null,
      );
    }

    const extension = req.file.originalname.toLowerCase().split(".").pop();

    let sourceRows;

    if (extension === "csv") {
      sourceRows = await readCsvRows(req.file.buffer);
    } else if (extension === "xlsx") {
      sourceRows = await readExcelRows(req.file.buffer);
    } else {
      return responseSend(
        res,
        "F",
        400,
        "Only CSV and XLSX files are supported.",
        null,
        null,
      );
    }

    if (!sourceRows || !sourceRows.length) {
      return responseSend(
        res,
        "F",
        400,
        "The uploaded file contains no GST records.",
        null,
        null,
      );
    }

    // -----------------------------------------
    // 3. Helper Functions
    // -----------------------------------------

    // Convert Excel headers into normalized keys
    const getValue = (values, ...keys) => {
      for (const key of keys) {
        if (
          values[key] !== undefined &&
          values[key] !== null &&
          String(values[key]).trim() !== ""
        ) {
          return values[key];
        }
      }

      return null;
    };

    console.log(22);
    // Convert numeric values
    const parseAmount = (value) => {
      if (value === null || value === undefined || value === "") {
        return null;
      }

      if (typeof value === "number") {
        return Number.isFinite(value) ? value : NaN;
      }

      const cleaned = String(value)
        .replace(/[₹,\s]/g, "")
        .trim();

      if (!cleaned) return null;

      const number = Number(cleaned);

      return Number.isFinite(number) ? number : NaN;
    };

    // Calculate financial year from invoice date
    const getFinancialYear = (invoiceDate) => {
      const date = new Date(`${invoiceDate}T00:00:00.000Z`);

      const year = date.getUTCFullYear();
      const month = date.getUTCMonth() + 1;

      const startYear = month >= 4 ? year : year - 1;
      const endYear = startYear + 1;

      return `${startYear}-${String(endYear).slice(-2)}`;
    };

    // Normalize composite unique key
    const getDuplicateKey = (record) => {
      return [
        record.gstin?.trim().toUpperCase() ?? "",
        record.invoiceNumber.trim().toUpperCase(),
        record.financialYear,
      ].join("|");
    };

    // -----------------------------------------
    // 4. Read and Map Excel Data
    // -----------------------------------------

    const records = [];
    const invalidRows = [];

    sourceRows.forEach((source, index) => {
      const values = Object.fromEntries(
        Object.entries(source).map(([key, value]) => [
          normalizeHeader(key),
          value,
        ]),
      );

      // Skip section labels and rows that contain no record values.
      const hasRecordValue = Object.entries(values).some(
        ([key, value]) =>
          key !== "type" &&
          key !== "rownumber" &&
          value !== null &&
          value !== undefined &&
          String(value).trim() !== "",
      );
      if (!hasRecordValue) return;

      const gstType = getValue(values, "type");

      const gstinValue = getValue(values, "gstinofsupplier", "gstin");
      const gstin =
        gstinValue === null ? null : String(gstinValue).trim() || null;
      const invoiceNumber = String(
        getValue(values, "invoicenumbernotenumber", "invoice_number") ?? "",
      ).trim();
      const invoiceDate = dateToIso(
        getValue(
          values,
          "invoicenotedate",
          "invoicenotenotedate",
          "invoice_date",
        ),
      );
      const invoiceValue = parseAmount(
        getValue(
          values,
          "invoicenotevalue",
          "invoicenotevaluerupees",
          "invoice_value",
        ),
      );
      const taxableValue = parseAmount(
        getValue(
          values,
          "taxablevalue",
          "taxablevaluerupees",
          "taxable_value",
        ),
      );
      const integratedTax = parseAmount(
        getValue(values, "integratedtax", "integrated_tax"),
      );
      const centralTax = parseAmount(
        getValue(values, "centraltax", "central_tax"),
      );

      const stateTax = parseAmount(getValue(values, "stateuttax", "state_tax"));
      const cess = parseAmount(getValue(values, "cess"));
      const gstr1FilingStatus = getValue(
        values,
        "gstr1iffgstr1a5filingstatus",
        "gstr1iffgstr1agstr15filingstatus",
      );
      const gstr1FilingDateValue = getValue(
        values,
        "gstr1iffgstr1a5filingdate",
        "gstr1iffgstr1agstr15filingdate",
      );
      const gstr1FilingDate = gstr1FilingDateValue
        ? dateToIso(gstr1FilingDateValue)
        : null;
      const gstr1FilingPeriod = getValue(
        values,
        "gstr1iffgstr1a5filingperiod",
        "gstr1iffgstr1agstr15filingperiod",
      );
      const gstr3bFilingStatus = getValue(values, "gstr3bfilingstatus");
      const numericValues = [
        invoiceValue,
        taxableValue,
        integratedTax,
        centralTax,
        stateTax,
        cess,
      ];

      const invalidNumeric = numericValues.some(
        (value) => value !== null && !Number.isFinite(value),
      );

      // Required field validation
      if (
        !gstType ||
        !invoiceNumber ||
        !invoiceDate ||
        (!gstin &&
          !["IMPG", "IMPG SEZ"].includes(
            String(gstType).trim().toUpperCase(),
          )) ||
        (gstr1FilingDateValue && !gstr1FilingDate) ||
        invalidNumeric
      ) {
        invalidRows.push(source.__rowNumber ?? index + 2);
        return;
      }

      const record = {
        rowNumber: source.__rowNumber ?? index + 2,

        gstType: String(gstType).trim(),
        gstin,
        invoiceNumber,
        invoiceDate,
        invoiceValue,
        taxableValue,
        integratedTax,
        centralTax,
        stateTax,
        cess,
        gstr1FilingStatus: gstr1FilingStatus
          ? String(gstr1FilingStatus).trim()
          : null,
        gstr1FilingDate,
        gstr1FilingPeriod: gstr1FilingPeriod
          ? String(gstr1FilingPeriod).trim()
          : null,
        gstr3bFilingStatus: gstr3bFilingStatus
          ? String(gstr3bFilingStatus).trim()
          : null,
      };

      record.financialYear = getFinancialYear(record.invoiceDate);

      records.push(record);
    });

    // -----------------------------------------
    // 5. Invalid Row Validation
    // -----------------------------------------

    if (invalidRows.length) {
      return responseSend(
        res,
        "F",
        400,
        `Invalid or missing required fields in Excel row(s): ${invalidRows.join(", ")}. Please check Type, Invoice Number, Invoice Date and numeric values. GSTIN is required except for IMPG rows.`,
        { invalidRows },
        null,
      );
    }

    if (!records.length) {
      return responseSend(
        res,
        "F",
        400,
        "The uploaded file contains no valid GST records.",
        null,
        null,
      );
    }

    // -----------------------------------------
    // 6. Check Duplicate Records Inside Excel
    // -----------------------------------------

    const uploadedKeys = new Map();
    const fileDuplicates = [];

    records.forEach((record) => {
      const key = getDuplicateKey(record);

      if (uploadedKeys.has(key)) {
        fileDuplicates.push({
          gstin: record.gstin,
          invoiceNumber: record.invoiceNumber,
          financialYear: record.financialYear,
          rows: [uploadedKeys.get(key).rowNumber, record.rowNumber],
          duplicateType: "DUPLICATE_IN_FILE",
        });
      } else {
        uploadedKeys.set(key, record);
      }
    });

    if (fileDuplicates.length) {
      return responseSend(
        res,
        "F",
        409,
        "Duplicate GST records found inside the uploaded file. No records were uploaded.",
        {
          totalDuplicates: fileDuplicates.length,
          duplicates: fileDuplicates,
        },
        null,
      );
    }

    // -----------------------------------------
    // 7. Start Database Transaction
    // -----------------------------------------

    client = await poolClient();

    await client.query("BEGIN");
    transactionStarted = true;

    // -----------------------------------------
    // 8. Check Existing Records in Database
    // -----------------------------------------

    const existingDuplicateResult = await client.query(
      `
      WITH uploaded_records AS (
        SELECT *
        FROM jsonb_to_recordset($1::jsonb) AS x(
          gstin TEXT,
          invoice_number TEXT,
          invoice_date DATE,
          financial_year TEXT,
          row_number INTEGER
        )
      )
      SELECT
        u.gstin,
        u.invoice_number,
        u.financial_year,
        u.row_number,
        g.gstrec_id
      FROM uploaded_records u
      INNER JOIN gst_records g
        ON COALESCE(UPPER(TRIM(g.gstin)), '') =
           COALESCE(UPPER(TRIM(u.gstin)), '')
        AND UPPER(TRIM(g.invoice_number)) =
            UPPER(TRIM(u.invoice_number))
        AND (
          CASE
            WHEN EXTRACT(MONTH FROM g.invoice_date) >= 4
            THEN EXTRACT(YEAR FROM g.invoice_date)::INTEGER
            ELSE EXTRACT(YEAR FROM g.invoice_date)::INTEGER - 1
          END
        ) = (
          CASE
            WHEN EXTRACT(MONTH FROM u.invoice_date) >= 4
            THEN EXTRACT(YEAR FROM u.invoice_date)::INTEGER
            ELSE EXTRACT(YEAR FROM u.invoice_date)::INTEGER - 1
          END
        )
      `,
      [
        JSON.stringify(
          records.map((record) => ({
            gstin: record.gstin,
            invoice_number: record.invoiceNumber,
            invoice_date: record.invoiceDate,
            financial_year: record.financialYear,
            row_number: record.rowNumber,
          })),
        ),
      ],
    );

    // -----------------------------------------
    // 9. Rollback if Database Duplicates Found
    // -----------------------------------------

    if (existingDuplicateResult.rows.length) {
      const duplicates = existingDuplicateResult.rows.map((row) => ({
        gstin: row.gstin,
        invoiceNumber: row.invoice_number,
        financialYear: row.financial_year,
        excelRow: row.row_number,
        existingGstRecordId: row.gstrec_id,
        duplicateType: "ALREADY_EXISTS_IN_DATABASE",
      }));

      await client.query("ROLLBACK");
      transactionStarted = false;

      return responseSend(
        res,
        "F",
        409,
        "Duplicate GST records already exist in the database. Entire upload has been cancelled. No records were inserted.",
        {
          totalDuplicates: duplicates.length,
          duplicates,
        },
        null,
      );
    }

    // -----------------------------------------
    // 10. Prepare Bulk Insert
    // -----------------------------------------

    const now = getEpochTime();

    const values = [];

    const placeholders = records.map((record, index) => {
      const row = [
        record.gstType,
        record.gstin,
        record.invoiceNumber,
        record.invoiceDate,
        record.invoiceValue,
        record.taxableValue,
        record.integratedTax,
        record.centralTax,
        record.stateTax,
        record.cess,
        record.gstr1FilingStatus,
        record.gstr1FilingDate,
        record.gstr1FilingPeriod,
        record.gstr3bFilingStatus,
        now,
        now,
        randomUUID(),
        false,
        new Date().toISOString(),
      ];

      values.push(...row);

      const start = index * row.length;

      return `(${row
        .map((_, columnIndex) => `$${start + columnIndex + 1}`)
        .join(", ")})`;
    });

    // -----------------------------------------
    // 11. Insert All Records
    // -----------------------------------------

    const result = await client.query(
      `
      INSERT INTO gst_records (
        gst_type,
        gstin,
        invoice_number,
        invoice_date,
        invoice_value,
        taxable_value,
        integrated_tax,
        central_tax,
        state_tax,
        cess,
        gstr1_filing_status,
        gstr1_filing_date,
        gstr1_filing_period,
        gstr3b_filing_status,
        created_at,
        last_changed_at,
        sync_id,
        sync,
        sync_updated_at
      )
      VALUES ${placeholders.join(", ")}
      RETURNING
        gstrec_id,
        gst_type,
        gstin,
        invoice_number,
        invoice_date,
        invoice_value,
        taxable_value,
        integrated_tax,
        central_tax,
        state_tax,
        cess,
        gstr1_filing_status,
        gstr1_filing_date,
        gstr1_filing_period,
        gstr3b_filing_status
      `,
      values,
    );

    // -----------------------------------------
    // 12. Commit Transaction
    // -----------------------------------------

    await client.query("COMMIT");
    transactionStarted = false;

    return responseSend(
      res,
      "S",
      200,
      `${result.rowCount} GST record(s) uploaded successfully.`,
      result.rows,
      null,
    );
  } catch (error) {
    if (client && transactionStarted) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("GST upload rollback error:", rollbackError);
      }
    }

    console.error("uploadGstRecords error:", error);

    return responseSend(
      res,
      "F",
      400,
      Message.DATA_INSERT_FAILED,
      error.message,
      null,
    );
  } finally {
    if (client) {
      client.release();
    }
  }
};

const getGstRecordList = async (req, res) => {
  try {
    const tokenData = { ...req.tokenData };

    // -----------------------------------------
    // Finance Department Authorization
    // -----------------------------------------

    if (Number(tokenData?.department_id) !== FINANCE_DEPARTMENT_ID) {
      return responseSend(
        res,
        "F",
        403,
        "Only Finance department users can upload GST records.",
        null,
        null,
      );
    }

    const page = parseInt(req.query.page, 10) || 1;
    const limit = parseInt(req.query.limit, 10) || 10;
    const offset = (page - 1) * limit;

    const {
      gstin,
      invoice_number,
      from_date,
      to_date,
      gstr1_filing_status,
      gstr3b_filing_status,
    } = req.query;

    const whereConditions = [];
    const queryParams = [];

    let getGstRecordQuery = `SELECT 
                                  gstrec_id,
                                  gst_type,
                                  gstin,
                                  invoice_number,
                                  invoice_date,
                                  invoice_value,
                                  taxable_value,
                                  integrated_tax,
                                  central_tax,
                                  state_tax,
                                  cess,
                                  gstr1_filing_status,
                                  gstr1_filing_date,
                                  gstr1_filing_period,
                                  gstr3b_filing_status
                                FROM gst_records `;

    // filters

    // GSTIN - Exact Match
    if (gstin?.trim()) {
      whereConditions.push(`gstin =  $${queryParams.length + 1}`);
      queryParams.push(gstin.trim());
    }

    // Invoice Number - Partial Match
    if (invoice_number?.trim()) {
      whereConditions.push(`invoice_number ILIKE  $${queryParams.length + 1}`);
      queryParams.push(`%${invoice_number.trim()}%`);
    }

    // Invoice Date - From Date

    if (from_date) {
      whereConditions.push(`invoice_date >= $${queryParams.length + 1}::date`);
      queryParams.push(from_date);
    }

    // Invoice Date - To Date (Inclusive)
    if (to_date) {
      whereConditions.push(
        `invoice_date < ($${queryParams.length + 1}::date + INTERVAL '1 day')`,
      );
      queryParams.push(to_date);
    }

    // GSTR-1 Filing Status
    if (gstr1_filing_status?.trim()) {
      whereConditions.push(`gstr1_filing_status = $${queryParams.length + 1}`);
      queryParams.push(gstr1_filing_status.trim());
    }
    // GSTR-3b Filing Status
    if (gstr3b_filing_status?.trim()) {
      whereConditions.push(`gstr3b_filing_status = $${queryParams.length + 1}`);
      queryParams.push(gstr3b_filing_status.trim());
    }

    if (whereConditions.length > 0) {
      getGstRecordQuery += `
          WHERE ${whereConditions.join(" AND ")}
        `;
    }

    getGstRecordQuery += ` ORDER BY invoice_date DESC
    LIMIT $${queryParams.length + 1}
    OFFSET $${queryParams.length + 2}`;

    queryParams.push(limit, offset);

    let countQuery = `
      SELECT COUNT(*) AS totalrecords
      FROM gst_records`;

    const countConditions = [];
    const countParams = [];

    if (gstin?.trim()) {
      countConditions.push(`gstin =  $${countParams.length + 1}`);
      countParams.push(gstin.trim());
    }

    // Invoice Number - Partial Match
    if (invoice_number?.trim()) {
      countConditions.push(`invoice_number ILIKE  $${countParams.length + 1}`);
      countParams.push(`%${invoice_number.trim()}%`);
    }

    if (from_date) {
      countConditions.push(`invoice_date >= $${countParams.length + 1}::date`);
      countParams.push(from_date);
    }

    // Invoice Date - To Date (Inclusive)
    if (to_date) {
      countConditions.push(
        `invoice_date < ($${countParams.length + 1}::date + INTERVAL '1 day')`,
      );
      countParams.push(to_date);
    }

    // GSTR-1 Filing Status
    if (gstr1_filing_status?.trim()) {
      countConditions.push(`gstr1_filing_status = $${countParams.length + 1}`);
      countParams.push(gstr1_filing_status.trim());
    }

    // GSTR-3b Filing Status
    if (gstr3b_filing_status?.trim()) {
      countConditions.push(`gstr3b_filing_status = $${countParams.length + 1}`);
      countParams.push(gstr3b_filing_status.trim());
    }

    if (countConditions.length > 0) {
      countQuery += `
          WHERE ${countConditions.join(" AND ")}
        `;
    }

    const getGstRecordRes = await getQuery({
      query: getGstRecordQuery,
      values: queryParams,
    });

    const countResult = await getQuery({
      query: countQuery,
      values: countParams,
    });

    const totalCount = parseInt(countResult[0].totalrecords);

    return resSend(
      res,
      true,
      200,
      "Data fetched successfully.",
      getGstRecordRes,
      null,
      totalCount,
      page,
    );
  } catch (error) {
    console.error("[error]  GST record list :", error);
    resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, null, null);
  }
};

const getGstRecordList2 = async (req, res) => {
  let client;

  try {
    client = await pool.connect();

    // Get pagination parameters
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;

    const offset = (page - 1) * limit;

    // Fetch total records count
    const countQuery = `
      SELECT COUNT(*) AS total
      FROM gst_records
    `;

    const countResult = await client.query(countQuery);
    const totalRecords = parseInt(countResult.rows[0].total);

    // Fetch paginated records
    const dataQuery = `
      SELECT *
      FROM gst_records
      ORDER BY id DESC
      LIMIT $1 OFFSET $2
    `;

    const dataResult = await client.query(dataQuery, [limit, offset]);

    const totalPages = Math.ceil(totalRecords / limit);

    return res.status(200).json({
      success: true,
      message: "GST records fetched successfully",
      pagination: {
        totalRecords,
        currentPage: page,
        limit,
        totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1,
      },
      data: dataResult.rows,
    });
  } catch (error) {
    console.error("Error fetching GST records:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
      error: error.message,
    });
  } finally {
    if (client) client.release();
  }
};

module.exports = { uploadGstRecords, getGstRecordList };
