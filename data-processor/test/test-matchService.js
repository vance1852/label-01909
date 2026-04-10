/**
 * MatchService 完整测试
 * 覆盖：编辑距离、相似度计算、精确匹配、模糊匹配、边界情况、错误提示
 * 运行: node test/test-matchService.js
 */

const { MatchService } = require("../electron/services/matchService");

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

// ==================== 编辑距离测试 ====================
section("编辑距离计算");

assert(
  MatchService.levenshteinDistance("", "") === 0,
  "两个空字符串距离为0"
);
assert(
  MatchService.levenshteinDistance("abc", "") === 3,
  "空字符串与'abc'距离为3"
);
assert(
  MatchService.levenshteinDistance("", "xyz") === 3,
  "'xyz'与空字符串距离为3"
);
assert(
  MatchService.levenshteinDistance("abc", "abc") === 0,
  "相同字符串距离为0"
);
assert(
  MatchService.levenshteinDistance("abc", "abd") === 1,
  "一个字符不同距离为1"
);
assert(
  MatchService.levenshteinDistance("kitten", "sitting") === 3,
  "kitten→sitting距离为3"
);
assert(
  MatchService.levenshteinDistance("张三", "张三同学") === 2,
  "中文字符：'张三'→'张三同学'距离为2"
);
assert(
  MatchService.levenshteinDistance("employee_id", "emp_id") === 5,
  "列名相似度：employee_id→emp_id"
);

// ==================== 相似度计算测试 ====================
section("相似度计算");

assert(
  MatchService.similarity("abc", "abc") === 1,
  "完全相同字符串相似度为1"
);
assert(
  MatchService.similarity("ABC", "abc") === 1,
  "大小写不敏感：ABC与abc相似度为1"
);
assert(
  MatchService.similarity(" abc ", "abc") === 1,
  "前后空格自动去除"
);
assert(
  MatchService.similarity("", "") === 0,
  "两个空字符串相似度为0（空字符串视为无效输入）"
);
assert(
  MatchService.similarity(null, "abc") === 0,
  "null与字符串相似度为0"
);
assert(
  MatchService.similarity("abc", null) === 0,
  "字符串与null相似度为0"
);
assert(
  MatchService.similarity(null, null) === 0,
  "两个null相似度为0"
);
assert(
  MatchService.similarity(123, "123") === 1,
  "数字与字符串自动转换后相似度为1"
);

const sim1 = MatchService.similarity("张三", "张三同学");
assert(sim1 > 0.4 && sim1 < 0.7, `中文模糊相似度：张三≈张三同学 (${(sim1 * 100).toFixed(0)}%)`);

const sim2 = MatchService.similarity("employee_id", "emp_id");
assert(sim2 > 0.4 && sim2 < 0.8, `列名相似度：employee_id≈emp_id (${(sim2 * 100).toFixed(0)}%)`);

// ==================== 相似列名检测测试 ====================
section("相似列名检测");

const cols1 = ["employee_id", "full_name", "department", "salary", "email"];
const cols2 = ["emp_id", "name", "dept", "wage", "email_address"];

const similar = MatchService.findSimilarColumns(cols1, cols2, 0.4);
assert(similar.length > 0, `检测到 ${similar.length} 对相似列名`);

// 完全相同的列名不应出现在相似列表中（similarity < 1 的条件）
const exactMatch = similar.find(
  (s) => s.column1 === "department" && s.column2 === "dept"
);
// department 和 dept 应该被检测到
assert(
  similar.some((s) => s.column1 === "full_name" || s.column2 === "name"),
  "检测到 full_name ≈ name"
);

// 按相似度降序排列
for (let i = 1; i < similar.length; i++) {
  assert(
    similar[i].similarity <= similar[i - 1].similarity,
    `结果按相似度降序排列 (${i})`
  );
}

// 空列名数组
const emptySimilar = MatchService.findSimilarColumns([], cols2);
assert(emptySimilar.length === 0, "空列名数组返回空结果");

// 阈值为1时不应返回任何结果（因为 sim < 1 的条件）
const strictSimilar = MatchService.findSimilarColumns(cols1, cols2, 1.0);
assert(strictSimilar.length === 0, "阈值为1.0时无相似列名");

// ==================== 精确匹配测试 ====================
section("精确匹配 — 基本功能");

const sourceData = [
  { id: "A001", name: "张三", score: 90, grade: "A" },
  { id: "A002", name: "李四", score: 85, grade: "B" },
  { id: "A003", name: "王五", score: 78, grade: "C" },
  { id: "A004", name: "赵六", score: 92, grade: "A" },
];

