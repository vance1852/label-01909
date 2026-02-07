const { MatchService } = require("../services/matchService");
const { FileService } = require("../services/fileService");

function setupDataHandlers(ipcMain, logService) {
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

  // 执行数据匹配
  ipcMain.handle("data:match", async (event, params) => {
    try {
      logService.info("Starting data match", {
        sourceKeyColumn: params.sourceKeyColumn,
        targetKeyColumn: params.targetKeyColumn,
        columnsToMatch: params.columnsToMatch,
        matchMode: params.matchMode,
      });

      const result = MatchService.matchData(params);

      logService.info("Data match completed", {
        stats: result.stats,
        warnings: result.warnings,
      });

      return result;
    } catch (error) {
      logService.error("Data match failed", error);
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
}

module.exports = { setupDataHandlers };
