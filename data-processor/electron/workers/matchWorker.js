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
 */
function matchData(params) {
  const {
    sourceData,
    targetData,
    sourceKeyColumn,
    targetKeyColumn,
    columnsToMatch,
    matchMode = "exact",
    fuzzyThreshold = 0.8,
  } = params;

  const result = [];
  const stats = {
    totalRows: targetData.length,
    matchedRows: 0,
    unmatchedRows: 0,
    supplementedCells: 0,
    nullCells: 0,
  };

  // 创建源数据索引
  const sourceIndex = new Map();
  for (const row of sourceData) {
    const key = String(row[sourceKeyColumn] || "").trim();
    if (key) {
      sourceIndex.set(key.toLowerCase(), row);
    }
  }

  const totalRows = targetData.length;
  let lastReportedPercent = 0;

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

    for (const col of columnsToMatch) {
      if (
        matchedSourceRow &&
        matchedSourceRow[col] !== undefined &&
        matchedSourceRow[col] !== null
      ) {
        targetRow[col] = matchedSourceRow[col];
        supplementedColumns.push(col);
        stats.supplementedCells++;
      } else {
        targetRow[col] = null;
        nullColumns.push(col);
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

    // 报告进度
    const percent = Math.floor(((i + 1) / totalRows) * 100);
    if (percent > lastReportedPercent) {
      lastReportedPercent = percent;
      parentPort.postMessage({ type: "progress", percent });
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
