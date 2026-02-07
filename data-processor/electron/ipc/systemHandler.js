const fs = require("fs-extra");
const path = require("path");

function setupSystemHandlers(ipcMain, app, logService) {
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

  // 检查更新（仅获取更新信息，不自动下载）
  ipcMain.handle("app:checkUpdate", async () => {
    // 离线应用，仅返回当前版本信息
    // 实际项目中可以通过配置文件或本地服务器检查更新
    return {
      currentVersion: app.getVersion(),
      hasUpdate: false,
      updateInfo: null,
    };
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
}

module.exports = { setupSystemHandlers };
