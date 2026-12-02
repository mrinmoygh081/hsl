const express = require("express");
const { verifyAccessToken } = require("../services/jwt.services");
const { dynamicallyUpload } = require("../lib/fileUpload");
const dispatchQrController = require("../controllers/poController/dispatchQrController");
const jriController = require("../controllers/poController/jriController");

/* -------------------------------------------------------------
   QR / BAR CODE RELEASE (To-Be 6.8) - mounted at /po/dispatchQr
-------------------------------------------------------------- */
const dispatchQrRoutes = express.Router();
dispatchQrRoutes.post("/qrSubmit", verifyAccessToken, dynamicallyUpload.single("file"), dispatchQrController.submit);
dispatchQrRoutes.get("/list", verifyAccessToken, dispatchQrController.list);
// Dealing Officer: Upload QR / Barcode or Reject
dispatchQrRoutes.post(
  "/review",
  verifyAccessToken,
  dynamicallyUpload.single("file"),
  dispatchQrController.review
);

/* -------------------------------------------------------------
   JRI INTIMATION (To-Be 6.10) - mounted at /po/jri
-------------------------------------------------------------- */
const jriRoutes = express.Router();
jriRoutes.post(
  "/jriSubmit",
  verifyAccessToken,
  dynamicallyUpload.fields([
    { name: "file", maxCount: 1 },
    { name: "supporting_file", maxCount: 1 },
  ]),
  jriController.submit
);
jriRoutes.get("/list", verifyAccessToken, jriController.list);

module.exports = { dispatchQrRoutes, jriRoutes };
