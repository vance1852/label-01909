const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("electronAPI", {
  // 文件操作
  file: {
    upload: (filePath) => ipcRenderer.invoke("file:upload", filePath),
    parse: (filePath, options) =>
      ipcRenderer.invoke("file:parse", filePath, options),
    parseByPath: (filePath, options) =>
      ipcRenderer.invoke("file:parseByPath", filePath, options),
    validate: (filePath) => ipcRenderer.invoke("file:validate", filePath),
    export: (data, options) => ipcRenderer.invoke("file:export", data, options),
    selectPath: (options) => ipcRenderer.invoke("file:selectPath", options),
    openFolder: (folderPath) =>
      ipcRenderer.invoke("file:openFolder", folderPath),
    selectFile: (options) => ipcRenderer.invoke("file:selectFile", options),
    getFileInfo: (filePath) => ipcRenderer.invoke("file:getFileInfo", filePath),
  },

  // 数据处理
  data: {
    match: (params) => ipcRenderer.invoke("data:match", params),
    cancelMatch: () => ipcRenderer.invoke("data:cancelMatch"),
    preview: (params) => ipcRenderer.invoke("data:preview", params),
    getColumns: (filePath) => ipcRenderer.invoke("data:getColumns", filePath),
    findSimilarColumns: (cols1, cols2) =>
      ipcRenderer.invoke("data:findSimilarColumns", cols1, cols2),
  },

  // 备份操作
  backup: {
    create: (filePath) => ipcRenderer.invoke("backup:create", filePath),
    restore: (backupId) => ipcRenderer.invoke("backup:restore", backupId),
    list: () => ipcRenderer.invoke("backup:list"),
  },

  // 系统操作
  system: {
    getLocale: () => ipcRenderer.invoke("app:getLocale"),
    setLocale: (locale) => ipcRenderer.invoke("app:setLocale", locale),
    checkUpdate: () => ipcRenderer.invoke("app:checkUpdate"),
    setUpdateInfo: (info) => ipcRenderer.invoke("app:setUpdateInfo", info),
    getAppInfo: () => ipcRenderer.invoke("app:getAppInfo"),
    log: (level, message, data) =>
      ipcRenderer.invoke("log:write", level, message, data),
  },

  // 断点续处理
  checkpoint: {
    save: (state) => ipcRenderer.invoke("checkpoint:save", state),
    list: () => ipcRenderer.invoke("checkpoint:list"),
    restore: (checkpointId) =>
      ipcRenderer.invoke("checkpoint:restore", checkpointId),
    delete: (checkpointId) =>
      ipcRenderer.invoke("checkpoint:delete", checkpointId),
  },

  // 进度监听
  onParseProgress: (callback) => {
    const handler = (event, data) => callback(data.percent);
    ipcRenderer.on("file:parseProgress", handler);
    return () => ipcRenderer.removeListener("file:parseProgress", handler);
  },

  onMatchProgress: (callback) => {
    const handler = (event, data) => callback(data.percent);
    ipcRenderer.on("data:matchProgress", handler);
    return () => ipcRenderer.removeListener("data:matchProgress", handler);
  },

  // 更新通知监听（按规范要求：启动时检查更新）
  onUpdateAvailable: (callback) => {
    const handler = (event, data) => callback(data);
    ipcRenderer.on("update:available", handler);
    return () => ipcRenderer.removeListener("update:available", handler);
  },
});
