const fs = require("fs-extra");
const path = require("path");
const XLSX = require("xlsx");
const dayjs = require("dayjs");
const csvParser = require("csv-parser");
const iconv = require("iconv-lite");

const SUPPORTED_FORMATS = {
  ".csv": { name: "CSV", mime: "text/csv" },
  ".xlsx": {
    name: "Excel",
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  },
  ".xlsm": {
    name: "Excel (Macro-enabled)",
    mime: "application/vnd.ms-excel.sheet.macroEnabled.12",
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

    if (!SUPPORTED_FORMATS[ext]) {
      errors.push({
        type: "FORMAT_ERROR",
        message: `Unsupported file format: ${ext}`,
        supportedFormats: Object.keys(SUPPORTED_FORMATS),
      });
      return { valid: false, errors };
    }

    if (!fs.existsSync(filePath)) {
      errors.push({
        type: "FILE_NOT_FOUND",
        message: "File does not exist",
      });
      return { valid: false, errors };
    }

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

  /**
   * 带进度回调的文件解析
   * @param {string} filePath
   * @param {object} options
   * @param {function} onProgress - 进度回调 (percent: number)
   */
  static async parseFile(filePath, options = {}, onProgress = null) {
    const ext = path.extname(filePath).toLowerCase();
    const stats = fs.statSync(filePath);
    const fileSize = stats.size;

    // 报告开始
    if (onProgress) onProgress(0);

    switch (ext) {
      case ".csv":
        return this.parseCSVWithProgress(
          filePath,
          { delimiter: "," },
          fileSize,
          onProgress,
        );
      case ".tsv":
        return this.parseCSVWithProgress(
          filePath,
          { delimiter: "\t" },
          fileSize,
          onProgress,
        );
      case ".xlsx":
      case ".xlsm":
      case ".xls":
        return this.parseExcelWithProgress(
          filePath,
          options,
          fileSize,
          onProgress,
        );
      default:
        throw new Error(`Unsupported format: ${ext}`);
    }
  }

  /**
   * 使用 csv-parser 库解析 CSV/TSV 文件（支持复杂情况如字段内换行符）
   */
  static async parseCSVWithProgress(
    filePath,
    options = {},
    fileSize,
    onProgress,
  ) {
    return new Promise((resolve, reject) => {
      const results = [];
      let columns = [];
      let bytesRead = 0;
      let lastReportedPercent = 0;
      let rowIndex = 0;

      const delimiter = options.delimiter || ",";

      // 检测文件编码
      const buffer = fs.readFileSync(filePath);
      let encoding = "utf-8";

      // 简单的编码检测：如果 UTF-8 解码出现乱码，尝试 GBK
      const utf8Content = buffer.toString("utf-8");
      if (utf8Content.includes("�")) {
        encoding = "gbk";
      }

      // 创建读取流
      const readStream =
        encoding === "utf-8"
          ? fs.createReadStream(filePath)
          : fs.createReadStream(filePath).pipe(iconv.decodeStream(encoding));

      // 跟踪读取进度
      const rawStream = fs.createReadStream(filePath);
      rawStream.on("data", (chunk) => {
        bytesRead += chunk.length;
        const percent = Math.min(Math.floor((bytesRead / fileSize) * 100), 99);
        if (onProgress && percent > lastReportedPercent) {
          lastReportedPercent = percent;
          onProgress(percent);
        }
      });

      // 使用 csv-parser 解析
      const parser = csvParser({
        separator: delimiter,
        skipEmptyLines: true,
        relaxColumnCount: true,
      });

      parser.on("headers", (headers) => {
        columns = headers.map((h) => h.trim());
      });

      parser.on("data", (row) => {
        rowIndex++;
        // 清理键名中的空格
        const cleanRow = {};
        for (const [key, value] of Object.entries(row)) {
          cleanRow[key.trim()] = value;
        }
        cleanRow.__rowIndex = rowIndex;
        results.push(cleanRow);
      });

      parser.on("end", () => {
        if (onProgress) onProgress(100);
        resolve({ data: results, columns });
      });

      parser.on("error", (error) => {
        reject(error);
      });

      // 连接流
      if (encoding === "utf-8") {
        fs.createReadStream(filePath).pipe(parser);
      } else {
        fs.createReadStream(filePath)
          .pipe(iconv.decodeStream(encoding))
          .pipe(parser);
      }

      // 同时启动进度跟踪流
      rawStream.resume();
    });
  }

  static async parseExcelWithProgress(
    filePath,
    options = {},
    fileSize,
    onProgress,
  ) {
    // Excel 解析分阶段报告进度
    if (onProgress) onProgress(10); // 开始读取

    // 读取Excel文件，包含VBA宏支持
    const workbook = XLSX.readFile(filePath, {
      cellStyles: true,
      cellFormula: true,
      cellNF: true,
      cellDates: true,
      sheetStubs: true,
      bookVBA: true, // 保留VBA宏代码
    });

    if (onProgress) onProgress(50); // 读取完成

    const sheetName = options.sheetName || workbook.SheetNames[0];
    const worksheet = workbook.Sheets[sheetName];

    if (onProgress) onProgress(70); // 开始转换

    const data = XLSX.utils.sheet_to_json(worksheet, {
      defval: null,
      raw: false,
    });

    if (onProgress) onProgress(90); // 转换完成

    data.forEach((row, idx) => {
      row.__rowIndex = idx + 1;
    });

    const columns =
      data.length > 0
        ? Object.keys(data[0]).filter((k) => k !== "__rowIndex")
        : [];

    if (onProgress) onProgress(100);

    return {
      data,
      columns,
      sheets: workbook.SheetNames,
      workbook,
    };
  }

  /**
   * 导出文件 - 保持原始格式
   */
  static async exportFile(data, options) {
    const {
      format = "xlsx",
      filePath,
      columns,
      delimiter = ",",
      originalFilePath = null,
    } = options;

    // 直接使用用户选择的路径，不再强制添加时间戳
    const outputPath = filePath;

    switch (format) {
      case "csv":
        await this.exportCSV(data, outputPath, columns, delimiter);
        break;
      case "tsv":
        await this.exportCSV(data, outputPath, columns, "\t");
        break;
      case "xlsx":
      case "xlsm":
      case "xls":
        await this.exportExcelPreserveFormat(
          data,
          outputPath,
          columns,
          originalFilePath,
        );
        break;
      default:
        throw new Error(`Unsupported export format: ${format}`);
    }

    return outputPath;
  }

  static async exportCSV(data, outputPath, columns, delimiter) {
    const { stringify } = require("csv-stringify/sync");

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

  /**
   * 导出 Excel - 尽量保持原始格式
   * @param {Array} data - 要导出的数据
   * @param {string} outputPath - 输出路径
   * @param {Array} columns - 列名列表
   * @param {string} originalFilePath - 原始文件路径（用于读取原始workbook保持格式）
   */
  static async exportExcelPreserveFormat(
    data,
    outputPath,
    columns,
    originalFilePath,
  ) {
    let originalWorkbook = null;

    // 如果提供了原始文件路径，读取原始workbook
    if (originalFilePath && fs.existsSync(originalFilePath)) {
      const ext = path.extname(originalFilePath).toLowerCase();
      if (ext === ".xlsx" || ext === ".xlsm" || ext === ".xls") {
        try {
          originalWorkbook = XLSX.readFile(originalFilePath, {
            cellStyles: true,
            cellFormula: true,
            cellNF: true,
            cellDates: true,
            sheetStubs: true,
            bookVBA: true, // 保留VBA宏代码
          });
        } catch (err) {
          console.warn(
            "Failed to read original workbook for format preservation:",
            err.message,
          );
        }
      }
    }

    if (originalWorkbook) {
      // 尝试保持原始格式：只更新单元格值，不替换整个工作表
      const sheetName = originalWorkbook.SheetNames[0];
      const worksheet = originalWorkbook.Sheets[sheetName];
      const range = XLSX.utils.decode_range(worksheet["!ref"] || "A1");

      // 获取列映射
      const headerRow = {};
      for (let col = range.s.c; col <= range.e.c; col++) {
        const cellAddr = XLSX.utils.encode_cell({ r: 0, c: col });
        const cell = worksheet[cellAddr];
        if (cell && cell.v) {
          headerRow[cell.v] = col;
        }
      }

      // 更新数据行
      for (let i = 0; i < data.length; i++) {
        const row = data[i];
        const rowIdx = i + 1; // 跳过表头

        for (const col of columns) {
          if (headerRow[col] !== undefined) {
            const cellAddr = XLSX.utils.encode_cell({
              r: rowIdx,
              c: headerRow[col],
            });
            const value = row[col];

            // 保持原有单元格的格式信息
            const existingCell = worksheet[cellAddr] || {};
            worksheet[cellAddr] = {
              ...existingCell,
              v: value,
              t: value === null ? "z" : typeof value === "number" ? "n" : "s",
            };
          } else {
            // 新列，添加到末尾
            const newColIdx = range.e.c + 1;
            headerRow[col] = newColIdx;
            range.e.c = newColIdx;

            // 添加表头
            const headerAddr = XLSX.utils.encode_cell({ r: 0, c: newColIdx });
            worksheet[headerAddr] = { v: col, t: "s" };

            // 添加数据
            const cellAddr = XLSX.utils.encode_cell({
              r: rowIdx,
              c: newColIdx,
            });
            worksheet[cellAddr] = {
              v: row[col],
              t: row[col] === null ? "z" : "s",
            };
          }
        }
      }

      // 更新范围
      worksheet["!ref"] = XLSX.utils.encode_range(range);

      XLSX.writeFile(originalWorkbook, outputPath);
    } else {
      // 没有原始工作簿，创建新的
      const workbook = XLSX.utils.book_new();
      const cleanData = data.map((row) => {
        const clean = {};
        columns.forEach((col) => {
          clean[col] = row[col];
        });
        return clean;
      });
      const worksheet = XLSX.utils.json_to_sheet(cleanData, {
        header: columns,
      });
      XLSX.utils.book_append_sheet(workbook, worksheet, "Sheet1");
      XLSX.writeFile(workbook, outputPath);
    }
  }

  /**
   * 生成建议的文件名（带时间戳）
   * 格式：[原始文件名]_supplemented_[YYYYMMDD_HHMMSS].[格式后缀]
   */
  static generateSuggestedFileName(originalName, format) {
    const timestamp = dayjs().format("YYYYMMDD_HHmmss");
    const baseName = path.parse(originalName).name;
    return `${baseName}_supplemented_${timestamp}.${format}`;
  }
}

module.exports = { FileService };
