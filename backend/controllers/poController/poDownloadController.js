/* eslint-disable no-undef */
const { resSend } = require("../../lib/resSend");
const { query, getQuery, withTransaction, poolQuery } = require("../../config/pgDbConfig");
const path = require("path");
const fs = require("fs").promises;
const { FINANCE, DO } = require("../../lib/depertmentMaster");
const { USER_TYPE_VENDOR } = require("../../lib/constant");
const { POfileFilter, POfileFilterOrderBy, paymentAdviceFiles } = require("../../lib/fetchFileDirectory");
const Message = require("../../utils/messages");
const QueryBuilder = require("../../utils/QueryBuilder");
const { EKKO } = require("../../lib/tableName");
const { syncPoPdfFromSap } = require("../../services/sapPoPdf.services");

const tncdownload = async (req, res) => {
  try {
    const { purchesing_doc_no } = req.query;
    if (!purchesing_doc_no) {
      return resSend(res, false, 200, "You dont have access", null, null);
    }

    const q = `SELECT file_name, file_path, file_type, purchasing_doc_no FROM tnc_minutes WHERE purchasing_doc_no = $1 order by id desc`;
    const result = await getQuery({ query: q, values: [purchesing_doc_no] });

    if (result.length) {
      const response = [{ ...result[0], full_file_path: result[0]?.file_path }];
      resSend(res, true, 200, "File fetched successfully", response, null);
    } else {
      resSend(res, true, 200, "No file found", [], null);
    }
  } catch (error) {
    console.error("tnc error", error);
    resSend(res, false, 500, "INTERNL SERVER ERROR", error, null);
  }
};

const syncLatestPo = async (req, res) => {
  console.log(123456);
  // try {
  //   if (!req.query.poNo) {
  //     return resSend(res, false, 400, "Please send PO number", null, null);
  //   }
  //   let file = {};
  //   try {
  //     file = await POfileFilter(req.query.poNo);

  //     if (file.success && file?.data?.length) {
  //       const fileName = file.data[0];

  //       const directoryPath = path.join(
  //         __dirname,
  //         "..",
  //         "..",
  //         "uploads",
  //         "po",
  //         `${file}`,
  //       );
  //       const file_path = path.join("uploads", "po", `${file}`);
  //       const response = [
  //         { full_file_path: directoryPath, file_name: fileName, file_path },
  //       ];

  //       if (!fileName) {
  //         return resSend(res, false, 404, "file not found", err, null);
  //       }
  //       resSend(res, true, 200, "File fetched successfully", response, null);
  //     } else {
  //       resSend(res, true, 200, file.msg, file.data, null);
  //     }
  //   } catch (error) {
  //     console.error("[error]", error);
  //     return resSend(res, false, 500, "GET FILE ERROR", null, null);
  //   }
  // } catch (error) {
  //   console.error("[error]", error);
  //   return resSend(res, false, 500, "INTERNL SERVER ERROR", null, null);
  // }

  try {
    const { po } = req.query;

    console.log(5, po);

    if (!po) {
      return resSend(res, false, 400, "Please provide PO number.", null, null);
    }

    if (!process.env.SERVER_ENV === "LAN") {
      return resSend(
        res,
        false,
        200,
        "SAP synchronization skipped. Existing behavior will continue.",
        null,
        null,
      );
    }

    console.log(556);
    const result = await syncPoPdfFromSap(po);

    return resSend(
      res,
      true,
      200,
      result.message,
      {
        po: result.po,
        fileName: result.fileName,
        filePath: result.filePath,
        fileSize: result.fileSize,
      },
      null,
    );
  } catch (error) {
    console.error("[SAP PO PDF SYNC ERROR]", error);

    return resSend(
      res,
      false,
      500,
      error.message || "Unable to synchronize PO PDF from SAP.",
      null,
      null,
    );
  }
};

// ============

// const {
//   syncPoPdfFromSap,
//   isLanServer,
// } = require("../services/sapPoPdf.services");

// const syncPoPdf = async (req, res) => {
//   try {
//     const { poNo } = req.body;

//     if (!poNo) {
//       return resSend(
//         res,
//         false,
//         400,
//         "Please provide PO number.",
//         null,
//         null
//       );
//     }

//     if (!isLanServer()) {
//       return resSend(
//         res,
//         false,
//         200,
//         "SAP synchronization skipped. Existing behavior will continue.",
//         null,
//         null
//       );
//     }

//     const result = await syncPoPdfFromSap(poNo);

//     return resSend(
//       res,
//       true,
//       200,
//       result.message,
//       {
//         poNo: result.poNo,
//         fileName: result.fileName,
//         filePath: result.filePath,
//         fileSize: result.fileSize,
//       },
//       null
//     );
//   } catch (error) {
//     console.error("[SAP PO PDF SYNC ERROR]", error);

//     return resSend(
//       res,
//       false,
//       500,
//       error.message || "Unable to synchronize PO PDF from SAP.",
//       null,
//       null
//     );
//   }
// };

// module.exports = {
//   syncPoPdf,
// };

// ============

