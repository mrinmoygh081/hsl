/**
 * To-Be 6.8 QR / Bar code release.
 * Vendor: submits the dispatching items (PO line + quantity) with the draft invoice (needs dispatch clearance, 6.7).
 * Dealing Officer: reviews and uploads the QR / Bar code document (PDF or JPEG) for the Delivery Challan /
 * Consignee Note, or rejects with remarks. Every action is a new row under the same reference_no.
 */
const { resSend } = require("../../lib/resSend");
const { query, poolClient, poolQuery } = require("../../config/pgDbConfig");
const { generateQuery, getEpochTime } = require("../../lib/utils");
const { INSERT, USER_TYPE_VENDOR, QR_STATUS_REQUESTED, QR_STATUS_RELEASED, QR_STATUS_REJECTED } = require("../../lib/constant");
const { DISPATCH_QR } = require("../../lib/tableName");
const { DISPATCH_QR_REQUEST, DISPATCH_QR_RELEASED } = require("../../lib/event");
const { create_reference_no } = require("../../services/po.services");
const { isDispatchCleared, DISPATCH_NOT_CLEARED_MSG } = require("../../services/dispatch.services");
const { isDealingOfficer } = require("../../services/onBehalf.services");
const { notifyPoUsers } = require("../../services/poMail.services");
const Message = require("../../utils/messages");

const QR_FILE_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/jpg",
  "image/png",
  "application/zip",
  "application/x-zip-compressed",
  "multipart/x-zip",
  "application/octet-stream",
];

const parseItems = (raw) => {
  try {
    const items = typeof raw === "string" ? JSON.parse(raw) : raw;
    return Array.isArray(items) ? items : [];
  } catch {
    return [];
  }
};

const latestRow = async (client, purchasing_doc_no, reference_no) => {
  const rows = await poolQuery({
    client,
    query: `SELECT * FROM ${DISPATCH_QR} WHERE purchasing_doc_no = $1 AND reference_no = $2 ORDER BY created_at DESC, id DESC LIMIT 1`,
    values: [purchasing_doc_no, reference_no],
  });
  return rows[0];
};

