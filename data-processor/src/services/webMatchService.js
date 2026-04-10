/**
 * Browser-based match service replicating electron/services/matchService.js
 */

export function levenshteinDistance(str1, str2) {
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

export function similarity(str1, str2) {
  if (!str1 || !str2) return 0;
  const s1 = String(str1).toLowerCase().trim();
  const s2 = String(str2).toLowerCase().trim();
  if (s1 === s2) return 1;
  const maxLen = Math.max(s1.length, s2.length);
  if (maxLen === 0) return 1;
  return 1 - levenshteinDistance(s1, s2) / maxLen;
}

export function findSimilarColumns(columns1, columns2, threshold = 0.6) {
  const suggestions = [];
  for (const col1 of columns1) {
    for (const col2 of columns2) {
      const sim = similarity(col1, col2);
      if (sim >= threshold && sim < 1) {
        suggestions.push({ column1: col1, column2: col2, similarity: sim });
      }
    }
  }
  return suggestions.sort((a, b) => b.similarity - a.similarity);
}

export function matchData(params) {
  const {
    sourceData,
    targetData,
    sourceKeyColumn,
    targetKeyColumn,
    columnsToMatch,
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

  // Build source index (use array to maintain order, handle duplicate keys)
  const sourceIndex = new Map();
  for (let i = 0; i < sourceData.length; i++) {
    const row = sourceData[i];
    const key = String(row[sourceKeyColumn] || "").trim();
    if (key) {
      // Store all records with the same key in an array, preserving original order
      const keyLower = key.toLowerCase();
      if (!sourceIndex.has(keyLower)) {
        sourceIndex.set(keyLower, []);
      }
      sourceIndex.get(keyLower).push({ row, index: i });
    }
  }
  // For each key, select first or last record based on strategy
  const finalSourceIndex = new Map();
  for (const [key, entries] of sourceIndex) {
    // Sort by index
    entries.sort((a, b) => a.index - b.index);
    // Select based on strategy: first takes first entry, last takes last entry (default)
    const selectedEntry = duplicateKeyStrategy === "first"
      ? entries[0]
      : entries[entries.length - 1];
    finalSourceIndex.set(key, selectedEntry.row);
  }

  for (let i = 0; i < targetData.length; i++) {
    const targetRow = { ...targetData[i] };
    const targetKey = String(targetRow[targetKeyColumn] || "").trim();

    let matchedSourceRow = null;
    let matchType = null;

    if (targetKey) {
      if (matchMode === "exact") {
        matchedSourceRow = finalSourceIndex.get(targetKey.toLowerCase());
        if (matchedSourceRow) matchType = "exact";
      } else {
        let bestMatch = null;
        let bestSim = 0;
        for (const [sourceKey, sourceRow] of finalSourceIndex) {
          const sim = similarity(targetKey, sourceKey);
          if (sim >= fuzzyThreshold && sim > bestSim) {
            bestSim = sim;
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

    if (matchedSourceRow) stats.matchedRows++;
    else stats.unmatchedRows++;

    result.push(targetRow);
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
              message: `Match rate is ${stats.matchRate}%`,
            },
          ]
        : [],
  };
}
