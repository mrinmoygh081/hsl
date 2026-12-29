/**
 * Service PO: the vendor submits draft WCC documents to a Certifying Authority, who accepts, approves or rejects
 * them and, when SAP has no WCC of that kind, uploads the approved WCC. See services/serviceWcc.services.js.
 */
const fs = require("fs");
const { poolClient, poolQuery } = require("../../config/pgDbConfig");
const { USER_TYPE_VENDOR } = require("../../lib/constant");
const { SERVICE_WCC_SUBMITTED, SERVICE_WCC_ACTION } = require("../../lib/event");
const { resSend } = require("../../lib/resSend");
const { SUBMITTED, ACCEPTED, APPROVED, REJECTED, WCC_UPLOADED } = require("../../lib/status");
const { create_reference_no } = require("../../services/po.services");
const { notifyPoUsers } = require("../../services/poMail.services");
const { DRAFT_FILES, canMoveTo, hasServiceItems, lockLatest, addAction, listThreads } = require("../../services/serviceWcc.services");
const Message = require("../../utils/messages");

const REVIEW_STATUSES = [ACCEPTED, APPROVED, REJECTED];
const MAX_REMARKS = 500;
const isVendorUser = (tokenData) => tokenData.user_type === USER_TYPE_VENDOR;
const isYmd = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || "") && !isNaN(new Date(v).getTime());
const todayIst = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);

const fileOf = (req, field) => req.files?.[field]?.[0] || null;
const removeUploads = (req) =>
  Object.values(req.files || {})
    .flat()
    .forEach((f) => fs.unlink(f.path, () => {}));

/**
 * Runs `work(client)` in a transaction. It returns { success, message, data }; anything but success rolls back
 * and removes the uploaded files.
 */
async function runAction(req, res, name, work) {
  let client;
  let saved = false;
  try {
    client = await poolClient();
    await client.query("BEGIN");
    const result = await work(client);
    if (!result.success) {
      await client.query("ROLLBACK");
      return resSend(res, false, 200, result.message, null, null);
    }
    await client.query("COMMIT");
    saved = true;
    result.afterCommit?.();
    return resSend(res, true, 200, result.message, result.data || null, null);
  } catch (error) {
    console.error(`[ERROR] ${name}`, error);
    if (client && !saved) await client.query("ROLLBACK").catch(() => {});
    return resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, null, null);
  } finally {
    if (client) client.release();
    if (!saved) removeUploads(req);
  }
}

const fail = (message) => ({ success: false, message });

async function getPo(client, purchasing_doc_no) {
  return (await poolQuery({ client, query: `SELECT ebeln, lifnr FROM ekko WHERE ebeln = $1`, values: [purchasing_doc_no] }))[0] || null;
}

/** GET /po/wcc/documents?poNo= */
const list = async (req, res) => {
  let client;
  try {
    const { poNo } = req.query;
    if (!poNo) return resSend(res, false, 200, "Please send poNo", null, null);
    client = await poolClient();
    const po = await getPo(client, poNo);
    if (!po) return resSend(res, false, 200, "PO not found.", null, null);
    if (isVendorUser(req.tokenData) && po.lifnr !== req.tokenData.vendor_code) {
      return resSend(res, false, 403, Message.YOU_ARE_UN_AUTHORIZED, null, null);
    }
    const data = { threads: await listThreads(client, poNo), is_service_po: await hasServiceItems(client, poNo) };
    return resSend(res, true, 200, Message.DATA_FETCH_SUCCESSFULL, data, null);
  } catch (error) {
    console.error("[ERROR] service WCC list", error);
    return resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, null, null);
  } finally {
    if (client) client.release();
  }
};

/**
 * Vendor: submit the drafts of a stage / part of the work. With reference_no, submit a rejected one again.
 * POST /po/wcc/submitDraftWcc (multipart: purchasing_doc_no first)
 */