/** POST /po/dispatchQr/qrSubmit (multipart: purchasing_doc_no first, then file) */
const submit = async (req, res) => {
  let client;
  try {
    const tokenData = req.tokenData;
    const { purchasing_doc_no, reference_no, status, remarks, draft_invoice_no } = req.body;
    if (!purchasing_doc_no) return resSend(res, false, 200, "Please send purchasing_doc_no", null, null);

    const file = req.file ? { file_name: req.file.filename, file_path: req.file.path } : {};
    client = await poolClient();
    const isVendor = tokenData.user_type === USER_TYPE_VENDOR;
    let row;

    if (isVendor) {
      // Dispatch clearance validation (commented out as requested)
      // if (!(await isDispatchCleared(purchasing_doc_no))) return resSend(res, false, 200, DISPATCH_NOT_CLEARED_MSG, null, null);

      const items = parseItems(req.body.items).filter((i) => i?.po_lineitem && Number(i?.quantity) > 0);
      if (!items.length) return resSend(res, false, 200, "Please add at least one dispatching item with quantity.", null, null);
      if (!req.file) return resSend(res, false, 200, "Please upload the draft invoice.", null, null);

      const lines = await poolQuery({
        client,
        query: `SELECT ebelp, txz01, meins FROM ekpo WHERE ebeln = $1`,
        values: [purchasing_doc_no],
      });
      const byLine = new Map(lines.map((l) => [String(l.ebelp), l]));
      const unknown = items.filter((i) => !byLine.has(String(i.po_lineitem)));
      if (unknown.length) return resSend(res, false, 200, `PO line ${unknown.map((i) => i.po_lineitem).join(", ")} not found.`, null, null);

      row = {
        reference_no: create_reference_no("QR", tokenData.vendor_code),
        purchasing_doc_no,
        vendor_code: tokenData.vendor_code,
        items: JSON.stringify(
          items.map((i) => ({
            po_lineitem: i.po_lineitem,
            mat_desc: byLine.get(String(i.po_lineitem))?.txz01,
            unit: byLine.get(String(i.po_lineitem))?.meins,
            quantity: Number(i.quantity),
          })),
        ),
        draft_invoice_no: draft_invoice_no || null,
        status: QR_STATUS_REQUESTED,
        remarks: remarks || null,
        updated_by: "VENDOR",
      };
    } else {
      if (!(await isDealingOfficer(client, purchasing_doc_no, tokenData.vendor_code))) {
        return resSend(res, false, 200, "Only the Dealing Officer of this PO can release the QR / Bar code.", null, null);
      }
      if (![QR_STATUS_RELEASED, QR_STATUS_REJECTED].includes(status)) return resSend(res, false, 200, "Please send a valid status.", null, null);
      if (!reference_no) return resSend(res, false, 200, "Please send reference_no", null, null);

      const current = await latestRow(client, purchasing_doc_no, reference_no);
      if (!current) return resSend(res, false, 200, "QR request not found.", null, null);
      if (current.status !== QR_STATUS_REQUESTED) return resSend(res, false, 200, `QR request is already ${current.status}.`, null, null);

      const isZip = req.file?.originalname?.toLowerCase()?.endsWith(".zip");
      if (status === QR_STATUS_RELEASED && (!req.file || (!QR_FILE_TYPES.includes(req.file.mimetype) && !isZip))) {
        return resSend(res, false, 200, "Please upload the QR / Bar code document as PDF, JPEG or ZIP.", null, null);
      }
      if (status === QR_STATUS_REJECTED && !String(remarks || "").trim()) return resSend(res, false, 200, "Please enter remarks.", null, null);

      row = {
        reference_no,
        purchasing_doc_no,
        vendor_code: current.vendor_code,
        items: current.items,
        draft_invoice_no: current.draft_invoice_no,
        status,
        remarks: remarks || null,
        updated_by: "HSL",
      };
    }

    const { q, val } = generateQuery(INSERT, DISPATCH_QR, { ...row, ...file, created_at: getEpochTime(), created_by_id: tokenData.vendor_code });
    await poolQuery({ client, query: q, values: val });

    if (isVendor) notifyPoUsers(DISPATCH_QR_REQUEST, purchasing_doc_no, row, "do");
    else notifyPoUsers(DISPATCH_QR_RELEASED, purchasing_doc_no, row, "vendor_by_po");

    const done = { [QR_STATUS_REQUESTED]: "requested", [QR_STATUS_RELEASED]: "released", [QR_STATUS_REJECTED]: "request rejected" };
    return resSend(res, true, 200, `QR / Bar code ${done[row.status]}.`, { reference_no: row.reference_no }, null);
  } catch (error) {
    console.error("dispatchQr submit", error);
    return resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, null, null);
  } finally {
    if (client) client.release();
  }
};

/** GET /po/dispatchQr/list?poNo= */

const list = async (req, res) => {
  try {
    const { poNo } = req.query;

    if (!poNo) {
      return resSend(
        res,
        false,
        400,
        "Please send poNo",
        null,
        ""
      );
    }

    const result = await query({
      query: `
        SELECT
          reference_no,
          purchasing_doc_no,
          vendor_code,
          json_agg(
            json_build_object(
              'id', id,
              'items', items,
              'draft_invoice_no', draft_invoice_no,
              'status', status,
              'remarks', remarks,
              'file_name', file_name,
              'file_path', file_path,
              'updated_by', updated_by,
              'created_by_id', created_by_id,
              'created_at', created_at
            )
            ORDER BY created_at ASC, id ASC
          ) AS history,
          (
            SELECT latest.status
            FROM ${DISPATCH_QR} latest
            WHERE latest.purchasing_doc_no = main.purchasing_doc_no
              AND latest.reference_no = main.reference_no
            ORDER BY latest.created_at DESC, latest.id DESC
            LIMIT 1
          ) AS latest_status,
          MAX(created_at) AS last_updated
        FROM ${DISPATCH_QR} main
        WHERE purchasing_doc_no = $1
        GROUP BY
          reference_no,
          purchasing_doc_no,
          vendor_code
        ORDER BY MAX(created_at) DESC
      `,
      values: [poNo],
    });

    return resSend(
      res,
      true,
      200,
      "QR / Bar code requests fetched successfully",
      result.rows,
      ""
    );

  } catch (error) {
    console.error("dispatchQr list", error);

    return resSend(
      res,
      false,
      500,
      Message.SOMTHING_WENT_WRONG,
      null,
      ""
    );
  }
};


