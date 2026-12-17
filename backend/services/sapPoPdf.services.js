const fs = require("fs/promises");
const path = require("path");
const { LAN_SERVER } = require("../lib/constant");

const SAP_TIMEOUT_MS = 60000;

const DEFAULT_SAP_PO_PDF_URL =
  "http://10.100.2.45:50100/sap/opu/odata/sap/ZOVMS_PO_PRINT_SRV";

const getSapAuth = () => {
  const username = process.env.SAP_PO_AUTH_USERNAME || "OVMS1";
  const password = process.env.SAP_PO_AUTH_PASSWORD || "OVMS123";

  return `Basic ${Buffer.from(`${username}:${password}`).toString("base64")}`;
};

const isLanServer = () => process.env.SERVER_ENV === "LAN";

/**
 * Fetch PO PDF from SAP and save it locally.
 *
 * @param {string} poNo
 * @returns {Promise<object>}
 */
const syncPoPdfFromSap = async (poNo) => {
  if (!poNo || !String(poNo).trim()) {
    throw new Error("PO number is required.");
  }

  // if (!isLanServer()) {
  //   throw new Error(
  //     "SAP PO synchronization is available only on LAN server.",
  //   );
  // }

  poNo = String(poNo).trim();

  // SAP PO number validation
  if (!/^[A-Za-z0-9_-]{1,10}$/.test(poNo)) {
    throw new Error("Invalid PO number.");
  }

  const sapBaseUrl = DEFAULT_SAP_PO_PDF_URL;

  const encodedPoNo = encodeURIComponent(poNo.replace(/'/g, "''"));

  const sapUrl = `${sapBaseUrl}/PONumberSet(PONo='${encodedPoNo}')/$value`;
  console.log(11, sapUrl);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), SAP_TIMEOUT_MS);
  console.log(12);
  try {
        const response = await fetch(sapUrl, {
        method: "GET",
        headers: {
            Authorization: getSapAuth(),
            Accept: "application/pdf",
        },
        signal: controller.signal,
        });

        if (!response.ok) {
            const errorText = await response.text().catch(() => "");
            console.log(66,errorText)

        throw new Error(
            `SAP PO PDF request failed (${response.status}): ${
            errorText || response.statusText
            }`,
        );
        }
        console.log(13);

        // SAP returns PDF as binary data.
        const pdfBuffer = Buffer.from(await response.arrayBuffer());

        if (!pdfBuffer.length || pdfBuffer.subarray(0, 5).toString() !== "%PDF-") {
        throw new Error("SAP returned an invalid PDF document.");
        }

        // Local storage
        const uploadDir = path.resolve(process.cwd(), "uploads", "po");
        console.log(99, uploadDir);

        await fs.mkdir(uploadDir, { recursive: true });

        const fileName = `${poNo}.pdf`;
        const filePath = path.join(uploadDir, fileName);
        console.log(10, filePath);

        // Write temporary file first, then replace the old PDF.
        const tempPath = `${filePath}.${process.pid}.tmp`;
        console.log(62, tempPath);
        try {
        await fs.writeFile(tempPath, pdfBuffer);
        await fs.rename(tempPath, filePath);
        } catch (error) {
        await fs.unlink(tempPath).catch(() => {});
        throw error;
        }

        return {
        success: true,
        poNo,
        fileName,
        filePath,
        fileSize: pdfBuffer.length,
        message: "PO PDF synchronized successfully from SAP.",
        };
  } catch (error) {
        console.log(20);
      
    if (error.name === "AbortError") {
      throw new Error("SAP PO PDF request timed out.");
    }

    throw error;
  } finally {
    clearTimeout(timeout);
  }
};;

module.exports = {
  syncPoPdfFromSap,
  isLanServer,
};
