const { BrowserWindow } = require("electron");
const { MatchService } = require("../services/matchService");
const { FileService } = require("../services/fileService");

function setupDataHandlers(ipcMain, logService, transactionService) {
  // 发送进度到渲染进程
  const sendProgress = (channel, percent) => {
    const windows = BrowserWindow.getAllWindows();
    windows.forEach((win) => {
      if (!win.isDestroyed()) {
        win.webContents.send(channel, { percent });
      }
    });
  };

  // 获取列信息
  ipcMain.handle("data:getColumns", async (event, filePath) => {
    try {
      const result = await FileService.parseFile(filePath);
      logService.info("Got columns", { filePath, columns: result.columns });
      return result.columns;
    } catch (error) {
      logService.error("Get columns failed", error);
      throw error;
    }
  });

  // 查找相似列名
  ipcMain.handle("data:findSimilarColumns", async (event, cols1, cols2) => {
    try {
      const suggestions = MatchService.findSimilarColumns(cols1, cols2);
      logService.info("Found similar columns", { count: suggestions.length });
      return suggestions;
    } catch (error) {
      logService.error("Find similar columns failed", error);
      throw error;
    }
  });

  // 执行数据匹配（使用 Worker 线程，不阻塞主进程）
  ipcMain.handle("data:match", async (event, params) => {
    let transactionId = null;

    try {
      logService.info("Starting data match", {
        sourceKeyColumn: params.sourceKeyColumn,
        targetKeyColumn: params.targetKeyColumn,
        columnsToMatch: params.columnsToMatch,
        matchMode: params.matchMode,
        sourceRows: params.sourceData?.length,
        targetRows: params.targetData?.length,
      });

      // 开始事务
      transactionId = await transactionService.beginTransaction();
      await transactionService.recordOperation(transactionId, "MATCH_START", {
        sourceKeyColumn: params.sourceKeyColumn,
        targetKeyColumn: params.targetKeyColumn,
        matchMode: params.matchMode,
      });

      // 对于大数据量使用异步 Worker
      const isLargeData =
        (params.sourceData?.length || 0) + (params.targetData?.length || 0) >
        1000;

      let result;
      if (isLargeData) {
        await transactionService.recordOperation(
          transactionId,
          "MATCH_WORKER_START",
          {
            isLargeData: true,
          },
        );
        // 使用 Worker 线程异步处理
        result = await MatchService.matchDataAsync(params, (percent) => {
          sendProgress("data:matchProgress", percent);
        });
      } else {
        // 小数据量直接同步处理
        result = MatchService.matchData(params);
      }

      await transactionService.recordOperation(
        transactionId,
        "MATCH_COMPLETE",
        {
          stats: result.stats,
        },
      );

      // 提交事务
      await transactionService.commitTransaction(transactionId);

      logService.info("Data match completed", {
        stats: result.stats,
        warnings: result.warnings,
      });

      return result;
    } catch (error) {
      logService.error("Data match failed", error);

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

  // 获取预览数据
  ipcMain.handle("data:preview", async (event, params) => {
    try {
      const { data, options } = params;
      const result = MatchService.getPreviewData(data, options);
      return result;
    } catch (error) {
      logService.error("Get preview data failed", error);
      throw error;
    }
  });

  // 取消匹配操作
  ipcMain.handle("data:cancelMatch", async () => {
    try {
      const cancelled = MatchService.cancelMatch();
      logService.info("Match cancellation requested", { cancelled });
      return { cancelled };
    } catch (error) {
      logService.error("Cancel match failed", error);
      throw error;
    }
  });
}

module.exports = { setupDataHandlers };
