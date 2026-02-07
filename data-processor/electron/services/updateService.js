const fs = require("fs-extra");
const path = require("path");
const https = require("https");
const http = require("http");

/**
 * 更新检查服务
 * 支持通过配置文件或远程URL检查更新
 */
class UpdateService {
  constructor(app, logService) {
    this.app = app;
    this.logService = logService;
    this.currentVersion = app.getVersion();

    // 更新配置文件路径（可以放在应用目录或用户数据目录）
    this.updateConfigPath = path.join(
      app.getPath("userData"),
      "update-config.json",
    );

    // 默认更新检查URL（可以是本地网络服务器）
    this.defaultUpdateUrl = null;
  }

  /**
   * 检查更新
   * 优先从本地配置文件读取，如果配置了远程URL则尝试获取
   */
  async checkForUpdate() {
    try {
      // 1. 首先检查本地配置文件
      const localConfig = await this.readLocalConfig();

      if (localConfig && localConfig.updateUrl) {
        // 如果配置了更新URL，尝试从远程获取
        try {
          const remoteInfo = await this.fetchUpdateInfo(localConfig.updateUrl);
          return this.processUpdateInfo(remoteInfo);
        } catch (fetchError) {
          this.logService.warn("Failed to fetch remote update info", {
            error: fetchError.message,
          });
          // 远程获取失败，使用本地配置
          if (localConfig.latestVersion) {
            return this.processUpdateInfo(localConfig);
          }
        }
      }

      // 2. 使用本地配置文件中的版本信息
      if (localConfig && localConfig.latestVersion) {
        return this.processUpdateInfo(localConfig);
      }

      // 3. 没有配置，返回无更新
      return {
        currentVersion: this.currentVersion,
        hasUpdate: false,
        updateInfo: null,
        message: "No update configuration found",
      };
    } catch (error) {
      this.logService.error("Update check failed", error);
      return {
        currentVersion: this.currentVersion,
        hasUpdate: false,
        updateInfo: null,
        error: error.message,
      };
    }
  }

  /**
   * 读取本地更新配置
   */
  async readLocalConfig() {
    try {
      if (await fs.pathExists(this.updateConfigPath)) {
        return await fs.readJson(this.updateConfigPath);
      }

      // 创建默认配置文件
      const defaultConfig = {
        updateUrl: null, // 可配置为内网更新服务器URL
        latestVersion: this.currentVersion,
        releaseNotes: "",
        downloadUrl: null,
        lastChecked: null,
      };

      await fs.writeJson(this.updateConfigPath, defaultConfig, { spaces: 2 });
      return defaultConfig;
    } catch (error) {
      this.logService.error("Failed to read local update config", error);
      return null;
    }
  }

  /**
   * 从远程URL获取更新信息
   * @param {string} url
   * @returns {Promise<object>}
   */
  fetchUpdateInfo(url) {
    return new Promise((resolve, reject) => {
      const protocol = url.startsWith("https") ? https : http;
      const timeout = 10000; // 10秒超时

      const req = protocol.get(url, { timeout }, (res) => {
        if (res.statusCode !== 200) {
          reject(new Error(`HTTP ${res.statusCode}`));
          return;
        }

        let data = "";
        res.on("data", (chunk) => {
          data += chunk;
        });

        res.on("end", () => {
          try {
            const json = JSON.parse(data);
            resolve(json);
          } catch (e) {
            reject(new Error("Invalid JSON response"));
          }
        });
      });

      req.on("error", reject);
      req.on("timeout", () => {
        req.destroy();
        reject(new Error("Request timeout"));
      });
    });
  }

  /**
   * 处理更新信息，比较版本
   */
  processUpdateInfo(info) {
    const latestVersion = info.latestVersion || info.version;
    const hasUpdate =
      this.compareVersions(latestVersion, this.currentVersion) > 0;

    // 更新本地配置的最后检查时间
    this.updateLastChecked();

    return {
      currentVersion: this.currentVersion,
      latestVersion,
      hasUpdate,
      updateInfo: hasUpdate
        ? {
            version: latestVersion,
            releaseNotes: info.releaseNotes || info.notes || "",
            downloadUrl: info.downloadUrl || null,
            releaseDate: info.releaseDate || null,
          }
        : null,
    };
  }

  /**
   * 比较版本号
   * @returns {number} 1 if v1 > v2, -1 if v1 < v2, 0 if equal
   */
  compareVersions(v1, v2) {
    const parts1 = v1.split(".").map(Number);
    const parts2 = v2.split(".").map(Number);

    for (let i = 0; i < Math.max(parts1.length, parts2.length); i++) {
      const p1 = parts1[i] || 0;
      const p2 = parts2[i] || 0;

      if (p1 > p2) return 1;
      if (p1 < p2) return -1;
    }

    return 0;
  }

  /**
   * 更新最后检查时间
   */
  async updateLastChecked() {
    try {
      const config = await this.readLocalConfig();
      if (config) {
        config.lastChecked = new Date().toISOString();
        await fs.writeJson(this.updateConfigPath, config, { spaces: 2 });
      }
    } catch (error) {
      this.logService.error("Failed to update last checked time", error);
    }
  }

  /**
   * 手动设置更新信息（用于离线环境）
   */
  async setUpdateInfo(info) {
    try {
      const config = (await this.readLocalConfig()) || {};
      Object.assign(config, info);
      await fs.writeJson(this.updateConfigPath, config, { spaces: 2 });
      this.logService.info("Update info set manually", info);
      return { success: true };
    } catch (error) {
      this.logService.error("Failed to set update info", error);
      return { success: false, error: error.message };
    }
  }
}

module.exports = { UpdateService };
