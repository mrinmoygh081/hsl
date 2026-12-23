const express = require("express");
const router = express.Router();
const { inspectionStatusSubmit, inspectionStatusList } = require("../controllers/poController/inspectionCallLetterController");
const { verifyAccessToken } = require("../services/jwt.services");
const { docUpload } = require("../lib/docUpload");

/* -------------------------------------------------------------
   INSPECTION STATUS ROUTES (class inspection / FAT visit reports)
-------------------------------------------------------------- */

router.post("/inspStatus", verifyAccessToken, ...docUpload(["PDF", "ZIP"]).single("file"), inspectionStatusSubmit);

router.get("/list", verifyAccessToken, inspectionStatusList);

module.exports = router;
