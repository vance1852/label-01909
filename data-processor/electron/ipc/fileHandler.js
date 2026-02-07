const { dialog, shell } = require("electron");
const path = require("path");
const fs = require("fs-extra");
const { FileService } = require("../services/fileService");

function setupFileHandlers(ipcMain, logService, backupService) {
  // 选择文件
  ipcMain.handle("file:selectFile", async (event, options = {}) => {
    try {
      const result = await dialog.showOpenDialog({
        properties: ["openFile"],
        filters: [
          {
            name: "Spreadsheet Files",
            extensions: ["csv", "xlsx", "xls", "tsv"],
          },
          { name: "CSV Files", extensions: ["csv"] },
          { name: "Excel Files", extensions: ["xlsx", "xls"] },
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

  // 验证文件
  ipcMain.handle("file:validate", async (event, filePath) => {
    try {
      const result = FileService.validateFile(filePath);
      logService.info("File validation", { filePath, result });
      return result;
    } catch (error) {
      logService.error("File validation failed", error);
      throw error;
    }
  });

  // 解析文件
  ipcMain.handle("file:parse", async (event, filePath, options = {}) => {
    try {
      logService.info("Parsing file", { filePath, options });

      // 创建备份
      await backupService.createBackup(filePath);

      const result = await FileService.parseFile(filePath, options);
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

  // 选择保存路径
  ipcMain.handle("file:selectPath", async (event, options = {}) => {
    try {
      const result = await dialog.showSaveDialog({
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

  // 导出文件
  ipcMain.handle("file:export", async (event, data, options) => {
    try {
      logService.info("Exporting file", { options });

      const outputPath = await FileService.exportFile(data, options);

      logService.info("File exported successfully", { outputPath });

      return { success: true, filePath: outputPath };
    } catch (error) {
      logService.error("File export failed", error);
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
