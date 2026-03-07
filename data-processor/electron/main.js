const { app, BrowserWindow, ipcMain, dialog, shell } = require("electron");
const path = require("path");
const fs = require("fs-extra");
const { setupFileHandlers } = require("./ipc/fileHandler");
const { setupDataHandlers } = require("./ipc/dataHandler");
const { setupSystemHandlers } = require("./ipc/systemHandler");
const { LogService } = require("./services/logService");
const { BackupService } = require("./services/backupService");
const { TransactionService } = require("./services/transactionService");
const { UpdateService } = require("./services/updateService");

let mainWindow;
let logService;
let backupService;
let transactionService;
let updateService;

const isDev = process.env.NODE_ENV === "development" || !app.isPackaged;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1200,
    minHeight: 800,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
    icon: path.join(__dirname, "../public/icon.png"),
    title: "Data Processor - 数据处理工具",
  });

  if (isDev) {
    mainWindow.loadURL("http://localhost:5173");
    mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadFile(path.join(__dirname, "../dist/index.html"));
  }

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

async function initServices() {
  const appDataPath = app.getPath("userData");

  // 初始化日志服务
  logService = new LogService(path.join(appDataPath, "logs"));
  await logService.init();
  logService.info("Application started");

  // 初始化备份服务
  backupService = new BackupService(path.join(appDataPath, "backups"));
  await backupService.init();

  // 初始化事务服务
  transactionService = new TransactionService(logService);

  // 初始化更新服务
  updateService = new UpdateService(app, logService);

  // 清理过期日志和备份
  // 按规范要求：日志保留30天，备份保留24小时
  await logService.cleanOldLogs(30);
  await backupService.cleanOldBackups(1);
}

app.whenReady().then(async () => {
  await initServices();

  // 设置 IPC 处理器
  setupFileHandlers(ipcMain, logService, backupService, transactionService);
  setupDataHandlers(ipcMain, logService, transactionService);
  setupSystemHandlers(
    ipcMain,
    app,
    logService,
    updateService,
    transactionService,
  );

  createWindow();

  // 应用启动时自动检查更新（仅下载更新信息，不自动下载安装包）
  setTimeout(async () => {
    try {
      logService.info("Auto checking for updates on startup...");
      const updateResult = await updateService.checkForUpdate();
      logService.info("Startup update check completed", updateResult);
      
      // 如果有更新，通知渲染进程
      if (updateResult.hasUpdate && mainWindow) {
        mainWindow.webContents.send("update:available", updateResult);
      }
    } catch (error) {
      logService.error("Startup update check failed", error);
    }
  }, 3000); // 延迟3秒检查，避免影响启动速度

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  logService.info("Application closed");
  if (process.platform !== "darwin") {
    app.quit();
  }
});

// 全局异常处理
process.on("uncaughtException", (error) => {
  if (logService) {
    logService.error("Uncaught Exception", error);
  }
  console.error("Uncaught Exception:", error);
});

process.on("unhandledRejection", (reason, promise) => {
  if (logService) {
    logService.error("Unhandled Rejection", { reason, promise });
  }
  console.error("Unhandled Rejection:", reason);
});
