const fs = require("fs-extra");
const path = require("path");
const { app } = require("electron");
const dayjs = require("dayjs");

/**
 * 事务管理服务
 * 提供数据处理的事务控制，支持回滚、恢复和断点续处理
 */
class TransactionService {
  constructor(logService) {
    this.logService = logService;
    this.transactionDir = path.join(app.getPath("userData"), "transactions");
    this.checkpointDir = path.join(app.getPath("userData"), "checkpoints");
    this.activeTransactions = new Map();
    this.transactionLogFile = path.join(this.transactionDir, "transaction.log");

    // 确保目录存在
    fs.ensureDirSync(this.transactionDir);
    fs.ensureDirSync(this.checkpointDir);

    // 清理过期事务和断点（24小时）
    this.cleanupExpiredTransactions();
    this.cleanupExpiredCheckpoints();
  }

  // ==================== 断点续处理功能 ====================

  /**
   * 保存处理断点（用于断点续处理）
   * @param {object} state - 当前处理状态
   * @returns {string} 断点ID
   */
  async saveCheckpoint(state) {
    const checkpointId = `ckpt_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const checkpointPath = path.join(
      this.checkpointDir,
      `${checkpointId}.json`,
    );

    const checkpoint = {
      id: checkpointId,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(), // 24小时后过期
      state: {
        fileAPath: state.fileAPath,
        fileBPath: state.fileBPath,
        fileAName: state.fileAName,
        fileBName: state.fileBName,
        sourceKeyColumn: state.sourceKeyColumn,
        targetKeyColumn: state.targetKeyColumn,
        columnsToMatch: state.columnsToMatch,
        matchMode: state.matchMode,
        fuzzyThreshold: state.fuzzyThreshold,
        currentStep: state.currentStep,
        matchResult: state.matchResult,
        matchStats: state.matchStats,
      },
    };

    await fs.writeJson(checkpointPath, checkpoint, { spaces: 2 });
    this.logService.info("Checkpoint saved", { checkpointId });

    return checkpointId;
  }

  /**
   * 获取所有可恢复的断点
   * @returns {Array} 断点列表
   */
  async getAvailableCheckpoints() {
    try {
      const files = await fs.readdir(this.checkpointDir);
      const checkpoints = [];
      const now = Date.now();

      for (const file of files) {
        if (!file.endsWith(".json")) continue;

        const filePath = path.join(this.checkpointDir, file);
        try {
          const checkpoint = await fs.readJson(filePath);

          // 检查是否过期
          if (new Date(checkpoint.expiresAt).getTime() > now) {
            checkpoints.push({
              id: checkpoint.id,
              createdAt: checkpoint.createdAt,
              expiresAt: checkpoint.expiresAt,
              fileAName: checkpoint.state.fileAName,
              fileBName: checkpoint.state.fileBName,
              currentStep: checkpoint.state.currentStep,
            });
          } else {
            // 删除过期断点
            await fs.remove(filePath);
          }
        } catch (err) {
          this.logService.warn("Failed to read checkpoint", {
            file,
            error: err.message,
          });
        }
      }

      // 按创建时间倒序排列
      return checkpoints.sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );
    } catch (err) {
      this.logService.error("Failed to get checkpoints", err);
      return [];
    }
  }

  /**
   * 恢复断点
   * @param {string} checkpointId
   * @returns {object} 恢复的状态
   */
  async restoreCheckpoint(checkpointId) {
    const checkpointPath = path.join(
      this.checkpointDir,
      `${checkpointId}.json`,
    );

    if (!(await fs.pathExists(checkpointPath))) {
      throw new Error(`Checkpoint not found: ${checkpointId}`);
    }

    const checkpoint = await fs.readJson(checkpointPath);

    // 检查是否过期
    if (new Date(checkpoint.expiresAt).getTime() < Date.now()) {
      await fs.remove(checkpointPath);
      throw new Error("Checkpoint has expired");
    }

    // 验证文件是否仍然存在
    if (
      checkpoint.state.fileAPath &&
      !(await fs.pathExists(checkpoint.state.fileAPath))
    ) {
      throw new Error(
        `Source file no longer exists: ${checkpoint.state.fileAPath}`,
      );
    }
    if (
      checkpoint.state.fileBPath &&
      !(await fs.pathExists(checkpoint.state.fileBPath))
    ) {
      throw new Error(
        `Target file no longer exists: ${checkpoint.state.fileBPath}`,
      );
    }

    this.logService.info("Checkpoint restored", { checkpointId });

    return checkpoint.state;
  }

  /**
   * 删除断点
   * @param {string} checkpointId
   */
  async deleteCheckpoint(checkpointId) {
    const checkpointPath = path.join(
      this.checkpointDir,
      `${checkpointId}.json`,
    );

    if (await fs.pathExists(checkpointPath)) {
      await fs.remove(checkpointPath);
      this.logService.info("Checkpoint deleted", { checkpointId });
    }
  }

  /**
   * 清理过期断点（24小时）
   */
  async cleanupExpiredCheckpoints() {
    try {
      const files = await fs.readdir(this.checkpointDir);
      const now = Date.now();

      for (const file of files) {
        if (!file.endsWith(".json")) continue;

        const filePath = path.join(this.checkpointDir, file);
        try {
          const checkpoint = await fs.readJson(filePath);
          if (new Date(checkpoint.expiresAt).getTime() < now) {
            await fs.remove(filePath);
            this.logService.info("Expired checkpoint cleaned up", { file });
          }
        } catch (err) {
          // 无法读取的文件也删除
          await fs.remove(filePath);
        }
      }
    } catch (err) {
      this.logService.error("Failed to cleanup expired checkpoints", err);
    }
  }

  // ==================== 事务管理功能 ====================

  /**
   * 开始新事务
   * @returns {string} 事务ID
   */
  async beginTransaction() {
    const transactionId = `txn_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const transactionPath = path.join(this.transactionDir, transactionId);

    await fs.ensureDir(transactionPath);

    const transaction = {
      id: transactionId,
      startTime: new Date().toISOString(),
      status: "active",
      operations: [],
      snapshots: [],
      path: transactionPath,
    };

    this.activeTransactions.set(transactionId, transaction);

    await this.logTransaction(transactionId, "BEGIN", {
      startTime: transaction.startTime,
    });

    this.logService.info("Transaction started", { transactionId });

    return transactionId;
  }

