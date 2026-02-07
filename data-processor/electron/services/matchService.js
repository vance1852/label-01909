const _ = require("lodash");

class MatchService {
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
   * 执行数据匹配
   */
  static matchData(params) {
    const {
      sourceData, // 文件A的数据
      targetData, // 文件B的数据
      sourceKeyColumn, // 文件A的主键列
      targetKeyColumn, // 文件B的主键列
      columnsToMatch, // 需要从A匹配到B的列
      matchMode = "exact", // 匹配模式：exact 或 fuzzy
      fuzzyThreshold = 0.8, // 模糊匹配阈值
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

    // 遍历目标数据进行匹配
    for (let i = 0; i < targetData.length; i++) {
      const targetRow = { ...targetData[i] };
      const targetKey = String(targetRow[targetKeyColumn] || "").trim();

      let matchedSourceRow = null;
      let matchType = null;

      if (targetKey) {
        if (matchMode === "exact") {
          // 精确匹配
          matchedSourceRow = sourceIndex.get(targetKey.toLowerCase());
          if (matchedSourceRow) {
            matchType = "exact";
          }
        } else {
          // 模糊匹配
          let bestMatch = null;
          let bestSimilarity = 0;

          for (const [sourceKey, sourceRow] of sourceIndex) {
            const sim = this.similarity(targetKey, sourceKey);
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

      // 标记补充的数据
      const supplementedColumns = [];
      const nullColumns = [];

      // 补充数据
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

      // 添加元数据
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

    // 计算匹配率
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

    // 应用筛选
    for (const [column, value] of Object.entries(filters)) {
      if (value !== undefined && value !== null && value !== "") {
        filteredData = filteredData.filter((row) => {
          const cellValue = String(row[column] || "").toLowerCase();
          return cellValue.includes(String(value).toLowerCase());
        });
      }
    }

    // 应用排序
    if (sortColumn) {
      filteredData = _.orderBy(filteredData, [sortColumn], [sortOrder]);
    }

    // 分页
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
