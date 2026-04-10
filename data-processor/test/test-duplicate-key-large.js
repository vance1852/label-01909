/**
 * 重复主键测试 - 模拟大数据量场景（触发 Worker 线程）
 * 运行: node test/test-duplicate-key-large.js
 */

const { MatchService } = require("../electron/services/matchService");

console.log("=== 重复主键匹配稳定性测试 (大数据量 Worker 版本) ===\n");

// 创建大数据量，触发 Worker 线程 (需要 > 1000 条)
// 源数据：包含重复主键
const sourceData = [];
for (let i = 0; i < 600; i++) {
  // 每个 key 重复 3 次，共 200 个唯一 key
  const key = `KEY_${Math.floor(i / 3)}`;
  const val = `value_${i}`; // i 越大，值越靠后
  sourceData.push({ id: key, val: val });
}

// 目标数据：需要匹配这些 key
const targetData = [];
for (let i = 0; i < 500; i++) {
  targetData.push({ id: `KEY_${i}`, name: `Target ${i}` });
}

console.log(`源数据: ${sourceData.length} 条 (每个key重复3次)`);
console.log(`目标数据: ${targetData.length} 条`);
console.log(`总数据量: ${sourceData.length + targetData.length} 条 (触发 Worker)`);

console.log("\n期望结果:");
console.log("  每个 key 应该取最后一条记录的值 (索引最大的)");
console.log("  例如: KEY_0 -> value_2, KEY_1 -> value_5, ...");

// 运行多次测试，验证结果稳定性
const runCount = 5;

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

      // 验证几个特定的 key
      const testKeys = ["KEY_0", "KEY_1", "KEY_10", "KEY_50", "KEY_100"];
      let runPassed = true;

      for (const key of testKeys) {
        const row = result.data.find((r) => r.id === key);
        const keyIndex = parseInt(key.split("_")[1]);
        const expectedVal = `value_${keyIndex * 3 + 2}`; // 每个 key 的第 3 条 (索引 2)

        if (row.val !== expectedVal) {
          console.log(`\n❌ 第 ${run} 次运行失败:`);
          console.log(`   ${key}.val = ${row.val} (期望: ${expectedVal})`);
          runPassed = false;
          allPassed = false;
        }
      }

      if (runPassed) {
        process.stdout.write(`✅ 第 ${run} 次运行通过\r`);
      }
    } catch (err) {
      console.log(`\n❌ 第 ${run} 次运行出错: ${err.message}`);
      allPassed = false;
    }
  }

  console.log("\n");

  if (allPassed) {
    console.log(`✅ 所有 ${runCount} 次运行都通过！大数据量 Worker 版本重复主键处理稳定。`);
    process.exit(0);
  } else {
    console.log("❌ 测试失败，大数据量 Worker 版本重复主键处理仍不稳定。");
    process.exit(1);
  }
}

runTests();
