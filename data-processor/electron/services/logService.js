const fs = require("fs-extra");
const path = require("path");
const dayjs = require("dayjs");

class LogService {
  constructor(logDir) {
    this.logDir = logDir;
    this.currentLogFile = null;
  }

  async init() {
    await fs.ensureDir(this.logDir);
    this.updateLogFile();
  }

  updateLogFile() {
    const today = dayjs().format("YYYY-MM-DD");
    this.currentLogFile = path.join(this.logDir, `app-${today}.log`);
  }

  formatMessage(level, message, data = null) {
    const timestamp = dayjs().format("YYYY-MM-DD HH:mm:ss.SSS");
    let logEntry = `[${timestamp}] [${level.toUpperCase()}] ${message}`;

    if (data) {
      if (data instanceof Error) {
        logEntry += `\n  Error: ${data.message}\n  Stack: ${data.stack}`;
      } else if (typeof data === "object") {
        logEntry += `\n  Data: ${JSON.stringify(data, null, 2)}`;
      } else {
        logEntry += `\n  Data: ${data}`;
      }
    }

    return logEntry + "\n";
  }

  async write(level, message, data = null) {
    this.updateLogFile();
    const logEntry = this.formatMessage(level, message, data);

    try {
      await fs.appendFile(this.currentLogFile, logEntry);
    } catch (error) {
      console.error("Failed to write log:", error);
    }

    // 同时输出到控制台
    console.log(logEntry);
  }

  info(message, data = null) {
    return this.write("INFO", message, data);
  }

  warn(message, data = null) {
    return this.write("WARN", message, data);
  }

  error(message, data = null) {
    return this.write("ERROR", message, data);
  }

  debug(message, data = null) {
    return this.write("DEBUG", message, data);
  }

  async cleanOldLogs(daysToKeep = 30) {
    try {
      const files = await fs.readdir(this.logDir);
      const cutoffDate = dayjs().subtract(daysToKeep, "day");

      for (const file of files) {
        if (file.startsWith("app-") && file.endsWith(".log")) {
          const dateStr = file.replace("app-", "").replace(".log", "");
          const fileDate = dayjs(dateStr);

          if (fileDate.isValid() && fileDate.isBefore(cutoffDate)) {
            await fs.remove(path.join(this.logDir, file));
            this.info(`Cleaned old log file: ${file}`);
          }
        }
      }
    } catch (error) {
      this.error("Failed to clean old logs", error);
    }
  }
}

module.exports = { LogService };
