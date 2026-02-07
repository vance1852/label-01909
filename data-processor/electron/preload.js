const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("electronAPI", {
  // 文件操作
  file: {
    upload: (filePath) => ipcRenderer.invoke("file:upload", filePath),
    parse: (filePath, options) =>
      ipcRenderer.invoke("file:parse", filePath, options),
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
    getAppInfo: () => ipcRenderer.invoke("app:getAppInfo"),
    log: (level, message, data) =>
      ipcRenderer.invoke("log:write", level, message, data),
  },

  // 进度监听
  onProgress: (callback) => {
    ipcRenderer.on("progress:update", (event, data) => callback(data));
    return () => ipcRenderer.removeAllListeners("progress:update");
  },
});