const targetData = [
  { id: "A001", class: "一班", teacher: "刘老师" },
  { id: "A002", class: "二班", teacher: "陈老师" },
  { id: "A005", class: "三班", teacher: "王老师" },
  { id: "A003", class: "一班", teacher: "刘老师" },
];

const exactResult = MatchService.matchData({
  sourceData,
  targetData,
  sourceKeyColumn: "id",
  targetKeyColumn: "id",
  columnsToMatch: ["name", "score", "grade"],
  matchMode: "exact",
});

assert(exactResult.data.length === 4, "结果行数等于目标文件行数");
assert(exactResult.stats.totalRows === 4, "统计总行数正确");
assert(exactResult.stats.matchedRows === 3, "匹配成功3行 (A001, A002, A003)");
assert(exactResult.stats.unmatchedRows === 1, "未匹配1行 (A005)");
assert(exactResult.stats.matchRate === 75, "匹配率75%");

// 验证数据正确性
const row1 = exactResult.data.find((r) => r.id === "A001");
assert(row1.name === "张三", "A001的name正确补充为'张三'");
assert(row1.score === 90, "A001的score正确补充为90");
assert(row1.grade === "A", "A001的grade正确补充为'A'");
assert(row1.class === "一班", "A001的原始数据class保持不变");
assert(row1.teacher === "刘老师", "A001的原始数据teacher保持不变");

// 验证未匹配行
const row5 = exactResult.data.find((r) => r.id === "A005");
assert(row5.name === null, "A005未匹配，name为null");
assert(row5.score === null, "A005未匹配，score为null");
assert(row5.class === "三班", "A005的原始数据保持不变");

// 验证 __matchInfo
assert(row1.__matchInfo.matched === true, "A001的matchInfo.matched为true");
assert(row1.__matchInfo.matchType === "exact", "A001的matchType为exact");
assert(
  row1.__matchInfo.supplementedColumns.includes("name"),
  "A001的supplementedColumns包含name"
);
assert(row5.__matchInfo.matched === false, "A005的matchInfo.matched为false");
assert(
  row5.__matchInfo.nullColumns.includes("name"),
  "A005的nullColumns包含name"
);

// ==================== 精确匹配 — 顺序保持 ====================
section("精确匹配 — 目标文件顺序保持");

assert(exactResult.data[0].id === "A001", "第1行保持为A001");
assert(exactResult.data[1].id === "A002", "第2行保持为A002");
assert(exactResult.data[2].id === "A005", "第3行保持为A005");
assert(exactResult.data[3].id === "A003", "第4行保持为A003");

// ==================== 精确匹配 — 大小写不敏感 ====================
section("精确匹配 — 大小写不敏感");

const caseResult = MatchService.matchData({
  sourceData: [{ key: "abc", val: 1 }],
  targetData: [{ key: "ABC" }, { key: "Abc" }, { key: "abc" }],
  sourceKeyColumn: "key",
  targetKeyColumn: "key",
  columnsToMatch: ["val"],
  matchMode: "exact",
});

assert(caseResult.stats.matchedRows === 3, "大小写不同的key全部匹配成功");

// ==================== 精确匹配 — 前后空格处理 ====================
section("精确匹配 — 前后空格处理");

const spaceResult = MatchService.matchData({
  sourceData: [{ key: " hello ", val: 42 }],
  targetData: [{ key: "hello" }],
  sourceKeyColumn: "key",
  targetKeyColumn: "key",
  columnsToMatch: ["val"],
  matchMode: "exact",
});

assert(spaceResult.stats.matchedRows === 1, "前后空格自动trim后匹配成功");

// ==================== 模糊匹配测试 ====================
section("模糊匹配");

const fuzzyResult = MatchService.matchData({
  sourceData: [
    { name: "张三", score: 90 },
    { name: "李四", score: 85 },
    { name: "王五", score: 78 },
  ],
  targetData: [
    { student_name: "张三同学" },
    { student_name: "李四" },
    { student_name: "赵六" },
  ],
  sourceKeyColumn: "name",
  targetKeyColumn: "student_name",
  columnsToMatch: ["score"],
  matchMode: "fuzzy",
  fuzzyThreshold: 0.5,
});

const liSi = fuzzyResult.data.find((r) => r.student_name === "李四");
assert(liSi && liSi.score === 85, "李四精确匹配成功，score=85");

const zhaoLiu = fuzzyResult.data.find((r) => r.student_name === "赵六");
assert(zhaoLiu && zhaoLiu.score === null, "赵六无匹配，score为null");

