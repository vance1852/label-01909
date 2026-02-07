const fs = require("fs-extra");
const path = require("path");
const XLSX = require("xlsx");
const csv = require("csv-parser");
const { stringify } = require("csv-stringify/sync");
const dayjs = require("dayjs");

const SUPPORTED_FORMATS = {
  ".csv": { name: "CSV", mime: "text/csv" },
  ".xlsx": {
    name: "Excel",
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  },
  ".xls": { name: "Excel (Legacy)", mime: "application/vnd.ms-excel" },
  ".tsv": { name: "TSV", mime: "text/tab-separated-values" },
};

const MAX_FILE_SIZE = 100 * 1024 * 1024; // 100MB

class FileService {
  static getSupportedFormats() {
    return SUPPORTED_FORMATS;
  }

  static validateFile(filePath) {
    const ext = path.extname(filePath).toLowerCase();
    const errors = [];

    // 检查格式
    if (!SUPPORTED_FORMATS[ext]) {
      errors.push({
        type: "FORMAT_ERROR",
        message: `Unsupported file format: ${ext}`,
        supportedFormats: Object.keys(SUPPORTED_FORMATS),
      });
      return { valid: false, errors };
    }

    // 检查文件是否存在
    if (!fs.existsSync(filePath)) {
      errors.push({
        type: "FILE_NOT_FOUND",
        message: "File does not exist",
      });
      return { valid: false, errors };
    }

    // 检查文件大小
    const stats = fs.statSync(filePath);
    if (stats.size > MAX_FILE_SIZE) {
      errors.push({
        type: "FILE_TOO_LARGE",
        message: `File size exceeds limit (${MAX_FILE_SIZE / 1024 / 1024}MB)`,
        fileSize: stats.size,
        maxSize: MAX_FILE_SIZE,
      });
      return { valid: false, errors };
    }

    // 检查文件权限
    try {
      fs.accessSync(filePath, fs.constants.R_OK);
    } catch {
      errors.push({
        type: "PERMISSION_DENIED",
        message: "Cannot read file: permission denied",
      });
      return { valid: false, errors };
    }

    return {
      valid: true,
      fileInfo: {
        name: path.basename(filePath),
        ext,
        size: stats.size,
        format: SUPPORTED_FORMATS[ext],
      },
    };
  }

  static async parseFile(filePath, options = {}) {
    const ext = path.extname(filePath).toLowerCase();

    switch (ext) {
      case ".csv":
        return this.parseCSV(filePath, { delimiter: "," });
      case ".tsv":
        return this.parseCSV(filePath, { delimiter: "\t" });
      case ".xlsx":
      case ".xls":
        return this.parseExcel(filePath, options);
      default:
        throw new Error(`Unsupported format: ${ext}`);
    }
  }

  static parseCSV(filePath, options = {}) {
    return new Promise((resolve, reject) => {
      const results = [];
      const columns = [];
      let isFirstRow = true;

      // 尝试检测编码
      const buffer = fs.readFileSync(filePath);
      let content = buffer.toString("utf-8");

      // 简单的编码检测和修复
      if (content.includes("�")) {
        // 尝试 GBK 编码
        try {
          const iconv = require("iconv-lite");
          content = iconv.decode(buffer, "gbk");
        } catch {
          // 保持 UTF-8
        }
      }

      const lines = content.split(/\r?\n/);
      const delimiter = options.delimiter || ",";

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (!line.trim()) continue;

        const values = this.parseCSVLine(line, delimiter);

        if (isFirstRow) {
          columns.push(...values);
          isFirstRow = false;
        } else {
          const row = {};
          values.forEach((val, idx) => {
            row[columns[idx] || `Column${idx + 1}`] = val;
          });
          row.__rowIndex = i;
          results.push(row);
        }
      }

      resolve({ data: results, columns });
    });
  }

  static parseCSVLine(line, delimiter) {
    const values = [];
    let current = "";
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
      const char = line[i];

      if (char === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (char === delimiter && !inQuotes) {
        values.push(current.trim());
        current = "";
      } else {
        current += char;
      }
    }

    values.push(current.trim());
    return values;
  }

  static async parseExcel(filePath, options = {}) {
    const workbook = XLSX.readFile(filePath, {
      cellStyles: true,
      cellFormula: true,
    });

    const sheetName = options.sheetName || workbook.SheetNames[0];
    const worksheet = workbook.Sheets[sheetName];

    const data = XLSX.utils.sheet_to_json(worksheet, {
      defval: null,
      raw: false,
    });

    // 添加行索引
    data.forEach((row, idx) => {
      row.__rowIndex = idx + 1;
    });

    const columns =
      data.length > 0
        ? Object.keys(data[0]).filter((k) => k !== "__rowIndex")
        : [];

    return {
      data,
      columns,
      sheets: workbook.SheetNames,
      workbook, // 保留原始 workbook 用于保持格式
    };
  }

  static async exportFile(data, options) {
    const {
      format = "xlsx",
      filePath,
      columns,
      delimiter = ",",
      originalWorkbook = null,
    } = options;

    const timestamp = dayjs().format("YYYYMMDD_HHmmss");
    const baseName = path.parse(filePath).name;
    const outputName = `${baseName}_supplemented_${timestamp}.${format}`;
    const outputPath = path.join(path.dirname(filePath), outputName);

    switch (format) {
      case "csv":
        await this.exportCSV(data, outputPath, columns, delimiter);
        break;
      case "tsv":
        await this.exportCSV(data, outputPath, columns, "\t");
        break;
      case "xlsx":
      case "xls":
        await this.exportExcel(data, outputPath, columns, originalWorkbook);
        break;
      default:
        throw new Error(`Unsupported export format: ${format}`);
    }

    return outputPath;
  }

  static async exportCSV(data, outputPath, columns, delimiter) {
    // 移除内部字段
    const cleanData = data.map((row) => {
      const clean = {};
      columns.forEach((col) => {
        clean[col] = row[col];
      });
      return clean;
    });

    const output = stringify(cleanData, {
      header: true,
      columns,
      delimiter,
    });

    await fs.writeFile(outputPath, output, "utf-8");
  }

  static async exportExcel(data, outputPath, columns, originalWorkbook) {
    let workbook;

    if (originalWorkbook) {
      workbook = originalWorkbook;
      const sheetName = workbook.SheetNames[0];
      const newSheet = XLSX.utils.json_to_sheet(data, { header: columns });
      workbook.Sheets[sheetName] = newSheet;
    } else {
      workbook = XLSX.utils.book_new();
      const worksheet = XLSX.utils.json_to_sheet(data, { header: columns });
      XLSX.utils.book_append_sheet(workbook, worksheet, "Sheet1");
    }

    XLSX.writeFile(workbook, outputPath);
  }
}

module.exports = { FileService };
