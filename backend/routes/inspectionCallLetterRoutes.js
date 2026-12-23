const express = require("express");
const router = express.Router();
const inspCallLetterController = require("../controllers/poController/inspectionCallLetterController");
const { verifyAccessToken } = require("../services/jwt.services");
const { docUpload } = require("../lib/docUpload");

/* -------------------------------------------------------------
   INSPECTION CALL LETTER ROUTES
-------------------------------------------------------------- */

router.post(
  "/insp",
  verifyAccessToken,
  ...docUpload(["PDF", "ZIP"]).single("file"),
  inspCallLetterController.inspectionCallLetter
);

router.get(
  "/list",
  verifyAccessToken,
  inspCallLetterController.List
);

router.get(
  "/clearance",
  verifyAccessToken,
  inspCallLetterController.dispatchClearance
);

module.exports = router;