// ==================== 模糊匹配 — 阈值控制 ====================
section("模糊匹配 — 阈值控制");

const highThreshold = MatchService.matchData({
  sourceData: [{ name: "张三", val: 1 }],
  targetData: [{ name: "张三同学" }],
  sourceKeyColumn: "name",
  targetKeyColumn: "name",
  columnsToMatch: ["val"],
  matchMode: "fuzzy",
  fuzzyThreshold: 0.99,
});

assert(
  highThreshold.stats.matchedRows === 0,
  "阈值0.99时'张三'与'张三同学'不匹配"
);

const lowThreshold = MatchService.matchData({
  sourceData: [{ name: "张三", val: 1 }],
  targetData: [{ name: "张三同学" }],
  sourceKeyColumn: "name",
  targetKeyColumn: "name",
  columnsToMatch: ["val"],
  matchMode: "fuzzy",
  fuzzyThreshold: 0.3,
});

assert(
  lowThreshold.stats.matchedRows === 1,
  "阈值0.3时'张三'与'张三同学'匹配成功"
);

// ==================== 低匹配率警告 ====================
section("低匹配率警告");

const lowMatchResult = MatchService.matchData({
  sourceData: [{ id: "X", val: 1 }],
  targetData: [
    { id: "A" }, { id: "B" }, { id: "C" }, { id: "D" }, { id: "E" },
  ],
  sourceKeyColumn: "id",
  targetKeyColumn: "id",
  columnsToMatch: ["val"],
  matchMode: "exact",
});

assert(lowMatchResult.stats.matchRate === 0, "匹配率为0%");
assert(lowMatchResult.warnings.length > 0, "生成低匹配率警告");
assert(
  lowMatchResult.warnings[0].type === "LOW_MATCH_RATE",
  "警告类型为LOW_MATCH_RATE"
);

// 匹配率>=80%时不应有警告
const highMatchResult = MatchService.matchData({
  sourceData: [
    { id: "A", val: 1 }, { id: "B", val: 2 }, { id: "C", val: 3 },
    { id: "D", val: 4 }, { id: "E", val: 5 },
  ],
  targetData: [
    { id: "A" }, { id: "B" }, { id: "C" }, { id: "D" }, { id: "E" },
  ],
  sourceKeyColumn: "id",
  targetKeyColumn: "id",
  columnsToMatch: ["val"],
  matchMode: "exact",
});

assert(highMatchResult.stats.matchRate === 100, "匹配率100%");
assert(highMatchResult.warnings.length === 0, "100%匹配率无警告");

// ==================== 边界情况 ====================
section("边界情况");

// 空数据
const emptyResult = MatchService.matchData({
  sourceData: [],
  targetData: [],
  sourceKeyColumn: "id",
  targetKeyColumn: "id",
  columnsToMatch: ["val"],
  matchMode: "exact",
});

assert(emptyResult.data.length === 0, "空数据返回空结果");
assert(emptyResult.stats.totalRows === 0, "空数据总行数为0");
assert(emptyResult.stats.matchRate === 0, "空数据匹配率为0");

// 源数据为空，目标有数据
const noSourceResult = MatchService.matchData({
  sourceData: [],
  targetData: [{ id: "A" }, { id: "B" }],
  sourceKeyColumn: "id",
  targetKeyColumn: "id",
  columnsToMatch: ["val"],
  matchMode: "exact",
});

assert(noSourceResult.data.length === 2, "源数据为空时目标数据全部保留");
assert(noSourceResult.stats.unmatchedRows === 2, "全部未匹配");
assert(noSourceResult.data[0].val === null, "补充列全部为null");

// 主键为空值的行
const nullKeyResult = MatchService.matchData({
  sourceData: [{ id: "", val: 1 }, { id: null, val: 2 }],
  targetData: [{ id: "" }, { id: null }],
  sourceKeyColumn: "id",
  targetKeyColumn: "id",
  columnsToMatch: ["val"],
  matchMode: "exact",
});

assert(
  nullKeyResult.stats.unmatchedRows === 2,
  "空主键行不参与匹配，全部未匹配"
);

// 多列补充
const multiColResult = MatchService.matchData({
  sourceData: [{ id: "A", c1: "v1", c2: "v2", c3: "v3", c4: "v4" }],
  targetData: [{ id: "A" }],
  sourceKeyColumn: "id",
  targetKeyColumn: "id",
  columnsToMatch: ["c1", "c2", "c3", "c4"],
  matchMode: "exact",
});

