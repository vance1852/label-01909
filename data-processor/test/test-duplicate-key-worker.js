/**
 * 重复主键测试 - 验证 Worker 线程版本
 * 运行: node test/test-duplicate-key-worker.js
 */

const { MatchService } = require("../electron/services/matchService");

console.log("=== 重复主键匹配稳定性测试 (Worker 版本) ===\n");

// 测试数据：源数据中有重复主键
const sourceData = [
  { id: "A", val: "first" },
  { id: "A", val: "second" },
  { id: "A", val: "third" },
  { id: "B", val: "B-first" },
  { id: "B", val: "B-second" },
];

const targetData = [
  { id: "A", name: "Target A" },
  { id: "B", name: "Target B" },
];

console.log("源数据:");
sourceData.forEach((row, i) => console.log(`  [${i}] id=${row.id}, val=${row.val}`));

console.log("\n目标数据:");
targetData.forEach((row, i) => console.log(`  [${i}] id=${row.id}, name=${row.name}`));

console.log("\n期望结果:");
console.log("  A -> val=third (最后一条)");
console.log("  B -> val=B-second (最后一条)");

// 运行多次测试，验证结果稳定性
const runCount = 10;

async function runTests() {
  let allPassed = true;

  for (let run = 1; run <= runCount; run++) {
    try {
      const result = await MatchService.matchDataAsync({
        sourceData,
        targetData,
        sourceKeyColumn: "id",
        targetKeyColumn: "id",
        columnsToMatch: ["val"],
        matchMode: "exact",
      });

      const rowA = result.data.find((r) => r.id === "A");
      const rowB = result.data.find((r) => r.id === "B");

      const aCorrect = rowA.val === "third";
      const bCorrect = rowB.val === "B-second";

      if (!aCorrect || !bCorrect) {
        console.log(`\n❌ 第 ${run} 次运行失败:`);
        console.log(`   A.val = ${rowA.val} (期望: third)`);
        console.log(`   B.val = ${rowB.val} (期望: B-second)`);
        allPassed = false;
      } else {
        process.stdout.write(`✅ 第 ${run} 次运行通过\r`);
      }
    } catch (err) {
      console.log(`\n❌ 第 ${run} 次运行出错: ${err.message}`);
      allPassed = false;
    }
  }

  console.log("\n");

  if (allPassed) {
    console.log(`✅ 所有 ${runCount} 次运行都通过！Worker 版本重复主键处理稳定。`);
    console.log("   规则：相同主键时，取源数据中最后一条记录的值。");
    process.exit(0);
  } else {
    console.log("❌ 测试失败，Worker 版本重复主键处理仍不稳定。");
    process.exit(1);
  }
}

runTests();
