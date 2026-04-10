const { Worker } = require("worker_threads");
const path = require("path");

// 保存当前运行的 Worker 引用，用于取消操作
let currentWorker = null;

class MatchService {
  /**
   * 取消当前正在运行的匹配任务
   * @returns {boolean} 是否成功取消
   */
  static cancelMatch() {
    if (currentWorker) {
      currentWorker.terminate();
      currentWorker = null;
      return true;
    }
    return false;
  }

  /**
   * 检查是否有正在运行的匹配任务
   */
  static isMatchRunning() {
    return currentWorker !== null;
  }
  /**
   * 计算编辑距离（Levenshtein Distance）
   */
  static levenshteinDistance(str1, str2) {
    const m = str1.length;
    const n = str2.length;
    const dp = Array(m + 1)
      .fill(null)
      .map(() => Array(n + 1).fill(0));

    for (let i = 0; i <= m; i++) dp[i][0] = i;
    for (let j = 0; j <= n; j++) dp[0][j] = j;

    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        if (str1[i - 1] === str2[j - 1]) {
          dp[i][j] = dp[i - 1][j - 1];
        } else {
          dp[i][j] = Math.min(
            dp[i - 1][j] + 1,
            dp[i][j - 1] + 1,
            dp[i - 1][j - 1] + 1,
          );
        }
      }
    }

    return dp[m][n];
  }

  /**
   * 计算相似度（0-1）
   */
  static similarity(str1, str2) {
    if (!str1 || !str2) return 0;
    const s1 = String(str1).toLowerCase().trim();
    const s2 = String(str2).toLowerCase().trim();

    if (s1 === s2) return 1;

    const maxLen = Math.max(s1.length, s2.length);
    if (maxLen === 0) return 1;

    const distance = this.levenshteinDistance(s1, s2);
    return 1 - distance / maxLen;
  }

  /**
   * 查找相似列名
   */
  static findSimilarColumns(columns1, columns2, threshold = 0.6) {
    const suggestions = [];

    for (const col1 of columns1) {
      for (const col2 of columns2) {
        const sim = this.similarity(col1, col2);
        if (sim >= threshold && sim < 1) {
          suggestions.push({
            column1: col1,
            column2: col2,
            similarity: sim,
          });
        }
      }
    }

    return suggestions.sort((a, b) => b.similarity - a.similarity);
  }

  /**
   * 使用 Worker 线程执行数据匹配（异步，不阻塞主进程）
   * 包含30分钟超时控制，支持取消操作
   */
  static matchDataAsync(params, onProgress = null) {
    return new Promise((resolve, reject) => {
      const workerPath = path.join(__dirname, "../workers/matchWorker.js");

      const worker = new Worker(workerPath, {
        workerData: params,
      });

      // 保存 worker 引用，用于取消操作
      currentWorker = worker;

      // 30分钟超时控制 (1800000ms)
      const TIMEOUT_MS = 30 * 60 * 1000;
      const timeoutId = setTimeout(() => {
        currentWorker = null;
        worker.terminate();
        reject(
          new Error(
            `Processing timeout: exceeded ${TIMEOUT_MS / 60000} minutes limit`,
          ),
        );
      }, TIMEOUT_MS);

      worker.on("message", (message) => {
        if (message.type === "progress" && onProgress) {
          onProgress(message.percent);
        } else if (message.type === "result") {
          clearTimeout(timeoutId);
          currentWorker = null;
          resolve(message.data);
        }
      });

      worker.on("error", (err) => {
        clearTimeout(timeoutId);
        currentWorker = null;
        reject(err);
      });

      worker.on("exit", (code) => {
        clearTimeout(timeoutId);
        currentWorker = null;
        if (code !== 0) {
          reject(new Error(`Worker stopped with exit code ${code}`));
        }
      });
    });
  }

  /**
   * 同步执行数据匹配（用于小数据量或测试）
   * 支持列名映射：当A/B列名不同时，通过 columnMappings 指定映射关系
   *
   * 新增: duplicateKeyStrategy 重复主键策略
   * - "keepLast": 保留最后一条（默认，向后兼容）
   * - "keepFirst": 保留第一条
   * 同时会检测重复主键并产生警告
   */
  static matchData(params) {
    const {
      sourceData,
      targetData,
      sourceKeyColumn,
      targetKeyColumn,
      columnsToMatch,
      columnMappings = {}, // { sourceColumn: targetColumn }
      matchMode = "exact",
      fuzzyThreshold = 0.8,
      duplicateKeyStrategy = "keepLast", // "keepLast" | "keepFirst"
    } = params;

    const result = [];
    const stats = {
      totalRows: targetData.length,
      matchedRows: 0,
      unmatchedRows: 0,
      supplementedCells: 0,
      nullCells: 0,
    };

    // 创建源数据索引 - 支持重复主键策略
    const sourceIndex = new Map();
    const duplicateKeys = new Set(); // 记录有重复的主键
    for (const row of sourceData) {
      const key = String(row[sourceKeyColumn] || "").trim();
      if (key) {
        const lowerKey = key.toLowerCase();
        if (sourceIndex.has(lowerKey)) {
          duplicateKeys.add(key); // 记录重复主键
          // 根据策略决定是否覆盖
          if (duplicateKeyStrategy === "keepLast") {
            sourceIndex.set(lowerKey, row); // 保留最后一条：继续覆盖
          }
          // duplicateKeyStrategy === "keepFirst" 时不覆盖，保留第一条
        } else {
          sourceIndex.set(lowerKey, row);
        }
      }
    }

    // 构建重复主键警告信息
    const warnings = [];
    if (duplicateKeys.size > 0) {
      const sampleKeys = Array.from(duplicateKeys).slice(0, 5);
      warnings.push({
        type: "DUPLICATE_SOURCE_KEYS",
        message: `Found ${duplicateKeys.size} duplicate primary key(s) in source data. Using "${duplicateKeyStrategy}" strategy: ${duplicateKeyStrategy === "keepFirst" ? "first" : "last"} record will be used. Consider deduplicating source data first.`,
        duplicateCount: duplicateKeys.size,
        sampleKeys: sampleKeys,
        strategy: duplicateKeyStrategy,
      });
    }

    // 遍历目标数据进行匹配
    for (let i = 0; i < targetData.length; i++) {
      const targetRow = { ...targetData[i] };
      const targetKey = String(targetRow[targetKeyColumn] || "").trim();

      let matchedSourceRow = null;
      let matchType = null;

      if (targetKey) {
        if (matchMode === "exact") {
          matchedSourceRow = sourceIndex.get(targetKey.toLowerCase());
          if (matchedSourceRow) {
            matchType = "exact";
          }
        } else {
          let bestMatch = null;
          let bestSimilarity = 0;

          for (const [sourceKey, sourceRow] of sourceIndex) {
            const sim = this.similarity(targetKey, sourceKey);
            if (sim >= fuzzyThreshold) {
              const shouldUpdate =
                duplicateKeyStrategy === "keepLast"
                  ? sim >= bestSimilarity // keepLast: 相同相似度时覆盖（用最后一条）
                  : sim > bestSimilarity; // keepFirst: 相同相似度时不覆盖（保留第一条）
              if (shouldUpdate) {
                bestSimilarity = sim;
                bestMatch = sourceRow;
              }
            }
          }

          if (bestMatch) {
            matchedSourceRow = bestMatch;
            matchType = "fuzzy";
          }
        }
      }

      const supplementedColumns = [];
      const nullColumns = [];

      for (const sourceCol of columnsToMatch) {
        // 获取目标列名（如果有映射则使用映射的列名，否则使用同名）
        const targetCol = columnMappings[sourceCol] || sourceCol;

        if (
          matchedSourceRow &&
          matchedSourceRow[sourceCol] !== undefined &&
          matchedSourceRow[sourceCol] !== null
        ) {
          // 将源数据写入目标列（支持列名映射）
          targetRow[targetCol] = matchedSourceRow[sourceCol];
          supplementedColumns.push(targetCol);
          stats.supplementedCells++;
        } else {
          // 如果目标列不存在，设为 null
          if (targetRow[targetCol] === undefined) {
            targetRow[targetCol] = null;
          }
          nullColumns.push(targetCol);
          stats.nullCells++;
        }
      }

      targetRow.__matchInfo = {
        matched: !!matchedSourceRow,
        matchType,
        supplementedColumns,
        nullColumns,
        rowIndex: i,
      };

      if (matchedSourceRow) {
        stats.matchedRows++;
      } else {
        stats.unmatchedRows++;
      }

      result.push(targetRow);
    }

    stats.matchRate =
      stats.totalRows > 0
        ? Math.round((stats.matchedRows / stats.totalRows) * 100)
        : 0;

    // 添加 LOW_MATCH_RATE 警告 - 与已存在的 warnings 合并（不能覆盖）
    if (stats.matchRate < 80) {
      warnings.push({
        type: "LOW_MATCH_RATE",
        message: `Match rate is ${stats.matchRate}%, which is below 80%. Please check if the key columns are correctly selected.`,
      });
    }

    return {
      data: result,
      stats,
      warnings,
    };
  }

  /**
   * 获取预览数据
   */
  static getPreviewData(data, options = {}) {
    const {
      page = 1,
      pageSize = 50,
      sortColumn = null,
      sortOrder = "asc",
      filters = {},
    } = options;

    let filteredData = [...data];

    for (const [column, value] of Object.entries(filters)) {
      if (value !== undefined && value !== null && value !== "") {
        filteredData = filteredData.filter((row) => {
          const cellValue = String(row[column] || "").toLowerCase();
          return cellValue.includes(String(value).toLowerCase());
        });
      }
    }

    if (sortColumn) {
      const _ = require("lodash");
      filteredData = _.orderBy(filteredData, [sortColumn], [sortOrder]);
    }

    const total = filteredData.length;
    const totalPages = Math.ceil(total / pageSize);
    const start = (page - 1) * pageSize;
    const end = start + pageSize;
    const pageData = filteredData.slice(start, end);

    return {
      data: pageData,
      pagination: {
        page,
        pageSize,
        total,
        totalPages,
      },
    };
  }
}

module.exports = { MatchService };
