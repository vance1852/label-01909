const { dialog, shell, BrowserWindow } = require("electron");
const path = require("path");
const fs = require("fs-extra");
const { FileService } = require("../services/fileService");

function setupFileHandlers(
  ipcMain,
  logService,
  backupService,
  transactionService,
) {
  // 处理进度节流状态（按规范要求：处理进度每2秒更新一次）
  const PROCESS_PROGRESS_INTERVAL_MS = 2000;
  let lastProcessProgressTime = 0;
  let lastProcessProgressPercent = 0;

  // 发送上传/解析进度到渲染进程（实时，精确到1%）
  // 按规范要求：上传进度需精确到1%
  const sendParseProgress = (channel, percent) => {
    const windows = BrowserWindow.getAllWindows();
    windows.forEach((win) => {
      if (!win.isDestroyed()) {
        win.webContents.send(channel, { percent });
      }
    });
  };

  // 发送数据处理进度（带2秒节流）
  // 按规范要求：处理进度实时反馈，每2秒更新一次进度信息
  const sendProcessProgress = (channel, percent) => {
    const now = Date.now();
    if (now - lastProcessProgressTime >= PROCESS_PROGRESS_INTERVAL_MS || percent === 100 || percent === 0) {
      if (percent !== lastProcessProgressPercent || percent === 100 || percent === 0) {
        lastProcessProgressTime = now;
        lastProcessProgressPercent = percent;
        const windows = BrowserWindow.getAllWindows();
        windows.forEach((win) => {
          if (!win.isDestroyed()) {
            win.webContents.send(channel, { percent });
          }
        });
      }
    }
  };

  // 重置处理进度节流状态
  const resetProcessProgressThrottle = () => {
    lastProcessProgressTime = 0;
    lastProcessProgressPercent = 0;
  };

  // 选择文件
  ipcMain.handle("file:selectFile", async (event, options = {}) => {
    try {
      const result = await dialog.showOpenDialog({
        properties: ["openFile"],
        filters: [
          {
            name: "Spreadsheet Files",
            extensions: ["csv", "xlsx", "xlsm", "xls", "tsv"],
          },
          { name: "CSV Files", extensions: ["csv"] },
          { name: "Excel Files", extensions: ["xlsx", "xlsm", "xls"] },
          { name: "TSV Files", extensions: ["tsv"] },
        ],
        ...options,
      });

      if (result.canceled || result.filePaths.length === 0) {
        return { canceled: true };
      }

      const filePath = result.filePaths[0];
      logService.info("File selected", { filePath });

      return { canceled: false, filePath };
    } catch (error) {
      logService.error("File selection failed", error);
      throw error;
    }
  });

  // 验证文件（使用 file-type 库进行深度验证）
  ipcMain.handle("file:validate", async (event, filePath) => {
    try {
      // 使用增强的验证方法（包含 file-type 魔数检测）
      const result = await FileService.validateFileWithMagicBytes(filePath);
      logService.info("File validation", { filePath, result });
      return result;
    } catch (error) {
      logService.error("File validation failed", error);
      throw error;
    }
  });

  // 解析文件（上传进度实时更新，精确到1%）
  ipcMain.handle("file:parse", async (event, filePath, options = {}) => {
    try {
      logService.info("Parsing file", { filePath, options });

      // 创建备份
      await backupService.createBackup(filePath);

      // 带进度回调的解析（上传/解析进度实时更新，精确到1%）
      const result = await FileService.parseFile(
        filePath,
        options,
        (percent) => {
          sendParseProgress("file:parseProgress", percent);
        },
      );

      logService.info("File parsed successfully", {
        filePath,
        rowCount: result.data.length,
        columnCount: result.columns.length,
      });

      return result;
    } catch (error) {
      logService.error("File parsing failed", error);
      throw error;
    }
  });

  // 获取文件信息
  ipcMain.handle("file:getFileInfo", async (event, filePath) => {
    try {
      const stats = await fs.stat(filePath);
      const ext = path.extname(filePath).toLowerCase();

      return {
        name: path.basename(filePath),
        path: filePath,
        size: stats.size,
        ext,
        modifiedTime: stats.mtime,
      };
    } catch (error) {
      logService.error("Get file info failed", error);
      throw error;
    }
  });

  // 选择保存路径（带建议文件名）
  ipcMain.handle("file:selectPath", async (event, options = {}) => {
    try {
      // 生成建议的文件名
      let defaultPath = options.defaultPath || "output";
      if (options.suggestTimestamp && options.originalName) {
        const format = options.format || "xlsx";
        defaultPath = FileService.generateSuggestedFileName(
          options.originalName,
          format,
        );
      }

      const result = await dialog.showSaveDialog({
        defaultPath,
        filters: [
          { name: "Excel Files", extensions: ["xlsx"] },
          { name: "CSV Files", extensions: ["csv"] },
          { name: "TSV Files", extensions: ["tsv"] },
        ],
        ...options,
      });

      if (result.canceled) {
        return { canceled: true };
      }

      return { canceled: false, filePath: result.filePath };
    } catch (error) {
      logService.error("Select save path failed", error);
      throw error;
    }
  });

  // 导出文件（带事务支持）
  ipcMain.handle("file:export", async (event, data, options) => {
    let transactionId = null;

    try {
      logService.info("Exporting file", { options });

      // 开始事务
      transactionId = await transactionService.beginTransaction();
      await transactionService.recordOperation(transactionId, "EXPORT_START", {
        format: options.format,
        filePath: options.filePath,
      });

      // 如果目标文件已存在，创建快照
      if (fs.existsSync(options.filePath)) {
        await transactionService.createSnapshot(
          transactionId,
          options.filePath,
        );
      }

      await transactionService.recordOperation(transactionId, "EXPORT_WRITE", {
        rowCount: data.length,
      });

      const outputPath = await FileService.exportFile(data, options);

      await transactionService.recordOperation(
        transactionId,
        "EXPORT_COMPLETE",
        {
          outputPath,
        },
      );

      // 提交事务
      await transactionService.commitTransaction(transactionId);

      logService.info("File exported successfully", { outputPath });

      return { success: true, filePath: outputPath };
    } catch (error) {
      logService.error("File export failed", error);

      // 回滚事务
      if (transactionId) {
        try {
          await transactionService.rollbackTransaction(transactionId);
        } catch (rollbackError) {
          logService.error("Transaction rollback failed", rollbackError);
        }
      }

      throw error;
    }
  });

  // 打开文件夹
  ipcMain.handle("file:openFolder", async (event, folderPath) => {
    try {
      const dirPath = path.dirname(folderPath);
      await shell.openPath(dirPath);
      logService.info("Opened folder", { dirPath });
      return { success: true };
    } catch (error) {
      logService.error("Open folder failed", error);
      throw error;
    }
  });

  // 通过路径直接解析文件（用于拖拽上传）
  ipcMain.handle("file:parseByPath", async (event, filePath, options = {}) => {
    try {
      // 先验证
      const validation = FileService.validateFile(filePath);
      if (!validation.valid) {
        return { success: false, errors: validation.errors };
      }

      // 创建备份
      await backupService.createBackup(filePath);

      // 获取文件信息
      const stats = await fs.stat(filePath);
      const fileInfo = {
        name: path.basename(filePath),
        path: filePath,
        size: stats.size,
        ext: path.extname(filePath).toLowerCase(),
        modifiedTime: stats.mtime,
      };

      // 解析文件（修复：使用正确的函数名 sendParseProgress）
      const result = await FileService.parseFile(
        filePath,
        options,
        (percent) => {
          sendParseProgress("file:parseProgress", percent);
        },
      );

      logService.info("File parsed by path", {
        filePath,
        rowCount: result.data.length,
      });

      return {
        success: true,
        fileInfo,
        data: result.data,
        columns: result.columns,
      };
    } catch (error) {
      logService.error("Parse by path failed", error);
      return { success: false, error: error.message };
    }
  });

  // 备份相关
  ipcMain.handle("backup:create", async (event, filePath) => {
    try {
      const result = await backupService.createBackup(filePath);
      logService.info("Backup created", result);
      return result;
    } catch (error) {
      logService.error("Backup creation failed", error);
      throw error;
    }
  });

  ipcMain.handle("backup:restore", async (event, backupId) => {
    try {
      const result = await backupService.restoreBackup(backupId);
      logService.info("Backup restored", { backupId });
      return result;
    } catch (error) {
      logService.error("Backup restore failed", error);
      throw error;
    }
  });

  ipcMain.handle("backup:list", async () => {
    try {
      return await backupService.listBackups();
    } catch (error) {
      logService.error("List backups failed", error);
      throw error;
    }
  });
}

module.exports = { setupFileHandlers };
