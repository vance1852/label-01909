const fs = require("fs-extra");
const path = require("path");
const XLSX = require("xlsx");
const dayjs = require("dayjs");
const csvParser = require("csv-parser");
const iconv = require("iconv-lite");

// 使用 file-type 库进行文件类型验证（按规范要求）
let fileTypeFromFile;
(async () => {
  try {
    const fileType = await import("file-type");
    fileTypeFromFile = fileType.fileTypeFromFile;
  } catch (e) {
    console.warn("file-type module not available, falling back to extension-based validation");
  }
})();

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
   * 使用 file-type 库进行深度文件类型验证（按规范要求）
   * @param {string} filePath 
   * @returns {Promise<{valid: boolean, errors?: Array, detectedType?: object}>}
   */
  static async validateFileWithMagicBytes(filePath) {
    // 首先进行基本验证
    const basicValidation = this.validateFile(filePath);
    if (!basicValidation.valid) {
      return basicValidation;
    }

    const ext = path.extname(filePath).toLowerCase();
    
    // 对于文本格式（CSV/TSV），file-type 无法检测，使用内容检测
    if (ext === ".csv" || ext === ".tsv") {
      try {
        // 读取文件前几行检测是否为有效的分隔符文件
        const buffer = fs.readFileSync(filePath, { encoding: "utf-8", flag: "r" });
        const firstLines = buffer.slice(0, 4096); // 读取前4KB
        const delimiter = ext === ".csv" ? "," : "\t";
        const lines = firstLines.split("\n").filter(l => l.trim());
        
        if (lines.length > 0) {
          const firstLineFields = lines[0].split(delimiter).length;
          // 检查是否有合理的列数
          if (firstLineFields < 1) {
            return {
              valid: false,
              errors: [{
                type: "FORMAT_ERROR",
                message: `File does not appear to be a valid ${ext.toUpperCase()} file`,
              }],
            };
          }
        }
        
        return {
          valid: true,
          fileInfo: basicValidation.fileInfo,
          detectedType: { ext: ext.slice(1), mime: SUPPORTED_FORMATS[ext].mime },
        };
      } catch (error) {
        return {
          valid: false,
          errors: [{
            type: "FILE_CORRUPTED",
            message: `Cannot read file content: ${error.message}`,
          }],
        };
      }
    }

    // 对于二进制格式（Excel），使用 file-type 库检测
    if (fileTypeFromFile) {
      try {
        const detectedType = await fileTypeFromFile(filePath);
        
        // Excel 文件的 MIME 类型映射
        const excelMimes = [
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", // xlsx
          "application/vnd.ms-excel", // xls
          "application/zip", // xlsx 实际上是 zip 格式
        ];
        
        if (detectedType) {
          // 检查检测到的类型是否与扩展名匹配
          if (ext === ".xlsx" || ext === ".xlsm") {
            // xlsx/xlsm 文件实际上是 zip 格式
            if (detectedType.mime !== "application/zip" && 
                detectedType.mime !== "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet") {
              return {
                valid: false,
                errors: [{
                  type: "FORMAT_MISMATCH",
                  message: `File extension is ${ext} but content appears to be ${detectedType.ext || "unknown"}`,
                  detectedType,
                }],
              };
            }
          } else if (ext === ".xls") {
            // 旧版 xls 格式
            if (!excelMimes.includes(detectedType.mime) && 
                detectedType.ext !== "cfb") { // Compound File Binary
              return {
                valid: false,
                errors: [{
                  type: "FORMAT_MISMATCH",
                  message: `File extension is ${ext} but content appears to be ${detectedType.ext || "unknown"}`,
                  detectedType,
                }],
              };
            }
          }
        }
        
        return {
          valid: true,
          fileInfo: basicValidation.fileInfo,
          detectedType,
        };
      } catch (error) {
        // file-type 检测失败，回退到基本验证
        console.warn("file-type detection failed:", error.message);
        return {
          valid: true,
          fileInfo: basicValidation.fileInfo,
          detectedType: null,
        };
      }
    }

    // file-type 不可用，返回基本验证结果
    return {
      valid: true,
      fileInfo: basicValidation.fileInfo,
      detectedType: null,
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
   * 使用 csv-parser 库解析 CSV/TSV 文件
   * 按规范要求：严格保持文件B样本顺序，包括空行和特殊行位置
   * 支持跨行引号字段（包含换行符的值）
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
      let lastReportedPercent = 0;

      const delimiter = options.delimiter || ",";

      // 检测文件编码（增强版）
      const buffer = fs.readFileSync(filePath);
      let encoding = "utf-8";

      // 检测 BOM 标记
      if (buffer[0] === 0xEF && buffer[1] === 0xBB && buffer[2] === 0xBF) {
        encoding = "utf-8";
      } else if (buffer[0] === 0xFF && buffer[1] === 0xFE) {
        encoding = "utf-16le";
      } else if (buffer[0] === 0xFE && buffer[1] === 0xFF) {
        encoding = "utf-16be";
      } else {
        // 简单的编码检测：如果 UTF-8 解码出现乱码，尝试 GBK
        const utf8Content = buffer.toString("utf-8");
        if (utf8Content.includes("�")) {
          encoding = "gbk";
        }
      }

      // 按规范要求：保留空行，使用手动解析
      let content;
      if (encoding === "utf-8") {
        content = buffer.toString("utf-8");
        // 移除 BOM
        if (content.charCodeAt(0) === 0xFEFF) {
          content = content.slice(1);
        }
      } else {
        content = iconv.decode(buffer, encoding);
      }
      
      // 使用支持跨行引号的解析方法
      const records = this.parseCSVContent(content, delimiter);
      
      if (records.length === 0) {
        resolve({ data: [], columns: [] });
        return;
      }

      // 第一行是表头
      columns = records[0].map(h => h.trim());
      
      // 验证表头不为空
      if (columns.length === 0 || columns.every(c => !c)) {
        reject(new Error("Invalid CSV: empty header row"));
        return;
      }

      // 解析数据行（保留空行）
      const totalRecords = records.length - 1;
      for (let i = 1; i < records.length; i++) {
        const values = records[i];
        const rowIndex = i;
        
        // 更新进度
        const percent = Math.min(Math.floor((i / totalRecords) * 100), 99);
        if (onProgress && percent > lastReportedPercent) {
          lastReportedPercent = percent;
          onProgress(percent);
        }

        // 检查是否为空行（所有值都为空）
        const isEmptyRow = values.every(v => !v || !v.trim());
        
        const row = { __rowIndex: rowIndex };
        if (isEmptyRow) {
          row.__isEmptyRow = true;
        }
        
        columns.forEach((col, idx) => {
          row[col] = values[idx] !== undefined ? values[idx] : null;
        });
        
        results.push(row);
      }

      if (onProgress) onProgress(100);
      resolve({ data: results, columns });
    });
  }

  /**
   * 解析 CSV 内容（支持跨行引号字段）
   * 返回二维数组，每行是一个字段数组
   */
  static parseCSVContent(content, delimiter) {
    const records = [];
    let currentRecord = [];
    let currentField = "";
    let inQuotes = false;
    let i = 0;
    
    while (i < content.length) {
      const char = content[i];
      const nextChar = content[i + 1];
      
      if (inQuotes) {
        if (char === '"') {
          if (nextChar === '"') {
            // 转义的引号
            currentField += '"';
            i += 2;
            continue;
          } else {
            // 引号结束
            inQuotes = false;
            i++;
            continue;
          }
        } else {
          // 引号内的普通字符（包括换行符）
          currentField += char;
          i++;
          continue;
        }
      } else {
        if (char === '"') {
          // 引号开始
          inQuotes = true;
          i++;
          continue;
        } else if (char === delimiter) {
          // 字段分隔符
          currentRecord.push(currentField);
          currentField = "";
          i++;
          continue;
        } else if (char === '\r' && nextChar === '\n') {
          // Windows 换行
          currentRecord.push(currentField);
          records.push(currentRecord);
          currentRecord = [];
          currentField = "";
          i += 2;
          continue;
        } else if (char === '\n' || char === '\r') {
          // Unix/Mac 换行
          currentRecord.push(currentField);
          records.push(currentRecord);
          currentRecord = [];
          currentField = "";
          i++;
          continue;
        } else {
          currentField += char;
          i++;
          continue;
        }
      }
    }
    
    // 处理最后一个字段和记录
    if (currentField || currentRecord.length > 0) {
      currentRecord.push(currentField);
      records.push(currentRecord);
    }
    
    return records;
  }

  /**
   * 解析 Excel 文件
   * 按规范要求：严格保持文件B样本顺序，包括空行和特殊行位置
   * 按规范要求：进度精确到1%
   */
  static async parseExcelWithProgress(
    filePath,
    options = {},
    fileSize,
    onProgress,
  ) {
    // Excel 解析分阶段报告进度（按规范要求：精确到1%）
    // 阶段1: 读取文件 (0-40%)
    // 阶段2: 解析工作表 (40-80%)
    // 阶段3: 转换数据 (80-100%)
    
    let currentProgress = 0;
    const reportProgress = (percent) => {
      if (onProgress && percent > currentProgress) {
        currentProgress = percent;
        onProgress(percent);
      }
    };

    reportProgress(1); // 开始

    // 读取Excel文件，包含VBA宏支持
    // 模拟读取进度（基于文件大小估算）
    const readStartTime = Date.now();
    
    reportProgress(5);
    
    const workbook = XLSX.readFile(filePath, {
      cellStyles: true,
      cellFormula: true,
      cellNF: true,
      cellDates: true,
      sheetStubs: true,
      bookVBA: true, // 保留VBA宏代码
    });

    // 读取完成，报告40%
    reportProgress(40);

    const sheetName = options.sheetName || workbook.SheetNames[0];
    const worksheet = workbook.Sheets[sheetName];

    reportProgress(50);

    // 获取工作表范围以计算行数
    const range = worksheet["!ref"] ? XLSX.utils.decode_range(worksheet["!ref"]) : null;
    const totalRows = range ? range.e.r - range.s.r + 1 : 0;

    reportProgress(55);

    // 按规范要求：保留空行，使用 blankrows: true
    // 使用 raw: true 保持原始数据类型
    const data = XLSX.utils.sheet_to_json(worksheet, {
      defval: null,
      raw: true, // 保持原始数据类型（数字、日期等）
      blankrows: true, // 保留空行
    });

    reportProgress(80);

    // 标记空行并报告进度
    const dataLength = data.length;
    for (let idx = 0; idx < dataLength; idx++) {
      const row = data[idx];
      row.__rowIndex = idx + 1;
      
      // 检查是否为空行（所有值都是 null 或空字符串）
      const values = Object.entries(row)
        .filter(([k]) => !k.startsWith("__"))
        .map(([, v]) => v);
      if (values.every(v => v === null || v === "" || v === undefined)) {
        row.__isEmptyRow = true;
      }
      
      // 每处理一定数量的行报告进度（80-99%）
      if (dataLength > 0 && idx % Math.max(1, Math.floor(dataLength / 19)) === 0) {
        const progressInPhase = Math.floor((idx / dataLength) * 19);
        reportProgress(80 + progressInPhase);
      }
    }

    const columns =
      data.length > 0
        ? Object.keys(data[0]).filter((k) => !k.startsWith("__"))
        : [];

    reportProgress(100);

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
      columnsToUpdate = null, // 需要更新的补充列（仅这些列会被修改）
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
          columnsToUpdate, // 传递需要更新的列
        );
        break;
      default:
        throw new Error(`Unsupported export format: ${format}`);
    }

    return outputPath;
  }

  /**
   * 导出 CSV 文件
   * 按规范要求：特殊字符保持不变，包括引号、逗号、换行符
   */
  static async exportCSV(data, outputPath, columns, delimiter) {
    const { stringify } = require("csv-stringify/sync");

    const cleanData = data.map((row) => {
      const clean = {};
      columns.forEach((col) => {
        clean[col] = row[col];
      });
      return clean;
    });

    // 使用 csv-stringify 的 quoted 选项确保包含特殊字符的值被正确引用
    const output = stringify(cleanData, {
      header: true,
      columns,
      delimiter,
      quoted: true, // 对所有字段加引号，确保特殊字符（换行、引号、分隔符）被正确处理
      quoted_empty: true,
      quoted_string: true,
    });

    await fs.writeFile(outputPath, output, "utf-8");
  }

  /**
   * 导出 Excel - 严格保持原始格式
   * 按规范要求：保持文件B的原始数据结构不变，包括列顺序、数据类型、格式设置等所有属性
   * 
   * 核心原则：
   * - 非目标特征列（非补充列）完全不修改，保持原始单元格的所有属性
   * - 仅更新补充列（columnsToUpdate）的单元格值
   * - xlsx/xlsm 格式：完整支持 VBA 宏保留（bookVBA: true）
   * - xls 格式（旧版 Excel 97-2003）：宏保留能力受 SheetJS 库限制，建议优先使用 xlsx/xlsm 格式
   * 
   * @param {Array} data - 要导出的数据
   * @param {string} outputPath - 输出路径
   * @param {Array} columns - 文件B的所有列名列表
   * @param {string} originalFilePath - 原始文件路径（用于读取原始workbook保持格式）
   * @param {Array} columnsToUpdate - 需要更新的补充列（仅这些列会被修改）
   * @returns {Promise<{path: string, warnings: Array}>}
   */
  static async exportExcelPreserveFormat(
    data,
    outputPath,
    columns,
    originalFilePath,
    columnsToUpdate = null,
  ) {
    let originalWorkbook = null;
    const warnings = [];
    const outputExt = path.extname(outputPath).toLowerCase();

    // xls 格式宏保留警告
    if (outputExt === ".xls") {
      warnings.push({
        type: "XLS_MACRO_LIMITATION",
        message: "xls format has limited macro preservation support. Consider using xlsx/xlsm for better macro fidelity.",
      });
    }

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
            bookVBA: true, // 保留VBA宏代码（xlsx/xlsm 完整支持，xls 受限）
          });
        } catch (err) {
          console.warn(
            "Failed to read original workbook for format preservation:",
            err.message,
          );
          warnings.push({
            type: "WORKBOOK_READ_ERROR",
            message: err.message,
          });
        }
      }
    }

    if (originalWorkbook) {
      // 严格保持原始格式：只更新补充列的单元格值，非补充列完全不动
      const sheetName = originalWorkbook.SheetNames[0];
      const worksheet = originalWorkbook.Sheets[sheetName];
      const range = XLSX.utils.decode_range(worksheet["!ref"] || "A1");

      // 获取列映射（仅映射原有列）
      const headerRow = {};
      for (let col = range.s.c; col <= range.e.c; col++) {
        const cellAddr = XLSX.utils.encode_cell({ r: 0, c: col });
        const cell = worksheet[cellAddr];
        if (cell && cell.v) {
          headerRow[cell.v] = col;
        }
      }

      // 确定需要更新的列（如果未指定，则不更新任何列，仅保持原样）
      const updateColumns = columnsToUpdate || [];
      
      // 找出需要新增的列（在文件B中不存在的补充列）
      const newColumns = updateColumns.filter(col => headerRow[col] === undefined);
      
      // 为新列分配列索引（在原有列之后）
      let nextColIndex = range.e.c + 1;
      for (const col of newColumns) {
        headerRow[col] = nextColIndex;
        // 写入新列的表头
        const headerCellAddr = XLSX.utils.encode_cell({ r: 0, c: nextColIndex });
        worksheet[headerCellAddr] = { v: col, t: "s" };
        nextColIndex++;
      }

      // 更新数据行（仅更新补充列的值，非补充列完全不动）
      for (let i = 0; i < data.length; i++) {
        const row = data[i];
        const rowIdx = i + 1; // 跳过表头

        // 只遍历需要更新的补充列
        for (const col of updateColumns) {
          // 按规范要求：只更新补充列，非补充列保持原样
          const colIndex = headerRow[col];
          if (colIndex !== undefined) {
            const cellAddr = XLSX.utils.encode_cell({
              r: rowIdx,
              c: colIndex,
            });
            const value = row[col];

            // 获取原有单元格（保留格式信息，新列则为空对象）
            const existingCell = worksheet[cellAddr] || {};
            
            // 仅更新值，保留原有的格式、样式等属性
            // 如果值为 null，设置为空单元格类型
            if (value === null || value === undefined) {
              worksheet[cellAddr] = {
                ...existingCell,
                v: null,
                t: "z", // 空单元格
              };
            } else {
              // 保持原有类型，仅更新值
              worksheet[cellAddr] = {
                ...existingCell,
                v: value,
                // 保持原有类型，如果原有类型存在且值类型匹配
                t: existingCell.t && typeof value === "number" && existingCell.t === "n" 
                  ? "n" 
                  : (typeof value === "number" ? "n" : "s"),
              };
            }
          }
        }
      }

      // 如果添加了新列，需要更新工作表范围
      if (newColumns.length > 0) {
        range.e.c = nextColIndex - 1;
        worksheet["!ref"] = XLSX.utils.encode_range(range);
      }

      XLSX.writeFile(originalWorkbook, outputPath);
    } else {
      // 没有原始工作簿，创建新的（仅包含指定的列）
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
    
    return { path: outputPath, warnings };
  }

  /**
   * 生成建议的文件名（带时间戳）
   * 按规范要求：格式为 [原始文件名]_supplemented_[YYYYMMDD_HHMMSS].[格式后缀]
   */
  static generateSuggestedFileName(originalName, format) {
    const timestamp = dayjs().format("YYYYMMDD_HHmmss");
    const baseName = path.parse(originalName).name;
    return `${baseName}_supplemented_${timestamp}.${format}`;
  }
}

module.exports = { FileService };
