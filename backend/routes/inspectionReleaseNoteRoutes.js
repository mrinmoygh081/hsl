const express = require("express");
const router = express.Router();
const inspectionReleaseNoteController = require("../controllers/poController/inspectionReleaseNoteController");
const { docUpload } = require("../lib/docUpload");
const { verifyAccessToken } = require("../services/jwt.services");

/* -------------------------------------------------------------
   INSPECTION RELEASE NOTE ROUTES
-------------------------------------------------------------- */

router.post(
  "/submitIRN",
  verifyAccessToken,
  ...docUpload(["PDF", "ZIP"]).single("file"),
  inspectionReleaseNoteController.inspectionReleaseNote
);

router.get(
  "/list",
  verifyAccessToken,
  inspectionReleaseNoteController.list
);

// Design department officers the vendor can pick for dispatch clearance
router.get("/designOfficers", verifyAccessToken, inspectionReleaseNoteController.designOfficers);

module.exports = router;
