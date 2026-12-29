/**
 * Upload middleware for the PO document screens (Drawing, ILMS, Inspection, Dispatch Clearance, Shipping).
 * Only the extensions allowed for the screen are accepted, Word / Excel files never are, and every saved
 * file must carry the signature of its extension (a renamed .docx is refused).
 */
const fs = require("fs");
const { Buffer } = require("buffer");
const path = require("path");
const multer = require("multer");
const unzipper = require("unzipper");
const { fileStore } = require("./fileUpload");
const { resSend } = require("./resSend");

const FILE_GROUPS = {
  PDF: [".pdf"],
  ZIP: [".zip"],
  CAD: [".dwg", ".dxf"],
  MODEL_3D: [".stp", ".step", ".igs", ".iges"],
};
const OFFICE_EXT = [".doc", ".docx", ".docm", ".dot", ".dotx", ".rtf", ".odt", ".xls", ".xlsx", ".xlsm", ".xlsb", ".xlt", ".xltx", ".csv", ".ods"];
// files a ZIP may carry
const ZIP_INNER_EXT = [".pdf", ".png", ".jpg", ".jpeg", ...FILE_GROUPS.CAD, ...FILE_GROUPS.MODEL_3D];
const ZIP_MAX_EXTRACTED = 100 * 1024 * 1024;

const extOf = (name) => path.extname(name || "").toLowerCase();
const typeLabel = (exts) => exts.map((e) => e.slice(1).toUpperCase()).join(", ");

const readHead = (filePath, bytes = 4096) => {
  const fd = fs.openSync(filePath, "r");
  try {
    const buf = Buffer.alloc(bytes);
    const n = fs.readSync(fd, buf, 0, bytes, 0);
    return buf.subarray(0, n);
  } finally {
    fs.closeSync(fd);
  }
};

const zipIsSafe = async (filePath) => {
  try {
    const dir = await unzipper.Open.file(filePath);
    let total = 0;
    for (const entry of dir.files) {
      if (entry.type === "Directory") continue;
      if (entry.path.includes("..") || !ZIP_INNER_EXT.includes(extOf(entry.path))) return false;
      total += entry.uncompressedSize;
      if (total > ZIP_MAX_EXTRACTED) return false;
    }
    return true;
  } catch {
    return false;
  }
};

/** true when the content of the saved file matches its extension */
const signatureMatches = async (filePath, ext) => {
  const head = readHead(filePath);
  const text = head.toString("latin1");
  switch (ext) {
    case ".pdf":
      return text.startsWith("%PDF-");
    case ".zip":
      return text.startsWith("PK\x03\x04") && (await zipIsSafe(filePath));
    case ".dwg":
      return /^AC\d{4}/.test(text) || /^AC\d\.\d\d/.test(text);
    case ".dxf":
      return text.startsWith("AutoCAD Binary DXF") || /^\s*0\s*\r?\n\s*SECTION/.test(text) || /^\s*999\s*\r?\n/.test(text);
    case ".stp":
    case ".step":
      return text.includes("ISO-10303-21");
    case ".igs":
    case ".iges": {
      // fixed 80 column records, column 73 of the first record is the section letter
      const first = text.split(/\r?\n/)[0] || "";
      return first.length >= 73 && ["S", "F", "C"].includes(first[72]);
    }
    default:
      return false;
  }
};

const removeFiles = (files) => files.forEach((f) => f?.path && fs.existsSync(f.path) && fs.unlinkSync(f.path));

/**
 * @param {string[]} groups keys of FILE_GROUPS allowed on the screen
 * @returns {{ single: Function, array: Function, fields: Function }} multer-like helpers that also verify the saved files
 */
const docUpload = (groups) => {
  const allowed = groups.flatMap((g) => FILE_GROUPS[g]);
  const uploader = multer({
    storage: fileStore,
    limits: { fileSize: 100 * 1000 * 1000 },
    fileFilter: (req, file, cb) => {
      const ext = extOf(file.originalname);
      if (OFFICE_EXT.includes(ext)) req.uploadError = "Word and Excel files are not allowed.";
      else if (!allowed.includes(ext)) req.uploadError = `Only ${typeLabel(allowed)} files are allowed.`;
      cb(null, !req.uploadError);
    },
  });

  const verify = async (req, res, next) => {
    const files = req.files ? (Array.isArray(req.files) ? req.files : Object.values(req.files).flat()) : req.file ? [req.file] : [];
    if (req.uploadError) {
      removeFiles(files);
      return resSend(res, false, 400, req.uploadError, null, null);
    }
    for (const file of files) {
      if (!(await signatureMatches(file.path, extOf(file.originalname)))) {
        removeFiles(files);
        return resSend(res, false, 400, `${file.originalname}: the file content does not match its type or the file is not allowed.`, null, null);
      }
    }
    next();
  };

  const wrap = (mw) => [
    (req, res, next) =>
      mw(req, res, (err) => (err ? resSend(res, false, 400, err.message || "File upload failed.", null, null) : next())),
    verify,
  ];
  return {
    single: (field) => wrap(uploader.single(field)),
    array: (field, max) => wrap(uploader.array(field, max)),
    // one file per named field
    fields: (names) => wrap(uploader.fields(names.map((name) => ({ name, maxCount: 1 })))),
  };
};

module.exports = { docUpload, signatureMatches, FILE_GROUPS, extOf, typeLabel };