/**
 * POST /po/dispatchQr/review
 *
 * Multipart fields:
 * purchasing_doc_no
 * reference_no
 * status: RELEASED / REJECTED
 * remarks
 * file: QR / Barcode PDF or JPEG (required for RELEASED)
 */

const review = async (req, res) => {
  let client;

  try {
    const tokenData = req.tokenData;

    const {
      purchasing_doc_no,
      reference_no,
      status,
      remarks,
    } = req.body;

    // Validate required fields
    if (!purchasing_doc_no || !reference_no) {
      return resSend(
        res,
        false,
        400,
        "Please send purchasing_doc_no and reference_no.",
        null,
        null
      );
    }

    // Validate status
    if (![QR_STATUS_RELEASED, QR_STATUS_REJECTED].includes(status)) {
      return resSend(
        res,
        false,
        400,
        "Please send a valid status.",
        null,
        null
      );
    }

    client = await poolClient();

    // Validate Dealing Officer
    const isDO = await isDealingOfficer(
      client,
      purchasing_doc_no,
      tokenData.vendor_code
    );

    if (!isDO) {
      return resSend(
        res,
        false,
        403,
        "Only the Dealing Officer of this PO can review QR requests.",
        null,
        null
      );
    }

    // Get latest request by PO and reference number
    const current = await latestRow(
      client,
      purchasing_doc_no,
      reference_no
    );

    if (!current) {
      return resSend(
        res,
        false,
        404,
        "QR request not found.",
        null,
        null
      );
    }

    // Only REQUESTED requests can be reviewed
    if (current.status !== QR_STATUS_REQUESTED) {
      return resSend(
        res,
        false,
        400,
        `QR request is already ${current.status}.`,
        null,
        null
      );
    }

    // Validate rejection remarks
    if (
      status === QR_STATUS_REJECTED &&
      !String(remarks || "").trim()
    ) {
      return resSend(
        res,
        false,
        400,
        "Please enter rejection remarks.",
        null,
        null
      );
    }

    // Allowed file MIME types
    const allowedTypes = [
      "application/pdf",
      "image/jpeg",
      "image/png",
      "application/zip",
      "application/x-zip-compressed",
      "application/octet-stream",
    ];

    // Validate file for RELEASED status
    if (status === QR_STATUS_RELEASED) {
      if (!req.file) {
        return resSend(
          res,
          false,
          400,
          "Please upload QR / Barcode document.",
          null,
          null
        );
      }

      if (!allowedTypes.includes(req.file.mimetype)) {
        return resSend(
          res,
          false,
          400,
          "Only PDF, JPEG, PNG or ZIP files are allowed.",
          null,
          null
        );
      }
    }

    // Prepare new history row under the same reference number
    const row = {
      reference_no,
      purchasing_doc_no,
      vendor_code: current.vendor_code,
      items: current.items,
      draft_invoice_no: current.draft_invoice_no,
      status,
      remarks: String(remarks || "").trim() || null,
      updated_by: "HSL",
      file_name: req.file ? req.file.filename : null,
      file_path: req.file ? req.file.path : null,
      created_at: getEpochTime(),
      created_by_id: tokenData.vendor_code,
    };

    // Insert new action into history
    const { q, val } = generateQuery(
      INSERT,
      DISPATCH_QR,
      row
    );

    await poolQuery({
      client,
      query: q,
      values: val,
    });

    // Notify vendor
    notifyPoUsers(
      DISPATCH_QR_RELEASED,
      purchasing_doc_no,
      row,
      "vendor_by_po"
    );

    const message =
      status === QR_STATUS_RELEASED
        ? "QR / Barcode released successfully."
        : "QR request rejected successfully.";

    return resSend(
      res,
      true,
      200,
      message,
      {
        reference_no,
        purchasing_doc_no,
        status,
        remarks: row.remarks,
        file_name: row.file_name,
        file_path: row.file_path,
      },
      null
    );

  } catch (error) {
    console.error("dispatchQr review", error);

    return resSend(
      res,
      false,
      500,
      Message.SOMTHING_WENT_WRONG,
      null,
      null
    );

  } finally {
    if (client) client.release();
  }
};



module.exports = { submit, list,review };
