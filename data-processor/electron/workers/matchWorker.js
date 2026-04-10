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
        matchedSourceRow = sourceIndex.get(targetKey.toLowerCase());
        if (matchedSourceRow) {
          matchType = "exact";
        }
      } else {
        let bestMatch = null;
        let bestSimilarity = 0;

        for (const [sourceKey, sourceRow] of sourceIndex) {
          const sim = similarity(targetKey, sourceKey);
          if (sim >= fuzzyThreshold) {
            const shouldUpdate = duplicateKeyStrategy === "keepLast"
              ? sim >= bestSimilarity  // keepLast: 相同相似度时覆盖（用最后一条）
              : sim > bestSimilarity;  // keepFirst: 相同相似度时不覆盖（保留第一条）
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
    
    if (currentTime - lastProgressTime >= PROGRESS_INTERVAL_MS || percent === 100) {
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

// 执行匹配
const result = matchData(workerData);
parentPort.postMessage({ type: "result", data: result });
