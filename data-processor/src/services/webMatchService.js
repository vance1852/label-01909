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
          dp[i - 1][j - 1] + 1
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

  // Build source index - support duplicate key strategy
  const sourceIndex = new Map();
  const duplicateKeys = new Set(); // Track duplicate keys
  for (const row of sourceData) {
    const key = String(row[sourceKeyColumn] || "").trim();
    if (key) {
      const lowerKey = key.toLowerCase();
      if (sourceIndex.has(lowerKey)) {
        duplicateKeys.add(key); // Record duplicate key
        // Decide whether to overwrite based on strategy
        if (duplicateKeyStrategy === "keepLast") {
          sourceIndex.set(lowerKey, row); // Keep last: continue overwriting
        }
        // For "keepFirst": don't overwrite, keep first record
      } else {
        sourceIndex.set(lowerKey, row);
      }
    }
  }

  // Build warnings array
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

  for (let i = 0; i < targetData.length; i++) {
    const targetRow = { ...targetData[i] };
    const targetKey = String(targetRow[targetKeyColumn] || "").trim();

    let matchedSourceRow = null;
    let matchType = null;

    if (targetKey) {
      if (matchMode === "exact") {
        matchedSourceRow = sourceIndex.get(targetKey.toLowerCase());
        if (matchedSourceRow) matchType = "exact";
      } else {
        let bestMatch = null;
        let bestSim = 0;
        for (const [sourceKey, sourceRow] of sourceIndex) {
          const sim = similarity(targetKey, sourceKey);
          if (sim >= fuzzyThreshold) {
            const shouldUpdate = duplicateKeyStrategy === "keepLast"
              ? sim >= bestSim  // keepLast: overwrite on same similarity (use last)
              : sim > bestSim;  // keepFirst: don't overwrite on same similarity (keep first)
            if (shouldUpdate) {
              bestSim = sim;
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

  // Add LOW_MATCH_RATE warning - merge with existing warnings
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
