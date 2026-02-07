const fs = require("fs-extra");
const path = require("path");
const dayjs = require("dayjs");
const { v4: uuidv4 } = require("uuid");

class BackupService {
  constructor(backupDir) {
    this.backupDir = backupDir;
    this.metadataFile = path.join(backupDir, "metadata.json");
  }

  async init() {
    await fs.ensureDir(this.backupDir);
    if (!(await fs.pathExists(this.metadataFile))) {
      await fs.writeJson(this.metadataFile, { backups: [] });
    }
  }

  async getMetadata() {
    try {
      return await fs.readJson(this.metadataFile);
    } catch {
      return { backups: [] };
    }
  }

  async saveMetadata(metadata) {
    await fs.writeJson(this.metadataFile, metadata, { spaces: 2 });
  }

  async createBackup(filePath, fileData = null) {
    const backupId = uuidv4();
    const timestamp = dayjs().format("YYYYMMDD_HHmmss");
    const dateDir = dayjs().format("YYYY-MM-DD");
    const fileName = path.basename(filePath);
    const backupFileName = `${path.parse(fileName).name}_backup_${timestamp}${path.extname(fileName)}`;

    const backupDirPath = path.join(this.backupDir, dateDir);
    await fs.ensureDir(backupDirPath);

    const backupFilePath = path.join(backupDirPath, backupFileName);

    if (fileData) {
      // 如果提供了数据，直接写入
      if (Buffer.isBuffer(fileData)) {
        await fs.writeFile(backupFilePath, fileData);
      } else {
        await fs.writeJson(backupFilePath, fileData);
      }
    } else {
      // 否则复制原文件
      await fs.copy(filePath, backupFilePath);
    }

    const metadata = await this.getMetadata();
    metadata.backups.push({
      id: backupId,
      originalPath: filePath,
      backupPath: backupFilePath,
      fileName: fileName,
      createdAt: dayjs().toISOString(),
      expiresAt: dayjs().add(24, "hour").toISOString(),
    });

    await this.saveMetadata(metadata);

    return {
      id: backupId,
      path: backupFilePath,
    };
  }

  async restoreBackup(backupId) {
    const metadata = await this.getMetadata();
    const backup = metadata.backups.find((b) => b.id === backupId);

    if (!backup) {
      throw new Error("Backup not found");
    }

    if (!(await fs.pathExists(backup.backupPath))) {
      throw new Error("Backup file not found");
    }

    return {
      path: backup.backupPath,
      originalPath: backup.originalPath,
      data: await fs.readFile(backup.backupPath),
    };
  }

  async listBackups() {
    const metadata = await this.getMetadata();
    const now = dayjs();

    // 过滤掉过期的备份
    const validBackups = metadata.backups.filter((b) => {
      return dayjs(b.expiresAt).isAfter(now);
    });

    return validBackups;
  }

  async cleanOldBackups(daysToKeep = 7) {
    try {
      const metadata = await this.getMetadata();
      const cutoffDate = dayjs().subtract(daysToKeep, "day");

      const validBackups = [];

      for (const backup of metadata.backups) {
        const createdAt = dayjs(backup.createdAt);

        if (createdAt.isBefore(cutoffDate)) {
          // 删除过期备份文件
          if (await fs.pathExists(backup.backupPath)) {
            await fs.remove(backup.backupPath);
          }
        } else {
          validBackups.push(backup);
        }
      }

      metadata.backups = validBackups;
      await this.saveMetadata(metadata);

      // 清理空的日期目录
      const dirs = await fs.readdir(this.backupDir);
      for (const dir of dirs) {
        const dirPath = path.join(this.backupDir, dir);
        const stat = await fs.stat(dirPath);

        if (stat.isDirectory()) {
          const files = await fs.readdir(dirPath);
          if (files.length === 0) {
            await fs.remove(dirPath);
          }
        }
      }
    } catch (error) {
      console.error("Failed to clean old backups:", error);
    }
  }
}

module.exports = { BackupService };
