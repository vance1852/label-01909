/**
 * LogService 完整测试
 * 覆盖：日志写入、日志级别、日志格式、日志清理、错误对象处理
 * 运行: node test/test-logService.js
 */

const { LogService } = require("../electron/services/logService");
const path = require("path");
const fs = require("fs-extra");
const os = require("os");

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
  const tmpDir = path.join(os.tmpdir(), "dp-log-test-" + Date.now());
  const logDir = path.join(tmpDir, "logs");

  const service = new LogService(logDir);
  await service.init();

  // ==================== 初始化测试 ====================
  section("日志服务初始化");

  assert(await fs.pathExists(logDir), "日志目录已创建");
  assert(service.currentLogFile !== null, "当前日志文件路径已设置");
  assert(
    service.currentLogFile.includes("app-"),
    "日志文件名包含'app-'前缀"
  );
  assert(
    service.currentLogFile.endsWith(".log"),
    "日志文件以.log结尾"
  );

  // ==================== 日志写入测试 ====================
  section("日志写入 — 各级别");

  await service.info("这是一条INFO日志");
  await service.warn("这是一条WARN日志");
  await service.error("这是一条ERROR日志");
  await service.debug("这是一条DEBUG日志");

  const logContent = await fs.readFile(service.currentLogFile, "utf-8");
  assert(logContent.includes("[INFO]"), "日志包含INFO级别");
  assert(logContent.includes("[WARN]"), "日志包含WARN级别");
  assert(logContent.includes("[ERROR]"), "日志包含ERROR级别");
  assert(logContent.includes("[DEBUG]"), "日志包含DEBUG级别");
  assert(logContent.includes("这是一条INFO日志"), "INFO日志内容正确");
  assert(logContent.includes("这是一条WARN日志"), "WARN日志内容正确");

  // ==================== 日志格式测试 ====================
  section("日志格式");

  // 验证时间戳格式 [YYYY-MM-DD HH:mm:ss.SSS]
  const timestampRegex = /\[\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3}\]/;
  assert(timestampRegex.test(logContent), "日志包含正确格式的时间戳");

  // ==================== 带数据的日志 ====================
  section("日志写入 — 附加数据");

  await service.info("带对象数据", { key: "value", count: 42 });
  const logContent2 = await fs.readFile(service.currentLogFile, "utf-8");
  assert(logContent2.includes('"key": "value"'), "对象数据被JSON序列化");
  assert(logContent2.includes('"count": 42'), "数字数据正确记录");

  await service.info("带字符串数据", "simple string data");
  const logContent3 = await fs.readFile(service.currentLogFile, "utf-8");
  assert(logContent3.includes("simple string data"), "字符串数据正确记录");

  // ==================== Error 对象处理 ====================
  section("日志写入 — Error对象");

  const testError = new Error("测试错误信息");
  await service.error("捕获到错误", testError);
  const logContent4 = await fs.readFile(service.currentLogFile, "utf-8");
  assert(logContent4.includes("测试错误信息"), "Error.message被记录");
  assert(logContent4.includes("Stack:"), "Error.stack被记录");

  // ==================== 日志文件按日分割 ====================
  section("日志文件按日分割");

  // 当前日志文件名应包含今天的日期
  const today = new Date().toISOString().split("T")[0]; // YYYY-MM-DD
  assert(
    service.currentLogFile.includes(today),
    `日志文件名包含今天日期: ${today}`
  );

  // ==================== 日志清理测试 ====================
  section("日志清理 — 保留最近30天");

  // 创建一些模拟的旧日志文件
  const oldDate1 = "2024-01-01";
  const oldDate2 = "2024-01-15";
  const recentDate = new Date().toISOString().split("T")[0];

  await fs.writeFile(path.join(logDir, `app-${oldDate1}.log`), "old log 1");
  await fs.writeFile(path.join(logDir, `app-${oldDate2}.log`), "old log 2");

  await service.cleanOldLogs(30);

  const oldLog1Exists = await fs.pathExists(
    path.join(logDir, `app-${oldDate1}.log`)
  );
  const oldLog2Exists = await fs.pathExists(
    path.join(logDir, `app-${oldDate2}.log`)
  );
  const currentLogExists = await fs.pathExists(
    path.join(logDir, `app-${recentDate}.log`)
  );

  assert(!oldLog1Exists, "2024-01-01的旧日志已被清理");
  assert(!oldLog2Exists, "2024-01-15的旧日志已被清理");
  assert(currentLogExists, "今天的日志保留");

  // ==================== 格式化消息测试 ====================
  section("消息格式化");

  const formatted = service.formatMessage("INFO", "test message", null);
  assert(formatted.includes("[INFO]"), "格式化消息包含级别");
  assert(formatted.includes("test message"), "格式化消息包含内容");
  assert(formatted.endsWith("\n"), "格式化消息以换行结尾");

  const formattedWithData = service.formatMessage("ERROR", "error msg", {
    code: 500,
  });
  assert(formattedWithData.includes("Data:"), "带数据的格式化消息包含Data标签");

  // ==================== 清理 ====================
  await fs.remove(tmpDir);

  // ==================== 汇总 ====================
  console.log("\n========================================");
  console.log(`  LogService 测试结果: ${passed} 通过, ${failed} 失败`);
  console.log("========================================");
  process.exit(failed > 0 ? 1 : 0);
}

runTests().catch((err) => {
  console.error("测试执行失败:", err);
  process.exit(1);
});
