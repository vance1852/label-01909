const fs = require("fs-extra");
const path = require("path");

function setupSystemHandlers(
  ipcMain,
  app,
  logService,
  updateService,
  transactionService,
) {
  const settingsPath = path.join(app.getPath("userData"), "settings.json");

  // 获取设置
  async function getSettings() {
    try {
      if (await fs.pathExists(settingsPath)) {
        return await fs.readJson(settingsPath);
      }
    } catch (error) {
      logService.error("Failed to read settings", error);
    }
    return { locale: "zh-CN" };
  }

  // 保存设置
  async function saveSettings(settings) {
    try {
      await fs.writeJson(settingsPath, settings, { spaces: 2 });
    } catch (error) {
      logService.error("Failed to save settings", error);
    }
  }

  // 获取语言设置
  ipcMain.handle("app:getLocale", async () => {
    const settings = await getSettings();
    return settings.locale || "zh-CN";
  });

  // 设置语言
  ipcMain.handle("app:setLocale", async (event, locale) => {
    const settings = await getSettings();
    settings.locale = locale;
    await saveSettings(settings);
    logService.info("Locale changed", { locale });
    return { success: true };
  });

  // 检查更新（使用真实的更新检查服务）
  ipcMain.handle("app:checkUpdate", async () => {
    try {
      const result = await updateService.checkForUpdate();
      logService.info("Update check completed", result);
      return result;
    } catch (error) {
      logService.error("Update check failed", error);
      return {
        currentVersion: app.getVersion(),
        hasUpdate: false,
        updateInfo: null,
        error: error.message,
      };
    }
  });

  // 手动设置更新信息（用于离线环境管理员配置）
  ipcMain.handle("app:setUpdateInfo", async (event, info) => {
    try {
      return await updateService.setUpdateInfo(info);
    } catch (error) {
      logService.error("Set update info failed", error);
      return { success: false, error: error.message };
    }
  });

  // 获取应用信息
  ipcMain.handle("app:getAppInfo", async () => {
    return {
      name: app.getName(),
      version: app.getVersion(),
      platform: process.platform,
      arch: process.arch,
      electronVersion: process.versions.electron,
      nodeVersion: process.versions.node,
      userDataPath: app.getPath("userData"),
    };
  });

  // 写入日志
  ipcMain.handle("log:write", async (event, level, message, data) => {
    switch (level) {
      case "info":
        await logService.info(message, data);
        break;
      case "warn":
        await logService.warn(message, data);
        break;
      case "error":
        await logService.error(message, data);
        break;
      case "debug":
        await logService.debug(message, data);
        break;
      default:
        await logService.info(message, data);
    }
    return { success: true };
  });

  // ==================== 断点续处理功能 ====================

  // 保存断点
  ipcMain.handle("checkpoint:save", async (event, state) => {
    try {
      const checkpointId = await transactionService.saveCheckpoint(state);
      return { success: true, checkpointId };
    } catch (error) {
      logService.error("Save checkpoint failed", error);
      return { success: false, error: error.message };
    }
  });

  // 获取可恢复的断点列表
  ipcMain.handle("checkpoint:list", async () => {
    try {
      const checkpoints = await transactionService.getAvailableCheckpoints();
      return { success: true, checkpoints };
    } catch (error) {
      logService.error("List checkpoints failed", error);
      return { success: false, checkpoints: [], error: error.message };
    }
  });

  // 恢复断点
  ipcMain.handle("checkpoint:restore", async (event, checkpointId) => {
    try {
      const state = await transactionService.restoreCheckpoint(checkpointId);
      return { success: true, state };
    } catch (error) {
      logService.error("Restore checkpoint failed", error);
      return { success: false, error: error.message };
    }
  });

  // 删除断点
  ipcMain.handle("checkpoint:delete", async (event, checkpointId) => {
    try {
      await transactionService.deleteCheckpoint(checkpointId);
      return { success: true };
    } catch (error) {
      logService.error("Delete checkpoint failed", error);
      return { success: false, error: error.message };
    }
  });
}

module.exports = { setupSystemHandlers };