const downloadLatest = async (req, res) => {
  try {
    if (!req.query.poNo) {
      return resSend(res, false, 400, "Please send PO number", null, null);
    }
    let file = {};
    try {
      file = await POfileFilter(req.query.poNo);

      if (file.success && file?.data?.length) {
        const fileName = file.data[0];

        const directoryPath = path.join(
          __dirname,
          "..",
          "..",
          "uploads",
          "po",
          `${file}`,
        );
        const file_path = path.join("uploads", "po", `${file}`);
        const response = [
          { full_file_path: directoryPath, file_name: fileName, file_path },
        ];

        if (!fileName) {
          return resSend(res, false, 404, "file not found", err, null);
        }
        resSend(res, true, 200, "File fetched successfully", response, null);
      } else {
        resSend(res, true, 200, file.msg, file.data, null);
      }
    } catch (error) {
      console.error("[error]", error);
      return resSend(res, false, 500, "GET FILE ERROR", null, null);
    }
  } catch (error) {
    console.error("[error]", error);
    return resSend(res, false, 500, "INTERNL SERVER ERROR", null, null);
  }
};

const getPoFileList = async (req, res) => {
  try {
    if (!req.query.poNo) {
      return resSend(res, false, 400, "Please send PO number", null, null);
    }
    let files;
    try {
      files = await POfileFilterOrderBy(req.query.poNo);

      if (files.success && files?.data?.length) {
        const resustFiles = files.data.map((file) => {
          const directoryPath = path.join(
            __dirname,
            "..",
            "..",
            "uploads",
            "po",
            `${file}`,
          );
          const file_path = path.join("uploads", "po", `${file}`);
          let fileInfo = {};
          fileInfo.FullFilePath = directoryPath;
          fileInfo.filePath = file_path;
          fileInfo.fileName = file;

          return fileInfo;
        });

        resSend(res, true, 200, "File fetched successfully", resustFiles, null);
      } else {
        resSend(res, true, 200, files.msg, files.data, null);
      }
    } catch (error) {
      return resSend(res, false, 500, "GET FILE ERROR", error, null);
    }
  } catch (error) {
    console.error("download po api error", error);
    return resSend(res, false, 500, "INTERNL SERVER ERROR", null, null);
  }
};

const getPaymentAdvliceList = async (req, res) => {
  try {
    const payload = req.body;

    let files;
    try {
      files = await paymentAdviceFiles(req.query.poNo);

      if (files.success && files?.data?.length) {
        const queryValues = files?.data?.map((el) => el.split("_")[0]);
        const placeholders = queryValues
          .map((_, index) => `$${index + 1}`)
          .join(",");

        let paymentAdviceQuery = `SELECT  
													bldat AS "docuentDate", 
													lifnr AS "vendor_code",
													vblnr AS "documentNo"
														FROM zfi_pymt_advce_data_final 
															WHERE 1 = 1 AND vblnr in ( ${placeholders} )`;

        if (payload.poNo) {
          const result = await getQuery({
            query: `SELECT lifnr AS vendor_code FROM ekko WHERE ebeln = $1`,
            values: [payload.poNo],
          });

          paymentAdviceQuery = paymentAdviceQuery.concat(" AND lifnr = $2");
          queryValues.push(result[0].vendor_code);
        }
        const result = await getQuery({
          query: paymentAdviceQuery,
          values: queryValues,
        });

        const resustFiles = result.map((ele) => {
          const realFileName = files?.data?.find((el) =>
            el.includes(ele.documentNo),
          );

          const directoryPath = path.join(
            __dirname,
            "..",
            "..",
            "uploads",
            "paymentadvice",
            `${realFileName}`,
          );
          const file_path = path.join(
            "uploads",
            "paymentadvice",
            `${realFileName}`,
          );

          return {
            ...ele,
            fullFilePath: directoryPath,
            filePath: file_path,
            fileName: realFileName,
          };
        });

        resSend(
          res,
          true,
          200,
          Message.FILE_FETCH_SUCCESSFULLY,
          { resustFiles },
          null,
        );
      } else {
        resSend(res, true, 200, files.msg, files.data, null);
      }
    } catch (error) {
      console.error("[error]", error);
      return resSend(res, false, 500, Message.FILE_FETCH_ERROR, null, null);
    }
  } catch (error) {
    console.error("[error]", error);
    resSend(res, false, 500, Message.SERVER_ERROR, null, null);
  }
};

