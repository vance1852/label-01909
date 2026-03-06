/**
 * 端到端集成测试
 * 使用真实测试数据验证完整的文件解析→匹配→导出流程
 * 运行: node test/test-integration.js
 */

const { MatchService } = require("../electron/services/matchService");
const { FileService } = require("../electron/services/fileService");
const { BackupService } = require("../electron/services/backupService");
const { LogService } = require("../electron/services/logService");
const path = require("path");
const fs = require("fs-extra");
const os = require("os");

const testDataDir = path.join(__dirname, "../../test-data");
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

async function runTests() {
  const tmpDir = path.join(os.tmpdir(), "dp-integration-test-" + Date.now());
  await fs.ensureDir(tmpDir);

  // ==================== 场景1: 员工数据 Excel→Excel ====================
  section("场景1: 员工数据 Excel 匹配与导出");

  const sourceXlsx = path.join(testDataDir, "source_employees.xlsx");
  const targetXlsx = path.join(testDataDir, "target_employees.xlsx");

  const sourceData = await FileService.parseFile(sourceXlsx);
  const targetData = await FileService.parseFile(targetXlsx);

  assert(sourceData.data.length > 0, `源文件解析: ${sourceData.data.length}行`);
  assert(targetData.data.length > 0, `目标文件解析: ${targetData.data.length}行`);
  assert(
    sourceData.columns.includes("employee_id"),
    "源文件包含employee_id列"
  );
  assert(
    targetData.columns.includes("employee_id"),
    "目标文件包含employee_id列"
  );

  const matchResult = MatchService.matchData({
    sourceData: sourceData.data,
    targetData: targetData.data,
    sourceKeyColumn: "employee_id",
    targetKeyColumn: "employee_id",
    columnsToMatch: ["salary", "email", "phone", "performance_score"],
    matchMode: "exact",
  });

  assert(
    matchResult.stats.totalRows === targetData.data.length,
    "匹配结果行数等于目标文件行数"
  );
  assert(matchResult.stats.matchedRows > 0, `匹配成功: ${matchResult.stats.matchedRows}行`);
  assert(
    matchResult.stats.matchRate > 0,
    `匹配率: ${matchResult.stats.matchRate}%`
  );

  // 验证匹配的数据正确性
  const emp001 = matchResult.data.find((r) => r.employee_id === "EMP001");
  if (emp001) {
    assert(emp001.salary !== null, "EMP001的salary已补充");
    assert(emp001.email !== null, "EMP001的email已补充");
    assert(
      emp001.__matchInfo.matched === true,
      "EMP001的matchInfo标记为已匹配"
    );
    assert(
      emp001.__matchInfo.supplementedColumns.length > 0,
      "EMP001有补充列记录"
    );
  }

  // 导出为Excel
  const exportPath1 = path.join(tmpDir, "employees_result.xlsx");
  const allColumns = [
    ...targetData.columns,
    ...["salary", "email", "phone", "performance_score"].filter(
      (c) => !targetData.columns.includes(c)
    ),
  ];

  const cleanData = matchResult.data.map((row) => {
    const clean = { ...row };
    delete clean.__matchInfo;
    delete clean.__rowIndex;
    return clean;
  });

  await FileService.exportFile(cleanData, {
    format: "xlsx",
    filePath: exportPath1,
    columns: allColumns,
  });

  assert(await fs.pathExists(exportPath1), "Excel导出文件已生成");

  // 验证导出文件可以被重新解析
  const reparse1 = await FileService.parseFile(exportPath1);
  assert(
    reparse1.data.length === matchResult.data.length,
    "导出文件行数与匹配结果一致"
  );

  // ==================== 场景2: 员工数据 CSV→CSV ====================
  section("场景2: 员工数据 CSV 匹配与导出");

  const sourceCsv = path.join(testDataDir, "file_a_source.csv");
  const targetCsv = path.join(testDataDir, "file_b_target.csv");

  const csvSource = await FileService.parseFile(sourceCsv);
  const csvTarget = await FileService.parseFile(targetCsv);

  assert(csvSource.data.length === 25, `CSV源文件: ${csvSource.data.length}行`);
  assert(csvTarget.data.length === 22, `CSV目标文件: ${csvTarget.data.length}行`);

  const csvMatch = MatchService.matchData({
    sourceData: csvSource.data,
    targetData: csvTarget.data,
    sourceKeyColumn: "employee_id",
    targetKeyColumn: "employee_id",
    columnsToMatch: ["salary", "hire_date", "email", "phone", "performance_score", "manager_id", "location"],
    matchMode: "exact",
  });

  assert(csvMatch.stats.totalRows === 22, "CSV匹配总行数22");
  assert(csvMatch.stats.matchedRows > 0, `CSV匹配成功: ${csvMatch.stats.matchedRows}行`);

  // 验证新员工（EMP026-EMP030）未匹配
  const newEmp = csvMatch.data.find((r) => r.employee_id === "EMP026");
  if (newEmp) {
    assert(newEmp.salary === null, "新员工EMP026的salary为null");
    assert(newEmp.__matchInfo.matched === false, "新员工标记为未匹配");
    assert(
      newEmp.__matchInfo.nullColumns.length > 0,
      "新员工有nullColumns记录"
    );
  }

  // 验证顺序保持
  assert(
    csvMatch.data[0].employee_id === csvTarget.data[0].employee_id,
    "第1行顺序保持"
  );
  assert(
    csvMatch.data[csvMatch.data.length - 1].employee_id ===
      csvTarget.data[csvTarget.data.length - 1].employee_id,
    "最后一行顺序保持"
  );

  // 验证原始数据不被修改
  assert(
    csvMatch.data[0].project_name !== undefined,
    "原始列project_name保留"
  );
  assert(
    csvMatch.data[0].project_role !== undefined,
    "原始列project_role保留"
  );

  // 导出为CSV
  const exportPath2 = path.join(tmpDir, "employees_result.csv");
  const csvClean = csvMatch.data.map((row) => {
    const clean = { ...row };
    delete clean.__matchInfo;
    delete clean.__rowIndex;
    return clean;
  });

  const csvAllCols = [
    ...csvTarget.columns,
    ...["salary", "hire_date", "email", "phone", "performance_score", "manager_id", "location"].filter(
      (c) => !csvTarget.columns.includes(c)
    ),
  ];

  await FileService.exportFile(csvClean, {
    format: "csv",
    filePath: exportPath2,
    columns: csvAllCols,
    delimiter: ",",
  });

  assert(await fs.pathExists(exportPath2), "CSV导出文件已生成");

  // ==================== 场景3: 学生数据 — 模糊匹配 ====================
  section("场景3: 学生数据 — 模糊匹配（列名不同）");

  const studentsSource = path.join(testDataDir, "file_a_students_source.csv");
  const studentsTarget = path.join(testDataDir, "file_b_students_target.csv");

  const stuSource = await FileService.parseFile(studentsSource);
  const stuTarget = await FileService.parseFile(studentsTarget);

  assert(stuSource.data.length === 20, `学生源数据: ${stuSource.data.length}行`);
  assert(stuTarget.data.length === 23, `学生目标数据: ${stuTarget.data.length}行`);

  // 相似列名检测
  const similarCols = MatchService.findSimilarColumns(
    stuSource.columns,
    stuTarget.columns,
    0.4
  );
  assert(similarCols.length > 0, `检测到 ${similarCols.length} 对相似列名`);
  console.log("    相似列名:");
  similarCols.slice(0, 5).forEach((s) => {
    console.log(
      `      ${s.column1} ≈ ${s.column2} (${Math.round(s.similarity * 100)}%)`
    );
  });

  // 使用student_id/id作为主键进行精确匹配
  const stuMatch = MatchService.matchData({
    sourceData: stuSource.data,
    targetData: stuTarget.data,
    sourceKeyColumn: "student_id",
    targetKeyColumn: "id",
    columnsToMatch: [
      "math_score", "english_score", "chinese_score",
      "physics_score", "chemistry_score", "biology_score",
      "total_score", "rank", "teacher_comment",
    ],
    matchMode: "exact",
  });

  assert(stuMatch.stats.matchedRows === 20, `学生匹配成功: ${stuMatch.stats.matchedRows}行`);
  assert(stuMatch.stats.unmatchedRows === 3, `学生未匹配: ${stuMatch.stats.unmatchedRows}行（新生和转学生）`);

  // 验证张伟的成绩被正确补充
  const zhangWei = stuMatch.data.find((r) => r.id === "STU2024001");
  if (zhangWei) {
    assert(String(zhangWei.math_score) === "142", "张伟数学成绩142");
    assert(zhangWei.teacher_comment !== null, "张伟的教师评语已补充");
    assert(zhangWei.attendance_rate === "98.5%", "张伟的原始出勤率保持不变");
  }

  // 验证新生未匹配
  const newStudent = stuMatch.data.find((r) => r.id === "STU2024021");
  if (newStudent) {
    assert(newStudent.math_score === null, "新生甲的数学成绩为null");
    assert(newStudent.name === "新生甲", "新生甲的原始数据保持不变");
  }

  // ==================== 场景4: 产品-销售数据 — 跨表匹配 ====================
  section("场景4: 产品-销售数据 — 跨表匹配");

  const productsFile = path.join(testDataDir, "file_a_products.csv");
  const salesFile = path.join(testDataDir, "file_b_sales.csv");

  const products = await FileService.parseFile(productsFile);
  const sales = await FileService.parseFile(salesFile);

  assert(products.data.length === 20, `产品数据: ${products.data.length}行`);
  assert(sales.data.length === 35, `销售数据: ${sales.data.length}行`);

  const salesMatch = MatchService.matchData({
    sourceData: products.data,
    targetData: sales.data,
    sourceKeyColumn: "product_code",
    targetKeyColumn: "product_code",
    columnsToMatch: ["product_name", "category", "brand", "unit_price", "cost_price"],
    matchMode: "exact",
  });

  assert(salesMatch.stats.totalRows === 35, "销售匹配总行数35");
  assert(salesMatch.stats.matchedRows > 0, `销售匹配成功: ${salesMatch.stats.matchedRows}行`);
  assert(salesMatch.stats.unmatchedRows > 0, `销售未匹配: ${salesMatch.stats.unmatchedRows}行（不存在的SKU）`);

  // 验证已知产品的数据补充
  const order1 = salesMatch.data.find(
    (r) => r.order_id === "ORD-20240101-001"
  );
  if (order1) {
    assert(order1.product_name === "智能手表Pro", "订单1的产品名称正确");
    assert(order1.category === "电子产品", "订单1的分类正确");
    assert(String(order1.unit_price).startsWith("2999"), "订单1的单价正确");
    assert(order1.shipping_address !== undefined, "订单1的原始地址保留");
  }

  // 验证不存在的SKU
  const unknownSku = salesMatch.data.find(
    (r) => r.product_code === "SKU-99999"
  );
  if (unknownSku) {
    assert(unknownSku.product_name === null, "不存在的SKU产品名为null");
    assert(unknownSku.unit_price === null, "不存在的SKU单价为null");
  }

  // 低匹配率检查
  if (salesMatch.stats.matchRate < 80) {
    assert(
      salesMatch.warnings.length > 0,
      "匹配率低于80%时有警告提示"
    );
  }

  // ==================== 场景5: 备份 + 匹配 + 导出完整流程 ====================
  section("场景5: 完整流程 — 备份→匹配→导出");

  const backupDir = path.join(tmpDir, "backups");
  const backupService = new BackupService(backupDir);
  await backupService.init();

  // 1. 备份源文件
  const backup = await backupService.createBackup(sourceCsv);
  assert(backup.id !== undefined, "源文件备份成功");

  // 2. 执行匹配（复用场景2的结果）
  assert(csvMatch.stats.totalRows > 0, "匹配已完成");

  // 3. 导出结果
  const finalExport = path.join(tmpDir, "final_output.xlsx");
  await FileService.exportFile(csvClean, {
    format: "xlsx",
    filePath: finalExport,
    columns: csvAllCols,
  });
  assert(await fs.pathExists(finalExport), "最终导出文件已生成");

  // 4. 验证导出文件
  const finalReparse = await FileService.parseFile(finalExport);
  assert(
    finalReparse.data.length === csvMatch.data.length,
    "最终导出行数正确"
  );

  // 5. 验证备份可恢复
  const restored = await backupService.restoreBackup(backup.id);
  assert(restored.data !== undefined, "备份可成功恢复");

  // ==================== 场景6: 匹配统计验证 ====================
  section("场景6: 匹配统计完整性验证");

  // 验证所有场景的统计数据一致性
  function verifyStats(stats, label) {
    assert(
      stats.matchedRows + stats.unmatchedRows === stats.totalRows,
      `${label}: 匹配+未匹配=总行数`
    );
    assert(
      stats.matchRate >= 0 && stats.matchRate <= 100,
      `${label}: 匹配率在0-100之间 (${stats.matchRate}%)`
    );
    assert(
      stats.supplementedCells >= 0,
      `${label}: 补充单元格数>=0 (${stats.supplementedCells})`
    );
    assert(
      stats.nullCells >= 0,
      `${label}: 空值单元格数>=0 (${stats.nullCells})`
    );
  }

  verifyStats(matchResult.stats, "员工Excel");
  verifyStats(csvMatch.stats, "员工CSV");
  verifyStats(stuMatch.stats, "学生");
  verifyStats(salesMatch.stats, "产品销售");

  // ==================== 场景7: 文件名生成验证 ====================
  section("场景7: 导出文件名生成");

  const name1 = FileService.generateSuggestedFileName("employees.xlsx", "xlsx");
  assert(name1.includes("employees_supplemented_"), "文件名包含原始名和supplemented");
  assert(/\d{8}_\d{6}/.test(name1), "文件名包含时间戳");
  assert(name1.endsWith(".xlsx"), "文件名扩展名正确");

  const name2 = FileService.generateSuggestedFileName("学生成绩.csv", "csv");
  assert(name2.includes("学生成绩_supplemented_"), "中文文件名正确处理");
  assert(name2.endsWith(".csv"), "CSV扩展名正确");

  // ==================== 清理 ====================
  await fs.remove(tmpDir);

  // ==================== 汇总 ====================
  console.log("\n========================================");
  console.log(`  集成测试结果: ${passed} 通过, ${failed} 失败`);
  console.log("========================================");
  process.exit(failed > 0 ? 1 : 0);
}

runTests().catch((err) => {
  console.error("测试执行失败:", err);
  process.exit(1);
});