assert(multiColResult.data[0].c1 === "v1", "多列补充：c1正确");
assert(multiColResult.data[0].c2 === "v2", "多列补充：c2正确");
assert(multiColResult.data[0].c3 === "v3", "多列补充：c3正确");
assert(multiColResult.data[0].c4 === "v4", "多列补充：c4正确");
assert(multiColResult.stats.supplementedCells === 4, "补充单元格数为4");

// 源数据中有重复主键（取最后一个）
const dupKeyResult = MatchService.matchData({
  sourceData: [
    { id: "A", val: "first" },
    { id: "A", val: "second" },
  ],
  targetData: [{ id: "A" }],
  sourceKeyColumn: "id",
  targetKeyColumn: "id",
  columnsToMatch: ["val"],
  matchMode: "exact",
});

assert(
  dupKeyResult.data[0].val === "second",
  "默认策略：重复主键取最后一条记录的值"
);
assert(
  dupKeyResult.warnings.length === 1,
  "重复主键产生警告信息"
);
assert(
  dupKeyResult.warnings[0].type === "DUPLICATE_SOURCE_KEYS",
  "警告类型为DUPLICATE_SOURCE_KEYS"
);
assert(
  dupKeyResult.warnings[0].strategy === "keepLast",
  "警告中包含策略信息：keepLast"
);
assert(
  dupKeyResult.warnings[0].duplicateCount === 1,
  "正确统计重复主键数量"
);

// 重复主键策略：keepFirst（保留第一条）
const dupKeyFirstResult = MatchService.matchData({
  sourceData: [
    { id: "A", val: "first" },
    { id: "A", val: "second" },
    { id: "A", val: "third" },
  ],
  targetData: [{ id: "A" }],
  sourceKeyColumn: "id",
  targetKeyColumn: "id",
  columnsToMatch: ["val"],
  matchMode: "exact",
  duplicateKeyStrategy: "keepFirst",
});

assert(
  dupKeyFirstResult.data[0].val === "first",
  "keepFirst策略：重复主键取第一条记录的值"
);
assert(
  dupKeyFirstResult.warnings[0].strategy === "keepFirst",
  "警告中包含策略信息：keepFirst"
);

// 测试警告合并：重复主键警告 + 低匹配率警告应该同时出现
const bothWarningsResult = MatchService.matchData({
  sourceData: [
    { id: "X", val: "first_X" },  // 不匹配的主键
    { id: "X", val: "second_X" }, // 不匹配的重复主键
  ],
  targetData: [
    { id: "A" }, { id: "B" }, { id: "C" }, { id: "D" }, { id: "E" },
  ],
  sourceKeyColumn: "id",
  targetKeyColumn: "id",
  columnsToMatch: ["val"],
  matchMode: "exact",
});

assert(
  bothWarningsResult.warnings.length === 2,
  "重复主键警告 + 低匹配率警告：两个警告都应该出现"
);
const warningTypes = bothWarningsResult.warnings.map(w => w.type).sort();
assert(
  warningTypes[0] === "DUPLICATE_SOURCE_KEYS" && warningTypes[1] === "LOW_MATCH_RATE",
  "两个警告类型正确：DUPLICATE_SOURCE_KEYS 和 LOW_MATCH_RATE"
);
assert(
  bothWarningsResult.warnings.find(w => w.type === "DUPLICATE_SOURCE_KEYS").duplicateCount === 1,
  "包含重复主键数量统计"
);

// ==================== 预览数据分页测试 ====================
section("预览数据分页");

const previewData = Array.from({ length: 120 }, (_, i) => ({
  id: i + 1,
  name: `item_${i + 1}`,
}));

const page1 = MatchService.getPreviewData(previewData, {
  page: 1,
  pageSize: 50,
});
assert(page1.data.length === 50, "第1页返回50条");
assert(page1.pagination.total === 120, "总数120");
assert(page1.pagination.totalPages === 3, "共3页");

const page3 = MatchService.getPreviewData(previewData, {
  page: 3,
  pageSize: 50,
});
assert(page3.data.length === 20, "第3页返回20条");

// 超出范围的页码
const pageOut = MatchService.getPreviewData(previewData, {
  page: 10,
  pageSize: 50,
});
assert(pageOut.data.length === 0, "超出范围的页码返回空数据");

// ==================== 汇总 ====================
console.log("\n========================================");
console.log(`  MatchService 测试结果: ${passed} 通过, ${failed} 失败`);
console.log("========================================");
process.exit(failed > 0 ? 1 : 0);
