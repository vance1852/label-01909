/**
 * Web端 MatchService 测试
 * 验证浏览器环境下的匹配逻辑与Electron端完全一致
 * 运行: node test/test-webMatchService.js
 */

// Web端模块使用ES module，这里用动态import
async function runTests() {
  // 由于webMatchService是ESM，需要动态导入
  const {
    levenshteinDistance,
    similarity,
    findSimilarColumns,
    matchData,
  } = await import("../src/services/webMatchService.js");

  let passed = 0;
  let failed = 0;

  function assert(condition, testName, detail = "") {
    if (condition) {
      console.log(`  ✅ ${testName}`);
      passed++;
    } else {
      console.log(`  ❌ ${testName}${detail ? " — " + detail : ""}`);
      failed++;
    }
  }

  function section(title) {
    console.log(`\n【${title}】`);
  }

  // ==================== 编辑距离 ====================
  section("Web端 — 编辑距离");

  assert(levenshteinDistance("", "") === 0, "空字符串距离为0");
  assert(levenshteinDistance("abc", "abc") === 0, "相同字符串距离为0");
  assert(levenshteinDistance("abc", "abd") === 1, "一字之差距离为1");
  assert(levenshteinDistance("kitten", "sitting") === 3, "kitten→sitting=3");
  assert(levenshteinDistance("张三", "张三同学") === 2, "中文编辑距离正确");

  // ==================== 相似度 ====================
  section("Web端 — 相似度计算");

  assert(similarity("abc", "abc") === 1, "完全相同=1");
  assert(similarity("ABC", "abc") === 1, "大小写不敏感");
  assert(similarity(" abc ", "abc") === 1, "自动trim");
  assert(similarity(null, "abc") === 0, "null处理");
  assert(similarity("", "") === 0, "空字符串视为无效输入=0");

  // ==================== 相似列名 ====================
  section("Web端 — 相似列名检测");

  const similar = findSimilarColumns(
    ["employee_id", "full_name", "salary"],
    ["emp_id", "name", "wage"],
    0.4
  );
  assert(similar.length > 0, `检测到 ${similar.length} 对相似列名`);
  assert(
    similar[0].similarity >= similar[similar.length - 1].similarity,
    "按相似度降序排列"
  );

  const emptySimilar = findSimilarColumns([], ["a", "b"]);
  assert(emptySimilar.length === 0, "空列名返回空结果");

  // ==================== 精确匹配 ====================
  section("Web端 — 精确匹配");

  const exactResult = matchData({
    sourceData: [
      { id: "A001", name: "张三", score: 90 },
      { id: "A002", name: "李四", score: 85 },
    ],
    targetData: [
      { id: "A001", class: "一班" },
      { id: "A003", class: "三班" },
    ],
    sourceKeyColumn: "id",
    targetKeyColumn: "id",
    columnsToMatch: ["name", "score"],
    matchMode: "exact",
  });

  assert(exactResult.data.length === 2, "结果行数正确");
  assert(exactResult.stats.matchedRows === 1, "匹配1行");
  assert(exactResult.stats.unmatchedRows === 1, "未匹配1行");
  assert(exactResult.data[0].name === "张三", "A001数据正确补充");
  assert(exactResult.data[1].name === null, "A003未匹配为null");
  assert(exactResult.data[0].__matchInfo.matched === true, "matchInfo正确");
  assert(
    exactResult.data[0].__matchInfo.supplementedColumns.includes("name"),
    "supplementedColumns正确"
  );
  assert(
    exactResult.data[1].__matchInfo.nullColumns.includes("name"),
    "nullColumns正确"
  );

  // ==================== 模糊匹配 ====================
  section("Web端 — 模糊匹配");

  const fuzzyResult = matchData({
    sourceData: [{ name: "张三", val: 1 }],
    targetData: [{ name: "张三同学" }],
    sourceKeyColumn: "name",
    targetKeyColumn: "name",
    columnsToMatch: ["val"],
    matchMode: "fuzzy",
    fuzzyThreshold: 0.3,
  });

  assert(fuzzyResult.stats.matchedRows === 1, "低阈值模糊匹配成功");

  const strictFuzzy = matchData({
    sourceData: [{ name: "张三", val: 1 }],
    targetData: [{ name: "张三同学" }],
    sourceKeyColumn: "name",
    targetKeyColumn: "name",
    columnsToMatch: ["val"],
    matchMode: "fuzzy",
    fuzzyThreshold: 0.99,
  });

  assert(strictFuzzy.stats.matchedRows === 0, "高阈值模糊匹配失败");

  // ==================== 低匹配率警告 ====================
  section("Web端 — 低匹配率警告");

  const lowMatch = matchData({
    sourceData: [{ id: "X", val: 1 }],
    targetData: [{ id: "A" }, { id: "B" }, { id: "C" }],
    sourceKeyColumn: "id",
    targetKeyColumn: "id",
    columnsToMatch: ["val"],
    matchMode: "exact",
  });

  assert(lowMatch.warnings.length > 0, "低匹配率生成警告");
  assert(lowMatch.warnings[0].type === "LOW_MATCH_RATE", "警告类型正确");

  const highMatch = matchData({
    sourceData: [{ id: "A", val: 1 }, { id: "B", val: 2 }],
    targetData: [{ id: "A" }, { id: "B" }],
    sourceKeyColumn: "id",
    targetKeyColumn: "id",
    columnsToMatch: ["val"],
    matchMode: "exact",
  });

  assert(highMatch.warnings.length === 0, "高匹配率无警告");

  // ==================== 边界情况 ====================
  section("Web端 — 边界情况");

  const emptyResult = matchData({
    sourceData: [],
    targetData: [],
    sourceKeyColumn: "id",
    targetKeyColumn: "id",
    columnsToMatch: ["val"],
    matchMode: "exact",
  });
  assert(emptyResult.data.length === 0, "空数据返回空结果");

  const nullKeyResult = matchData({
    sourceData: [{ id: null, val: 1 }],
    targetData: [{ id: null }, { id: "" }],
    sourceKeyColumn: "id",
    targetKeyColumn: "id",
    columnsToMatch: ["val"],
    matchMode: "exact",
  });
  assert(nullKeyResult.stats.unmatchedRows === 2, "空主键不参与匹配");

  // ==================== 与Electron端一致性验证 ====================
  section("Web端与Electron端一致性");

  // 使用相同参数，验证结果一致
  const { MatchService } = require("../electron/services/matchService");

  const testParams = {
    sourceData: [
      { id: "A", c1: "v1", c2: "v2" },
      { id: "B", c1: "v3", c2: "v4" },
      { id: "C", c1: "v5", c2: "v6" },
    ],
    targetData: [
      { id: "A", orig: "x" },
      { id: "D", orig: "y" },
      { id: "B", orig: "z" },
    ],
    sourceKeyColumn: "id",
    targetKeyColumn: "id",
    columnsToMatch: ["c1", "c2"],
    matchMode: "exact",
  };

  const electronResult = MatchService.matchData(testParams);
  const webResult = matchData(testParams);

  assert(
    electronResult.stats.matchedRows === webResult.stats.matchedRows,
    "匹配行数一致"
  );
  assert(
    electronResult.stats.unmatchedRows === webResult.stats.unmatchedRows,
    "未匹配行数一致"
  );
  assert(
    electronResult.stats.matchRate === webResult.stats.matchRate,
    "匹配率一致"
  );
  assert(
    electronResult.stats.supplementedCells === webResult.stats.supplementedCells,
    "补充单元格数一致"
  );
  assert(
    electronResult.stats.nullCells === webResult.stats.nullCells,
    "空值单元格数一致"
  );

  // 逐行验证数据
  for (let i = 0; i < electronResult.data.length; i++) {
    const eRow = electronResult.data[i];
    const wRow = webResult.data[i];
    assert(
      eRow.c1 === wRow.c1 && eRow.c2 === wRow.c2,
      `第${i + 1}行数据一致: c1=${wRow.c1}, c2=${wRow.c2}`
    );
  }

  // 编辑距离一致性
  const testPairs = [
    ["hello", "world"],
    ["张三", "张三同学"],
    ["employee_id", "emp_id"],
    ["", "abc"],
  ];

  for (const [s1, s2] of testPairs) {
    const eDist = MatchService.levenshteinDistance(s1, s2);
    const wDist = levenshteinDistance(s1, s2);
    assert(
      eDist === wDist,
      `编辑距离一致: "${s1}"↔"${s2}" = ${wDist}`
    );
  }

  // ==================== 汇总 ====================
  console.log("\n========================================");
  console.log(`  Web MatchService 测试结果: ${passed} 通过, ${failed} 失败`);
  console.log("========================================");
  process.exit(failed > 0 ? 1 : 0);
}

runTests().catch((err) => {
  console.error("测试执行失败:", err);
  process.exit(1);
});
