const router = require("express").Router();
const controller = require("../../controllers/sapController/wccController");

/* -------------------------------------------------------------
   SAP WCC ROUTES
-------------------------------------------------------------- */

// SAP pushes ZMM_WCC lines here: insert, or update by WCCID + EBLEN + ITEMID
router.post("/", controller.wccInsertUpdate);

module.exports = router;