const getPaymentAdvController = async (req, res) => {
  try {
    const { purchasing_doc_no } = req.query;

    if (!purchasing_doc_no) {
      return resSend(res, false, 200, "You dont have access", null, null);
    }

    const [po] = await getQuery({
      query: "SELECT lifnr, ernam FROM ekko WHERE ebeln = $1",
      values: [purchasing_doc_no],
    });
    const tokenData = req.tokenData || {};
    const isVendor =
      Number(tokenData.user_type) === USER_TYPE_VENDOR &&
      String(po?.lifnr) === String(tokenData.vendor_code);
    const isFinance = Number(tokenData.department_id) === Number(FINANCE);
    const isPoDo =
      Number(tokenData.department_id) === Number(DO) &&
      String(po?.ernam) === String(tokenData.vendor_code);

    if (!po || (!isVendor && !isFinance && !isPoDo)) {
      return resSend(
        res,
        false,
        403,
        "You are not authorized to view payment advice for this PO.",
        null,
        null,
      );
    }

    const q = `SELECT distinct(btn_num) FROM btn_list WHERE purchasing_doc_no = $1`;
    const { rows } = await query({ query: q, values: [purchasing_doc_no] });

    let result = [];

    for (let item of rows) {
      let payload = {
        ...item,
      };
      const folderName = item.btn_num.substring(0, 8);
      const diskPath = path.join(
        __dirname,
        "..",
        "..",
        "uploads",
        "paymentadvice",
        folderName,
        `${item.btn_num}.pdf`,
      );
      payload.file_path = (await checkPdfFile(diskPath))
        ? `/uploads/paymentadvice/${folderName}/${item.btn_num}.pdf`
        : null;
      payload.can_upload = isPoDo;

      result.push(payload);
    }

    if (result.length) {
      resSend(res, true, 200, "File fetched successfully", result, null);
    } else {
      resSend(res, true, 200, "No file found", [], null);
    }
  } catch (error) {
    console.error("[error]", error);
    resSend(res, false, 500, "INTERNL SERVER ERROR", null, null);
  }
};

const uploadPaymentAdvice = async (req, res) => {
  try {
    const { purchasing_doc_no, btn_num } = req.body || {};
    const tokenData = req.tokenData || {};

    if (!req.file) {
      return resSend(
        res,
        false,
        400,
        "Please select a PDF payment advice file.",
        null,
        null,
      );
    }
    if (!purchasing_doc_no || !btn_num) {
      return resSend(
        res,
        false,
        400,
        "Purchasing document number and BTN number are required.",
        null,
        null,
      );
    }
    if (
      Number(tokenData.department_id) !== Number(DO) ||
      Number(tokenData.user_type) === USER_TYPE_VENDOR
    ) {
      return resSend(
        res,
        false,
        403,
        "Only the PO Dealing Officer can upload payment advice.",
        null,
        null,
      );
    }

    const [po] = await getQuery({
      query: "SELECT ebeln, ernam FROM ekko WHERE ebeln = $1",
      values: [purchasing_doc_no],
    });
    if (!po || String(po.ernam) !== String(tokenData.vendor_code)) {
      return resSend(
        res,
        false,
        403,
        "Only the Dealing Officer of this PO can upload payment advice.",
        null,
        null,
      );
    }

    const [btn] = await getQuery({
      query:
        "SELECT btn_num FROM btn_list WHERE purchasing_doc_no = $1 AND btn_num = $2 LIMIT 1",
      values: [purchasing_doc_no, btn_num],
    });
    if (!btn) {
      return resSend(
        res,
        false,
        400,
        "BTN does not belong to this purchasing document.",
        null,
        null,
      );
    }

    const safeBtnNum = String(btn.btn_num);
    const folderName = safeBtnNum.substring(0, 8);
    const directory = path.join(
      __dirname,
      "..",
      "..",
      "uploads",
      "paymentadvice",
      folderName,
    );
    await fs.mkdir(directory, { recursive: true });
    await fs.writeFile(
      path.join(directory, `${safeBtnNum}.pdf`),
      req.file.buffer,
    );

    return resSend(
      res,
      true,
      200,
      "Payment advice uploaded successfully.",
      {
        btn_num: safeBtnNum,
        file_path: `/uploads/paymentadvice/${folderName}/${safeBtnNum}.pdf`,
      },
      null,
    );
  } catch (error) {
    console.error("uploadPaymentAdvice error:", error);
    return resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, null, null);
  }
};

async function checkPdfFile(filePath) {
  try {
    await fs.access(filePath, fs.constants.F_OK);
    return filePath;
    // eslint-disable-next-line no-unused-vars
  } catch (err) {
    return null;
  }
}
const poListDownload = async (req, res) => {
  try {
    await withTransaction(async (client) => {
      let pageNo = parseInt(req.query.pageNo);
      let pageSize = parseInt(req.query.pageSize);

      const qb = new QueryBuilder(EKKO);

      qb.select(["*"]);

      if (pageNo && pageSize) {
        qb.paginate(pageNo, pageSize);
      }

      const baseQuery = qb.toJSON();

      const result = await poolQuery({
        client,
        query: baseQuery.sql,
        values: baseQuery.params,
      });

      resSend(
        res,
        true,
        200,
        Message.DATA_FETCH_SUCCESSFULL,
        result,
        "",
        pageSize,
        pageNo,
      );
    });
  } catch (error) {
    console.error("[ERROR] PO LIST Download API", error.message, error.stack);
    resSend(res, false, 500, Message.SOMTHING_WENT_WRONG, null, null);
  }
};

module.exports = {
  // download,
  tncdownload,
  downloadLatest,
  getPoFileList,
  getPaymentAdvliceList,
  getPaymentAdvController,
  uploadPaymentAdvice,
  syncLatestPo,
};
