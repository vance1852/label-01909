const { parentPort, workerData } = require("worker_threads");

/**
 * 计算编辑距离
 */
function levenshteinDistance(str1, str2) {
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
 * 计算相似度
 */
function similarity(str1, str2) {
  if (!str1 || !str2) return 0;
  const s1 = String(str1).toLowerCase().trim();
  const s2 = String(str2).toLowerCase().trim();

  if (s1 === s2) return 1;

  const maxLen = Math.max(s1.length, s2.length);
  if (maxLen === 0) return 1;

  const distance = levenshteinDistance(s1, s2);
  return 1 - distance / maxLen;
}

/**
 * 执行数据匹配
 * 按规范要求：进度反馈每2秒更新一次
 * 支持列名映射：当A/B列名不同时，通过 columnMappings 指定映射关系
 */
function matchData(params) {
  const {
    sourceData,
    targetData,
    sourceKeyColumn,
    targetKeyColumn,
    columnsToMatch,
    columnMappings = {}, // { sourceColumn: targetColumn }
    matchMode = "exact",
    fuzzyThreshold = 0.8,
    duplicateKeyStrategy = "last", // "first" | "last" - 重复主键时取第一条还是最后一条
  } = params;

  const result = [];
  const stats = {
    totalRows: targetData.length,
    matchedRows: 0,
    unmatchedRows: 0,
    supplementedCells: 0,
    nullCells: 0,
  };

  // 创建源数据索引（使用数组保持顺序，处理重复主键）
  const sourceIndex = new Map();
  for (let i = 0; i < sourceData.length; i++) {
    const row = sourceData[i];
    const key = String(row[sourceKeyColumn] || "").trim();
    if (key) {
      // 使用数组存储相同主键的所有记录，保留原始顺序信息
      const keyLower = key.toLowerCase();
      if (!sourceIndex.has(keyLower)) {
        sourceIndex.set(keyLower, []);
      }
      sourceIndex.get(keyLower).push({ row, index: i });
    }
  }
  // 对每个主键，根据策略取第一条或最后一条记录
  const finalSourceIndex = new Map();
  for (const [key, entries] of sourceIndex) {
    // 按索引排序
    entries.sort((a, b) => a.index - b.index);
    // 根据策略选择：first 取第一条，last 取最后一条（默认）
    const selectedEntry = duplicateKeyStrategy === "first"
      ? entries[0]
      : entries[entries.length - 1];
    finalSourceIndex.set(key, selectedEntry.row);
  }

  const totalRows = targetData.length;
  let lastReportedPercent = 0;

  // 按规范要求：每2秒更新一次进度信息
  const PROGRESS_INTERVAL_MS = 2000;
  let lastProgressTime = Date.now();

  // 遍历目标数据进行匹配
  for (let i = 0; i < targetData.length; i++) {
    const targetRow = { ...targetData[i] };
    const targetKey = String(targetRow[targetKeyColumn] || "").trim();

    let matchedSourceRow = null;
    let matchType = null;

    if (targetKey) {
      if (matchMode === "exact") {
        matchedSourceRow = finalSourceIndex.get(targetKey.toLowerCase());
        if (matchedSourceRow) {
          matchType = "exact";
        }
      } else {
        let bestMatch = null;
        let bestSimilarity = 0;

        for (const [sourceKey, sourceRow] of finalSourceIndex) {
          const sim = similarity(targetKey, sourceKey);
          if (sim >= fuzzyThreshold && sim > bestSimilarity) {
            bestSimilarity = sim;
            bestMatch = sourceRow;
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
        // 按规范要求：未匹配数据统一用空值补充
        // 无论目标列原本是否有值，都强制置空
        targetRow[targetCol] = null;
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

    // 按规范要求：每2秒更新一次进度信息
    const currentTime = Date.now();
    const percent = Math.floor(((i + 1) / totalRows) * 100);

    if (
      currentTime - lastProgressTime >= PROGRESS_INTERVAL_MS ||
      percent === 100
    ) {
      if (percent > lastReportedPercent || percent === 100) {
        lastReportedPercent = percent;
        lastProgressTime = currentTime;
        parentPort.postMessage({ type: "progress", percent });
      }
    }
  }

  stats.matchRate =
    stats.totalRows > 0
      ? Math.round((stats.matchedRows / stats.totalRows) * 100)
      : 0;

  return {
    data: result,
    stats,
    warnings:
      stats.matchRate < 80
        ? [
            {
              type: "LOW_MATCH_RATE",
              message: `Match rate is ${stats.matchRate}%, which is below 80%. Please check if the key columns are correctly selected.`,
            },
          ]
        : [],
  };
}

// 执行匹配
const result = matchData(workerData);
parentPort.postMessage({ type: "result", data: result });
