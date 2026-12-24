const { poolClient } = require("../config/pgDbConfig");
const { USER_TYPE_HSL_FINANCE } = require("../lib/constant");
const { resSend } = require("../lib/resSend");
const Message = require("../utils/messages");
const { getRetentionRelease, releaseBlocker, releaseRetention } = require("../services/btnRetentionRelease.services");

const { getBgInterest } = require("../services/btnBgInterest.services");

const isFinance = (tokenData) => Number(tokenData?.department_id) === Number(USER_TYPE_HSL_FINANCE);

/**
 * Finance: retentions of a material bill (kept / released / remaining) and its release history.
 * GET /po/btn/retention-release?btn_num=&purchasing_doc_no=
 */
const getBtnRetentionRelease = async (req, res) => {
  let client;
  try {
    if (!isFinance(req.tokenData)) return resSend(res, false, 403, Message.YOU_ARE_UN_AUTHORIZED, null, null);
    const { btn_num, purchasing_doc_no } = req.query;
    if (!btn_num || !purchasing_doc_no) return resSend(res, false, 200, "Please send btn_num and purchasing_doc_no.", null, null);

    client = await poolClient();
    const info = await getRetentionRelease(client, { btn_num, purchasing_doc_no });
    if (!info) return resSend(res, false, 200, "Bill not found.", null, null);
    const bg_interest = await getBgInterest(client, purchasing_doc_no);
    return resSend(res, true, 200, Message.DATA_FETCH_SUCCESSFULL, { ...info, blocker: releaseBlocker(info), bg_interest }, null);
  } catch (error) {
    console.error("[ERROR] getBtnRetentionRelease", error);
    return resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, null, null);
  } finally {
    if (client) client.release();
  }
};

/**
 * Finance: release retentions of a material bill in SAP (zovms_ret_rele).
 * POST /po/btn/retention-release { btn_num, purchasing_doc_no, remarks, lines: [{ deduction_key, amount }] }
 */
const submitBtnRetentionRelease = async (req, res) => {
  let client;
  try {
    if (!isFinance(req.tokenData)) return resSend(res, false, 403, Message.YOU_ARE_UN_AUTHORIZED, null, null);
    const { btn_num, purchasing_doc_no, lines } = req.body || {};
    const remarks = String(req.body?.remarks || "").trim();
    if (!btn_num || !purchasing_doc_no) return resSend(res, false, 200, "Please send btn_num and purchasing_doc_no.", null, null);
    if (!remarks) return resSend(res, false, 200, "Please enter remarks.", null, null);

    client = await poolClient();
    await client.query("BEGIN");
    const result = await releaseRetention(client, { btn_num, purchasing_doc_no, lines, remarks, released_by: req.tokenData.vendor_code });
    if (!result.success) {
      await client.query("ROLLBACK");
      return resSend(res, false, 200, result.message, result.data || null, null);
    }
    await client.query("COMMIT");
    return resSend(res, true, 200, result.message, result.data, null);
  } catch (error) {
    if (client) await client.query("ROLLBACK");
    console.error("[ERROR] submitBtnRetentionRelease", error);
    return resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, null, null);
  } finally {
    if (client) client.release();
  }
};

module.exports = { getBtnRetentionRelease, submitBtnRetentionRelease };
