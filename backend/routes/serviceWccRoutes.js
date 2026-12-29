const express = require("express");
const router = express.Router();
const { verifyAccessToken } = require("../services/jwt.services");
const { checkServerAccess } = require("../middleware/gatekeeper");
const { NIC_SERVER, LAN_SERVER } = require("../lib/constant");
const { docUpload } = require("../lib/docUpload");
const { DRAFT_FILES } = require("../services/serviceWcc.services");
const { list, submitDraft, review, submitApproved } = require("../controllers/poController/serviceWccController");

/* -------------------------------------------------------------
   SERVICE PO: WORK COMPLETION DOCUMENTS - mounted at /po/wcc
-------------------------------------------------------------- */
const upload = docUpload(["PDF", "ZIP"]);

router.get("/documents", verifyAccessToken, list);

// Vendor (NIC)
router.post("/submitDraftWcc", verifyAccessToken, checkServerAccess(NIC_SERVER), ...upload.fields(Object.keys(DRAFT_FILES)), submitDraft);

// Certifying Authority (LAN)
router.post("/review", verifyAccessToken, checkServerAccess(LAN_SERVER), review);
router.post("/submitApprovedWcc", verifyAccessToken, checkServerAccess(LAN_SERVER), ...upload.fields(["approved_wcc", "approved_growth_of_work"]), submitApproved);

module.exports = router;
