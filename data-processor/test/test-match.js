/**
 * 数据匹配功能测试脚本
 * 运行: node test/test-match.js
 */

const { MatchService } = require("../electron/services/matchService");
const { FileService } = require("../electron/services/fileService");
const path = require("path");

const testDataDir = path.join(__dirname, "../../test-data");

async function runTests() {
  console.log("========================================");
  console.log("  数据处理功能测试");
  console.log("========================================\n");

  let passed = 0;
  let failed = 0;

  // 测试1: Excel 文件解析
  console.log("【测试1】Excel 文件解析");
  try {
    const sourceFile = path.join(testDataDir, "source_employees.xlsx");
    const result = await FileService.parseFile(sourceFile);

    console.log(`  - 解析记录数: ${result.data.length}`);
    console.log(`  - 列数: ${result.columns.length}`);
    console.log(`  - 列名: ${result.columns.slice(0, 5).join(", ")}...`);

    if (result.data.length === 15 && result.columns.includes("employee_id")) {
      console.log("  ✅ 通过\n");
      passed++;
    } else {
      console.log("  ❌ 失败: 数据不符合预期\n");
      failed++;
    }
  } catch (error) {
    console.log(`  ❌ 失败: ${error.message}\n`);
    failed++;
  }

  // 测试2: CSV 文件解析
  console.log("【测试2】CSV 文件解析");
  try {
    const csvFile = path.join(testDataDir, "file_a_source.csv");
    const result = await FileService.parseFile(csvFile);

    console.log(`  - 解析记录数: ${result.data.length}`);
    console.log(`  - 列数: ${result.columns.length}`);

    if (result.data.length === 25) {
      console.log("  ✅ 通过\n");
      passed++;
    } else {
      console.log("  ❌ 失败: 数据不符合预期\n");
      failed++;
    }
  } catch (error) {
    console.log(`  ❌ 失败: ${error.message}\n`);
    failed++;
  }

  // 测试3: 精确匹配
  console.log("【测试3】精确匹配功能");
  try {
    const sourceFile = path.join(testDataDir, "source_employees.xlsx");
    const targetFile = path.join(testDataDir, "target_employees.xlsx");

    const sourceData = (await FileService.parseFile(sourceFile)).data;
    const targetData = (await FileService.parseFile(targetFile)).data;

    const result = MatchService.matchData({
      sourceData,
      targetData,
      sourceKeyColumn: "employee_id",
      targetKeyColumn: "employee_id",
      columnsToMatch: ["salary", "email", "phone", "performance_score"],
      matchMode: "exact",
    });

    console.log(`  - 总行数: ${result.stats.totalRows}`);
    console.log(`  - 匹配成功: ${result.stats.matchedRows}`);
    console.log(`  - 未匹配: ${result.stats.unmatchedRows}`);
    console.log(`  - 匹配率: ${result.stats.matchRate}%`);

    // 验证 EMP001 的数据被正确补充
    const emp001 = result.data.find((r) => r.employee_id === "EMP001");
    const hasCorrectData =
      emp001 &&
      String(emp001.salary) === "25000" &&
      emp001.email === "zhangsan@company.com";

    // 验证 EMP016 未匹配（新员工）
    const emp016 = result.data.find((r) => r.employee_id === "EMP016");
    const hasNullData = emp016 && emp016.salary === null;

    if (result.stats.matchedRows === 10 && hasCorrectData && hasNullData) {
      console.log("  ✅ 通过\n");
      passed++;
    } else {
      console.log("  ❌ 失败: 匹配结果不符合预期\n");
      failed++;
    }
  } catch (error) {
    console.log(`  ❌ 失败: ${error.message}\n`);
    failed++;
  }

  // 测试4: 模糊匹配
  console.log("【测试4】模糊匹配功能");
  try {
    const sourceData = [
      { name: "张三", score: 90 },
      { name: "李四", score: 85 },
      { name: "王五", score: 88 },
    ];

    const targetData = [
      { student_name: "张三同学", class: "A" },
      { student_name: "李四", class: "B" },
      { student_name: "赵六", class: "C" },
    ];

    const result = MatchService.matchData({
      sourceData,
      targetData,
      sourceKeyColumn: "name",
      targetKeyColumn: "student_name",
      columnsToMatch: ["score"],
      matchMode: "fuzzy",
      fuzzyThreshold: 0.5,
    });

    console.log(`  - 匹配成功: ${result.stats.matchedRows}`);
    console.log(`  - 未匹配: ${result.stats.unmatchedRows}`);

    // 李四 精确匹配成功
    const lisi = result.data.find((r) => r.student_name === "李四");
    const exactMatched = lisi && lisi.score === 85;

    if (result.stats.matchedRows >= 1 && exactMatched) {
      console.log("  ✅ 通过\n");
      passed++;
    } else {
      console.log("  ❌ 失败: 模糊匹配结果不符合预期\n");
      failed++;
    }
  } catch (error) {
    console.log(`  ❌ 失败: ${error.message}\n`);
    failed++;
  }

  // 测试5: 相似列名检测
  console.log("【测试5】相似列名检测");
  try {
    const cols1 = ["employee_id", "full_name", "department", "salary"];
    const cols2 = ["emp_id", "name", "dept", "wage"];

    const similar = MatchService.findSimilarColumns(cols1, cols2, 0.4);

    console.log(`  - 检测到相似列: ${similar.length} 对`);
    similar.forEach((s) => {
      console.log(
        `    ${s.column1} ≈ ${s.column2} (${Math.round(s.similarity * 100)}%)`,
      );
    });

    if (similar.length > 0) {
      console.log("  ✅ 通过\n");
      passed++;
    } else {
      console.log("  ❌ 失败: 未检测到相似列\n");
      failed++;
    }
  } catch (error) {
    console.log(`  ❌ 失败: ${error.message}\n`);
    failed++;
  }

  // 测试6: 文件验证
  console.log("【测试6】文件格式验证");
  try {
    const validFile = path.join(testDataDir, "source_employees.xlsx");
    const validResult = FileService.validateFile(validFile);

    console.log(`  - Excel文件验证: ${validResult.valid ? "通过" : "失败"}`);

    // 测试不存在的文件
    const invalidResult = FileService.validateFile("/nonexistent/file.txt");
    console.log(
      `  - 不存在文件验证: ${!invalidResult.valid ? "正确拒绝" : "错误通过"}`,
    );

    if (validResult.valid && !invalidResult.valid) {
      console.log("  ✅ 通过\n");
      passed++;
    } else {
      console.log("  ❌ 失败\n");
      failed++;
    }
  } catch (error) {
    console.log(`  ❌ 失败: ${error.message}\n`);
    failed++;
  }

  // 测试7: 低匹配率警告
  console.log("【测试7】低匹配率警告");
  try {
    const sourceData = [{ id: "A", value: 1 }];
    const targetData = [
      { id: "X", name: "test1" },
      { id: "Y", name: "test2" },
      { id: "Z", name: "test3" },
    ];

    const result = MatchService.matchData({
      sourceData,
      targetData,
      sourceKeyColumn: "id",
      targetKeyColumn: "id",
      columnsToMatch: ["value"],
      matchMode: "exact",
    });

    console.log(`  - 匹配率: ${result.stats.matchRate}%`);
    console.log(`  - 警告数: ${result.warnings.length}`);

    if (result.stats.matchRate < 80 && result.warnings.length > 0) {
      console.log("  ✅ 通过\n");
      passed++;
    } else {
      console.log("  ❌ 失败: 未生成低匹配率警告\n");
      failed++;
    }
  } catch (error) {
    console.log(`  ❌ 失败: ${error.message}\n`);
    failed++;
  }

  // 汇总
  console.log("========================================");
  console.log(`  测试结果: ${passed} 通过, ${failed} 失败`);
  console.log("========================================");

  process.exit(failed > 0 ? 1 : 0);
}

runTests().catch(console.error);
