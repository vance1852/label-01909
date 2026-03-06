/**
 * 全量测试运行器
 * 按顺序执行所有测试套件，汇总结果
 * 运行: node test/run-all-tests.js
 */

const { execSync } = require("child_process");
const path = require("path");

const tests = [
  { name: "MatchService 单元测试", file: "test-matchService.js" },
  { name: "FileService 单元测试", file: "test-fileService.js" },
  { name: "BackupService 单元测试", file: "test-backupService.js" },
  { name: "LogService 单元测试", file: "test-logService.js" },
  { name: "Web MatchService 一致性测试", file: "test-webMatchService.js" },
  { name: "端到端集成测试", file: "test-integration.js" },
];

console.log("╔══════════════════════════════════════════╗");
console.log("║       数据处理工具 — 全量测试运行        ║");
console.log("╚══════════════════════════════════════════╝\n");

let totalPassed = 0;
let totalFailed = 0;
const results = [];

for (const test of tests) {
  console.log(`\n${"=".repeat(50)}`);
  console.log(`▶ 运行: ${test.name}`);
  console.log(`${"=".repeat(50)}`);

  const testPath = path.join(__dirname, test.file);

  try {
    const output = execSync(`node "${testPath}"`, {
      encoding: "utf-8",
      stdio: "pipe",
      timeout: 120000, // 2分钟超时
    });
    console.log(output);

    // 解析结果
    const match = output.match(/(\d+) 通过, (\d+) 失败/);
    if (match) {
      const p = parseInt(match[1]);
      const f = parseInt(match[2]);
      totalPassed += p;
      totalFailed += f;
      results.push({ name: test.name, passed: p, failed: f, status: f === 0 ? "✅" : "❌" });
    } else {
      results.push({ name: test.name, passed: 0, failed: 0, status: "✅" });
    }
  } catch (err) {
    console.log(err.stdout || "");
    console.log(err.stderr || "");

    // 尝试解析部分结果
    const output = (err.stdout || "") + (err.stderr || "");
    const match = output.match(/(\d+) 通过, (\d+) 失败/);
    if (match) {
      const p = parseInt(match[1]);
      const f = parseInt(match[2]);
      totalPassed += p;
      totalFailed += f;
      results.push({ name: test.name, passed: p, failed: f, status: "❌" });
    } else {
      totalFailed++;
      results.push({ name: test.name, passed: 0, failed: 1, status: "💥 崩溃" });
    }
  }
}

// 汇总报告
console.log(`\n\n${"═".repeat(50)}`);
console.log("  全量测试汇总报告");
console.log(`${"═".repeat(50)}`);
console.log("");

const maxNameLen = Math.max(...results.map((r) => r.name.length));
for (const r of results) {
  const name = r.name.padEnd(maxNameLen + 2);
  console.log(`  ${r.status} ${name} ${r.passed} 通过, ${r.failed} 失败`);
}

console.log("");
console.log(`${"─".repeat(50)}`);
console.log(`  总计: ${totalPassed} 通过, ${totalFailed} 失败`);
console.log(`${"─".repeat(50)}`);

if (totalFailed > 0) {
  console.log("\n  ⚠️  有测试未通过，请检查上方详细输出\n");
  process.exit(1);
} else {
  console.log("\n  🎉 全部测试通过\n");
  process.exit(0);
}
