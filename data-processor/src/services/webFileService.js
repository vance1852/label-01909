/**
 * Web-based file service that replicates Electron's file API using browser APIs.
 * Used when running in Docker/browser environment (no window.electronAPI).
 */
import * as XLSX from "xlsx";

const SUPPORTED_EXTENSIONS = [".csv", ".xlsx", ".xls", ".xlsm", ".tsv"];
const MAX_FILE_SIZE = 100 * 1024 * 1024; // 100MB

/**
 * Validate a File object
 */
export function validateFile(file) {
  const errors = [];
  const ext = getExtension(file.name);

  if (!SUPPORTED_EXTENSIONS.includes(ext)) {
    errors.push({
      type: "FORMAT_ERROR",
      message: `Unsupported file format: ${ext}`,
    });
    return { valid: false, errors };
  }

  if (file.size > MAX_FILE_SIZE) {
    errors.push({
      type: "FILE_TOO_LARGE",
      message: `File size exceeds limit (100MB)`,
    });
    return { valid: false, errors };
  }

  return { valid: true };
}

/**
 * Get file info from a File object
 */
export function getFileInfo(file) {
  const ext = getExtension(file.name);
  return {
    name: file.name,
    path: file.name,
    size: file.size,
    ext,
    modifiedTime: new Date(file.lastModified),
  };
}

/**
 * Parse a file (CSV/TSV/Excel) in the browser
 */
export async function parseFile(file, options = {}, onProgress = null) {
  const ext = getExtension(file.name);
  if (onProgress) onProgress(0);

  const arrayBuffer = await readFileAsArrayBuffer(file, onProgress);

  if (ext === ".csv" || ext === ".tsv") {
    return parseCSV(arrayBuffer, ext === ".tsv" ? "\t" : ",", onProgress);
  }
  return parseExcel(arrayBuffer, options, onProgress);
}


/**
 * Export data as a downloadable file
 */
export function exportFile(data, options) {
  const {
    format = "xlsx",
    columns,
    delimiter = ",",
    fileName = "output",
  } = options;

  const cleanData = data.map((row) => {
    const clean = {};
    columns.forEach((col) => {
      clean[col] = row[col];
    });
    return clean;
  });

  if (format === "csv" || format === "tsv") {
    const sep = format === "tsv" ? "\t" : delimiter;
    const header = columns.join(sep);
    const rows = cleanData.map((row) =>
      columns
        .map((col) => {
          const val = row[col] === null || row[col] === undefined ? "" : String(row[col]);
          // Escape fields containing separator, quotes, or newlines
          if (val.includes(sep) || val.includes('"') || val.includes("\n")) {
            return '"' + val.replace(/"/g, '""') + '"';
          }
          return val;
        })
        .join(sep)
    );
    const content = [header, ...rows].join("\n");
    downloadBlob(
      new Blob(["\uFEFF" + content], { type: "text/csv;charset=utf-8;" }),
      fileName
    );
  } else {
    const worksheet = XLSX.utils.json_to_sheet(cleanData, { header: columns });
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Sheet1");
    const wbout = XLSX.write(workbook, { bookType: format, type: "array" });
    downloadBlob(
      new Blob([wbout], { type: "application/octet-stream" }),
      fileName
    );
  }

  return { success: true, filePath: fileName };
}

// --- Internal helpers ---

function getExtension(filename) {
  const idx = filename.lastIndexOf(".");
  return idx >= 0 ? filename.substring(idx).toLowerCase() : "";
}

function readFileAsArrayBuffer(file, onProgress) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onprogress = (e) => {
      if (e.lengthComputable && onProgress) {
        onProgress(Math.min(Math.floor((e.loaded / e.total) * 50), 49));
      }
    };
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.readAsArrayBuffer(file);
  });
}

function parseCSV(arrayBuffer, delimiter, onProgress) {
  if (onProgress) onProgress(50);

  // Try UTF-8 first, fall back to reading as latin1 if garbled
  let text;
  const uint8 = new Uint8Array(arrayBuffer);
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(uint8);
  } catch {
    text = new TextDecoder("gbk").decode(uint8);
  }

  // Use SheetJS to parse CSV reliably (handles quoted fields, newlines in fields, etc.)
  const workbook = XLSX.read(text, { type: "string", FS: delimiter });
  const sheetName = workbook.SheetNames[0];
  const data = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], {
    defval: null,
    raw: false,
  });

  data.forEach((row, idx) => {
    row.__rowIndex = idx + 1;
  });

  const columns =
    data.length > 0
      ? Object.keys(data[0]).filter((k) => k !== "__rowIndex")
      : [];

  if (onProgress) onProgress(100);
  return { data, columns };
}

function parseExcel(arrayBuffer, options, onProgress) {
  if (onProgress) onProgress(50);

  const workbook = XLSX.read(arrayBuffer, {
    type: "array",
    cellDates: true,
    cellNF: true,
    cellStyles: true,
  });

  if (onProgress) onProgress(70);

  const sheetName = options.sheetName || workbook.SheetNames[0];
  const worksheet = workbook.Sheets[sheetName];
  const data = XLSX.utils.sheet_to_json(worksheet, {
    defval: null,
    raw: false,
  });

  if (onProgress) onProgress(90);

  data.forEach((row, idx) => {
    row.__rowIndex = idx + 1;
  });

  const columns =
    data.length > 0
      ? Object.keys(data[0]).filter((k) => k !== "__rowIndex")
      : [];

  if (onProgress) onProgress(100);
  return { data, columns };
}

function downloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