const submitDraft = (req, res) =>
  runAction(req, res, "submitDraftWcc", async (client) => {
    const { tokenData } = req;
    const { purchasing_doc_no, work_start_date, work_completion_date, certifying_authority } = req.body;
    const remarks = String(req.body.remarks || "").trim();

    if (!isVendorUser(tokenData)) return fail("Only the vendor can submit the draft WCC documents.");
    if (!purchasing_doc_no) return fail("PO number is missing.");
    if (!isYmd(work_start_date)) return fail("Please select the Work Starting Date.");
    if (!isYmd(work_completion_date)) return fail("Please select the Work Completion Date.");
    if (work_completion_date < work_start_date) return fail("Work Completion Date cannot be before the Work Starting Date.");
    if (work_completion_date > todayIst()) return fail("Work Completion Date cannot be in the future.");
    if (remarks.length > MAX_REMARKS) return fail(`Remarks cannot exceed ${MAX_REMARKS} characters.`);
    const missing = Object.entries(DRAFT_FILES).find(([field]) => !fileOf(req, field));
    if (missing) return fail(`Please upload the ${missing[1].label}.`);

    const po = await getPo(client, purchasing_doc_no);
    if (!po || po.lifnr !== tokenData.vendor_code) return fail("This PO does not belong to you.");
    if (!(await hasServiceItems(client, purchasing_doc_no))) return fail("This PO has no service items.");

    const ca = (
      await poolQuery({ client, query: `SELECT pernr FROM pa0002 WHERE pernr::text = $1 LIMIT 1`, values: [String(certifying_authority || "")] })
    )[0];
    if (!ca) return fail("Please choose the Certifying Authority.");

    let { reference_no } = req.body;
    let seq_no = 1;
    if (reference_no) {
      const last = await lockLatest(client, reference_no, purchasing_doc_no);
      if (!last) return fail("Reference number not found.");
      if (!canMoveTo(last.status, SUBMITTED)) return fail("Only rejected documents can be submitted again.");
      seq_no = last.seq_no + 1;
    } else {
      reference_no = create_reference_no("WCC", tokenData.vendor_code);
    }

    const row = {
      reference_no,
      seq_no,
      purchasing_doc_no,
      vendor_code: po.lifnr,
      certifying_authority: String(certifying_authority),
      status: SUBMITTED,
      work_start_date,
      work_completion_date,
      ...Object.fromEntries(Object.entries(DRAFT_FILES).map(([field, f]) => [f.column, fileOf(req, field).path])),
      remarks: remarks || null,
      updated_by: "VENDOR",
      created_by_id: tokenData.vendor_code,
    };
    await addAction(client, row);
    return {
      success: true,
      message: "Documents submitted to the Certifying Authority.",
      data: { reference_no },
      afterCommit: () => notifyPoUsers(SERVICE_WCC_SUBMITTED, purchasing_doc_no, { ...row, remarks: remarks || "--" }, "certifying_authority", row.certifying_authority),
    };
  });

/** Next action of the thread's Certifying Authority; checks who acts and the thread's status, then saves it */
async function actByAuthority(client, req, status, extra = {}) {
  const { tokenData } = req;
  const { purchasing_doc_no, reference_no } = req.body;
  const remarks = String(req.body.remarks || "").trim();
  if (!purchasing_doc_no || !reference_no) return fail("PO number or reference number is missing.");
  if (remarks.length > MAX_REMARKS) return fail(`Remarks cannot exceed ${MAX_REMARKS} characters.`);
  if (status === REJECTED && !remarks) return fail("Please enter remarks.");

  const last = await lockLatest(client, reference_no, purchasing_doc_no);
  if (!last) return fail("Reference number not found.");
  if (isVendorUser(tokenData) || last.certifying_authority !== String(tokenData.vendor_code)) {
    return fail("Only the Certifying Authority of these documents can do this.");
  }
  if (!canMoveTo(last.status, status)) {
    return fail(status === WCC_UPLOADED ? "Please approve the vendor's documents before uploading the approved WCC." : `These documents are already ${last.status}.`);
  }

  await addAction(client, {
    reference_no,
    seq_no: last.seq_no + 1,
    purchasing_doc_no,
    vendor_code: last.vendor_code,
    certifying_authority: last.certifying_authority,
    status,
    work_start_date: last.work_start_date,
    work_completion_date: last.work_completion_date,
    ...extra,
    remarks: remarks || null,
    updated_by: "HSL",
    created_by_id: tokenData.vendor_code,
  });
  const action = status === WCC_UPLOADED ? "APPROVED WCC UPLOADED" : status;
  return {
    success: true,
    message: status === WCC_UPLOADED ? "Approved WCC uploaded." : `Documents ${status.toLowerCase()}.`,
    data: { reference_no },
    afterCommit: () => notifyPoUsers(SERVICE_WCC_ACTION, purchasing_doc_no, { reference_no, action, remarks: remarks || "--" }, "vendor_by_po"),
  };
}

/** Certifying Authority: accept, approve or reject. POST /po/wcc/review { purchasing_doc_no, reference_no, status, remarks } */
const review = (req, res) =>
  runAction(req, res, "review WCC", async (client) => {
    if (!REVIEW_STATUSES.includes(req.body.status)) return fail("Invalid action.");
    return actByAuthority(client, req, req.body.status);
  });

/**
 * Certifying Authority: upload the approved WCC (mandatory) and approved growth of work.
 * POST /po/wcc/submitApprovedWcc (multipart: purchasing_doc_no first)
 */
const submitApproved = (req, res) =>
  runAction(req, res, "submitApprovedWcc", async (client) => {
    const wcc = fileOf(req, "approved_wcc");
    if (!wcc) return fail("Please upload the approved WCC.");
    return actByAuthority(client, req, WCC_UPLOADED, {
      approved_wcc_path: wcc.path,
      approved_growth_of_work_path: fileOf(req, "approved_growth_of_work")?.path || null,
    });
  });

module.exports = { list, submitDraft, review, submitApproved };
