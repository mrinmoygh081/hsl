const express = require("express");
const multer = require("multer");
const router = express.Router();
const downloadController = require("../controllers/poController/poDownloadController");
const { verifyAccessToken } = require("../services/jwt.services");

const paymentAdviceUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (req, file, callback) => {
    const isPdf = file.mimetype === "application/pdf" &&
      file.originalname.toLowerCase().endsWith(".pdf");
    callback(isPdf ? null : new Error("Only PDF payment advice files are supported."), isPdf);
  },
});

/* -------------------------------------------------------------
   PO DOWNLOAD ROUTES
-------------------------------------------------------------- */

router.get(
  "/tnc",
  verifyAccessToken,
  downloadController.tncdownload
);

router.get(
  "/latestDocFile",
  verifyAccessToken,
  downloadController.downloadLatest
);

router.get("/syncLatestPo", verifyAccessToken, downloadController.syncLatestPo);

router.get(
  "/getPoFileList",
  verifyAccessToken,
  downloadController.getPoFileList
);

router.post(
  "/paymentAdvice",
  verifyAccessToken,
  downloadController.getPaymentAdvliceList
);

router.post(
  "/paymentAdvices",
  verifyAccessToken,
  downloadController.getPaymentAdvController
);

router.post(
  "/paymentAdvices/upload",
  verifyAccessToken,
  paymentAdviceUpload.single("file"),
  downloadController.uploadPaymentAdvice,
);

module.exports = router;