  /**
   * 记录操作节点
   * @param {string} transactionId
   * @param {string} operationType
   * @param {object} data
   */
  async recordOperation(transactionId, operationType, data = {}) {
    const transaction = this.activeTransactions.get(transactionId);
    if (!transaction) {
      throw new Error(`Transaction not found: ${transactionId}`);
    }

    const operation = {
      type: operationType,
      timestamp: new Date().toISOString(),
      data,
    };

    transaction.operations.push(operation);

    await this.logTransaction(transactionId, operationType, data);

    this.logService.debug("Operation recorded", {
      transactionId,
      operationType,
    });
  }

  /**
   * 创建文件快照（用于回滚）
   * @param {string} transactionId
   * @param {string} filePath
   * @returns {string} 快照路径
   */
  async createSnapshot(transactionId, filePath) {
    const transaction = this.activeTransactions.get(transactionId);
    if (!transaction) {
      throw new Error(`Transaction not found: ${transactionId}`);
    }

    if (!fs.existsSync(filePath)) {
      return null;
    }

    const snapshotName = `snapshot_${Date.now()}_${path.basename(filePath)}`;
    const snapshotPath = path.join(transaction.path, snapshotName);

    await fs.copy(filePath, snapshotPath);

    const snapshot = {
      originalPath: filePath,
      snapshotPath,
      timestamp: new Date().toISOString(),
    };

    transaction.snapshots.push(snapshot);

    await this.logTransaction(transactionId, "SNAPSHOT", {
      originalPath: filePath,
      snapshotPath,
    });

    this.logService.debug("Snapshot created", { transactionId, filePath });

    return snapshotPath;
  }

  /**
   * 提交事务
   * @param {string} transactionId
   */
  async commitTransaction(transactionId) {
    const transaction = this.activeTransactions.get(transactionId);
    if (!transaction) {
      throw new Error(`Transaction not found: ${transactionId}`);
    }

    transaction.status = "committed";
    transaction.endTime = new Date().toISOString();

    await this.logTransaction(transactionId, "COMMIT", {
      endTime: transaction.endTime,
    });

    // 清理快照文件
    await fs.remove(transaction.path);

    this.activeTransactions.delete(transactionId);

    this.logService.info("Transaction committed", { transactionId });
  }

  /**
   * 回滚事务
   * @param {string} transactionId
   */
  async rollbackTransaction(transactionId) {
    const transaction = this.activeTransactions.get(transactionId);
    if (!transaction) {
      throw new Error(`Transaction not found: ${transactionId}`);
    }

    this.logService.warn("Rolling back transaction", { transactionId });

    // 恢复所有快照
    for (const snapshot of transaction.snapshots.reverse()) {
      try {
        if (fs.existsSync(snapshot.snapshotPath)) {
          await fs.copy(snapshot.snapshotPath, snapshot.originalPath);
          this.logService.info("Snapshot restored", {
            originalPath: snapshot.originalPath,
          });
        }
      } catch (err) {
        this.logService.error("Failed to restore snapshot", err);
      }
    }

    transaction.status = "rolledback";
    transaction.endTime = new Date().toISOString();

    await this.logTransaction(transactionId, "ROLLBACK", {
      endTime: transaction.endTime,
    });

    // 清理事务目录
    await fs.remove(transaction.path);

    this.activeTransactions.delete(transactionId);

    this.logService.info("Transaction rolled back", { transactionId });
  }

  /**
   * 记录事务日志
   */
  async logTransaction(transactionId, action, data = {}) {
    const logEntry = {
      timestamp: new Date().toISOString(),
      transactionId,
      action,
      data,
    };

    const logLine = JSON.stringify(logEntry) + "\n";

    await fs.appendFile(this.transactionLogFile, logLine);
  }

  /**
   * 清理过期事务（24小时）
   */
  async cleanupExpiredTransactions() {
    try {
      const dirs = await fs.readdir(this.transactionDir);
      const now = Date.now();
      const maxAge = 24 * 60 * 60 * 1000; // 24小时

      for (const dir of dirs) {
        if (!dir.startsWith("txn_")) continue;

        const dirPath = path.join(this.transactionDir, dir);
        const stats = await fs.stat(dirPath);

        if (now - stats.mtimeMs > maxAge) {
          await fs.remove(dirPath);
          this.logService.info("Expired transaction cleaned up", { dir });
        }
      }
    } catch (err) {
      this.logService.error("Failed to cleanup expired transactions", err);
    }
  }

  /**
   * 获取事务状态
   */
  getTransactionStatus(transactionId) {
    const transaction = this.activeTransactions.get(transactionId);
    if (!transaction) {
      return null;
    }

    return {
      id: transaction.id,
      status: transaction.status,
      startTime: transaction.startTime,
      operationCount: transaction.operations.length,
      snapshotCount: transaction.snapshots.length,
    };
  }
}

module.exports = { TransactionService };
