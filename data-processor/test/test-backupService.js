/**
 * BackupService 完整测试
 * 覆盖：备份创建、备份恢复、备份列表、过期清理、错误处理
 * 运行: node test/test-backupService.js
 */

const { BackupService } = require("../electron/services/backupService");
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
  const tmpDir = path.join(os.tmpdir(), "dp-backup-test-" + Date.now());
  const backupDir = path.join(tmpDir, "backups");
  const sourceDir = path.join(tmpDir, "source");

  await fs.ensureDir(sourceDir);

  const service = new BackupService(backupDir);
  await service.init();

  // ==================== 初始化测试 ====================
  section("备份服务初始化");

  assert(await fs.pathExists(backupDir), "备份目录已创建");
  assert(
    await fs.pathExists(path.join(backupDir, "metadata.json")),
    "元数据文件已创建"
  );

  const metadata = await service.getMetadata();
  assert(Array.isArray(metadata.backups), "元数据包含backups数组");
  assert(metadata.backups.length === 0, "初始备份列表为空");

  // ==================== 创建备份 — 复制文件 ====================
  section("创建备份 — 复制原始文件");

  const testFile = path.join(sourceDir, "test_data.csv");
  await fs.writeFile(testFile, "id,name\n1,张三\n2,李四");

  const backup1 = await service.createBackup(testFile);
  assert(backup1.id !== undefined, "备份ID已生成");
  assert(backup1.path !== undefined, "备份路径已返回");
  assert(await fs.pathExists(backup1.path), "备份文件已创建");

  // 验证备份内容与原文件一致
  const originalContent = await fs.readFile(testFile, "utf-8");
  const backupContent = await fs.readFile(backup1.path, "utf-8");
  assert(originalContent === backupContent, "备份内容与原文件一致");

  // 验证元数据更新
  const meta1 = await service.getMetadata();
  assert(meta1.backups.length === 1, "元数据记录了1个备份");
  assert(meta1.backups[0].id === backup1.id, "元数据中的ID匹配");
  assert(meta1.backups[0].originalPath === testFile, "元数据中的原始路径正确");
  assert(meta1.backups[0].fileName === "test_data.csv", "元数据中的文件名正确");
  assert(meta1.backups[0].createdAt !== undefined, "元数据包含创建时间");
  assert(meta1.backups[0].expiresAt !== undefined, "元数据包含过期时间");

  // ==================== 创建备份 — 提供数据 ====================
  section("创建备份 — 直接提供数据");

  const dataBackup = await service.createBackup(
    path.join(sourceDir, "virtual_file.json"),
    { key: "value", items: [1, 2, 3] }
  );
  assert(await fs.pathExists(dataBackup.path), "数据备份文件已创建");

  const bufferBackup = await service.createBackup(
    path.join(sourceDir, "binary_file.bin"),
    Buffer.from("binary content")
  );
  assert(await fs.pathExists(bufferBackup.path), "Buffer备份文件已创建");

  // ==================== 多次备份 ====================
  section("多次备份同一文件");

  const backup2 = await service.createBackup(testFile);
  assert(backup2.id !== backup1.id, "第二次备份ID不同");
  assert(await fs.pathExists(backup2.path), "第二次备份文件存在");

  const meta2 = await service.getMetadata();
  assert(meta2.backups.length === 4, "元数据记录了4个备份");

  // ==================== 恢复备份 ====================
  section("恢复备份");

  const restored = await service.restoreBackup(backup1.id);
  assert(restored.path === backup1.path, "恢复的备份路径正确");
  assert(restored.originalPath === testFile, "恢复的原始路径正确");
  assert(Buffer.isBuffer(restored.data), "恢复的数据为Buffer");
  assert(
    restored.data.toString("utf-8") === originalContent,
    "恢复的数据内容正确"
  );

  // 恢复不存在的备份
  try {
    await service.restoreBackup("nonexistent-id");
    assert(false, "恢复不存在的备份应抛出错误");
  } catch (err) {
    assert(
      err.message === "Backup not found",
      "恢复不存在的备份：错误信息友好 — 'Backup not found'"
    );
  }

  // ==================== 列出备份 ====================
  section("列出备份");

  const backupList = await service.listBackups();
  assert(Array.isArray(backupList), "备份列表为数组");
  assert(backupList.length === 4, "备份列表包含4个有效备份");

  // ==================== 清理过期备份 ====================
  section("清理过期备份");

  // 手动修改一个备份的创建时间为8天前
  const meta3 = await service.getMetadata();
  const oldDate = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString();
  meta3.backups[0].createdAt = oldDate;
  await service.saveMetadata(meta3);

  await service.cleanOldBackups(7);

  const meta4 = await service.getMetadata();
  assert(meta4.backups.length === 3, "过期备份已被清理，剩余3个");

  // ==================== 备份目录结构 ====================
  section("备份目录结构");

  // 备份应按日期分目录存储
  const dirs = (await fs.readdir(backupDir)).filter(
    (d) => d !== "metadata.json"
  );
  assert(dirs.length >= 1, "备份按日期分目录存储");

  // ==================== 清理 ====================
  await fs.remove(tmpDir);

  // ==================== 汇总 ====================
  console.log("\n========================================");
  console.log(`  BackupService 测试结果: ${passed} 通过, ${failed} 失败`);
  console.log("========================================");
  process.exit(failed > 0 ? 1 : 0);
}

runTests().catch((err) => {
  console.error("测试执行失败:", err);
  process.exit(1);
});
