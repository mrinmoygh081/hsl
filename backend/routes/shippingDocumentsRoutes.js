const express = require("express");
const router = express.Router();
const controllers = require("../controllers/poController/shippingDocumentsController");
const { docUpload } = require("../lib/docUpload");
const { verifyAccessToken } = require("../services/jwt.services");

/* -------------------------------------------------------------
   SHIPPING DOCUMENTS ROUTES
-------------------------------------------------------------- */

router.post(
  "/sdoc",
  verifyAccessToken,
  ...docUpload(["PDF", "ZIP"]).array("file", 20),
  controllers.shippingDocuments
);

router.get(
  "/list",
  verifyAccessToken,
  controllers.List
);

router.get(
  "/dashboard",
  verifyAccessToken,
  controllers.dashboard
);

module.exports = router;
