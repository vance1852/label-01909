/**
 * Web adapter: provides a window.electronAPI-compatible interface for browser environments.
 * This is injected when running in Docker/web mode (no Electron).
 */
import {
  validateFile,
  getFileInfo,
  parseFile,
  exportFile,
} from "./webFileService";
import {
  matchData,
  findSimilarColumns,
} from "./webMatchService";

// Store parsed file references for the session
let _progressCallbacks = { parse: null, match: null };

/**
 * Open a native file picker and return the selected File object.
 * In web mode we store the File object and return a reference.
 */
function openFilePicker(accept) {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.onchange = () => {
      if (input.files && input.files.length > 0) {
        resolve(input.files[0]);
      } else {
        resolve(null);
      }
    };
    // Handle cancel (no reliable event, but we can detect via focus)
    window.addEventListener(
      "focus",
      () => {
        setTimeout(() => {
          if (!input.files || input.files.length === 0) {
            resolve(null);
          }
        }, 300);
      },
      { once: true }
    );
    input.click();
  });
}

// File reference store: maps a virtual path to a File object
const fileStore = new Map();

function storeFile(file) {
  const virtualPath = `web://${file.name}_${Date.now()}`;
  fileStore.set(virtualPath, file);
  return virtualPath;
}

function getStoredFile(virtualPath) {
  return fileStore.get(virtualPath);
}

const webElectronAPI = {
  file: {
    selectFile: async () => {
      const file = await openFilePicker(
        ".csv,.xlsx,.xls,.xlsm,.tsv"
      );
      if (!file) return { canceled: true };
      const virtualPath = storeFile(file);
      return { canceled: false, filePath: virtualPath, _file: file };
    },

    validate: async (virtualPath) => {
      const file = getStoredFile(virtualPath);
      if (!file) return { valid: false, errors: [{ type: "FILE_NOT_FOUND", message: "File not found" }] };
      return validateFile(file);
    },

    getFileInfo: async (virtualPath) => {
      const file = getStoredFile(virtualPath);
      if (!file) throw new Error("File not found");
      return getFileInfo(file);
    },

    parse: async (virtualPath, options = {}) => {
      const file = getStoredFile(virtualPath);
      if (!file) throw new Error("File not found");
      return parseFile(file, options, (percent) => {
        if (_progressCallbacks.parse) _progressCallbacks.parse(percent);
      });
    },

    selectPath: async (options = {}) => {
      // In web mode, we can't pick a save path. Return a suggested filename.
      const fileName = options.defaultPath || "output.xlsx";
      return { canceled: false, filePath: fileName };
    },

    export: async (data, options) => {
      return exportFile(data, {
        ...options,
        fileName: options.filePath || "output.xlsx",
      });
    },

    openFolder: async () => {
      // Not available in web mode
      return { success: false };
    },
  },

  data: {
    match: async (params) => {
      return matchData(params);
    },

    findSimilarColumns: async (cols1, cols2) => {
      return findSimilarColumns(cols1, cols2);
    },

    preview: async (params) => {
      const { data, options = {} } = params;
      const { page = 1, pageSize = 50 } = options;
      const start = (page - 1) * pageSize;
      return {
        data: data.slice(start, start + pageSize),
        pagination: {
          page,
          pageSize,
          total: data.length,
          totalPages: Math.ceil(data.length / pageSize),
        },
      };
    },
  },

  system: {
    getLocale: async () => {
      return localStorage.getItem("app-locale") || "zh-CN";
    },
    setLocale: async (locale) => {
      localStorage.setItem("app-locale", locale);
    },
    getAppInfo: async () => ({
      version: "1.0.0",
      platform: "web",
    }),
  },

  checkpoint: {
    save: async (state) => {
      try {
        const checkpoints = JSON.parse(localStorage.getItem("checkpoints") || "[]");
        const cp = {
          id: Date.now().toString(),
          ...state,
          fileAName: state.fileAName || "File A",
          fileBName: state.fileBName || "File B",
          createdAt: new Date().toISOString(),
        };
        checkpoints.push(cp);
        localStorage.setItem("checkpoints", JSON.stringify(checkpoints));
        return { success: true };
      } catch (e) {
        return { success: false, error: e.message };
      }
    },
    list: async () => {
      try {
        const checkpoints = JSON.parse(localStorage.getItem("checkpoints") || "[]");
        // Filter out checkpoints older than 24 hours
        const now = Date.now();
        const valid = checkpoints.filter(
          (cp) => now - new Date(cp.createdAt).getTime() < 24 * 60 * 60 * 1000
        );
        localStorage.setItem("checkpoints", JSON.stringify(valid));
        return { success: true, checkpoints: valid };
      } catch {
        return { success: true, checkpoints: [] };
      }
    },
    restore: async (checkpointId) => {
      try {
        const checkpoints = JSON.parse(localStorage.getItem("checkpoints") || "[]");
        const cp = checkpoints.find((c) => c.id === checkpointId);
        if (!cp) return { success: false, error: "Checkpoint not found" };
        return { success: true, state: cp };
      } catch (e) {
        return { success: false, error: e.message };
      }
    },
    delete: async (checkpointId) => {
      try {
        let checkpoints = JSON.parse(localStorage.getItem("checkpoints") || "[]");
        checkpoints = checkpoints.filter((c) => c.id !== checkpointId);
        localStorage.setItem("checkpoints", JSON.stringify(checkpoints));
        return { success: true };
      } catch (e) {
        return { success: false, error: e.message };
      }
    },
  },

  onParseProgress: (callback) => {
    _progressCallbacks.parse = callback;
    return () => {
      _progressCallbacks.parse = null;
    };
  },

  onMatchProgress: (callback) => {
    _progressCallbacks.match = callback;
    return () => {
      _progressCallbacks.match = null;
    };
  },
};

/**
 * Check if running in web/browser mode (not Electron)
 */
export function isWebMode() {
  return !window.__ELECTRON__;
}

/**
 * Install the web adapter if not running in Electron
 */
export function installWebAdapter() {
  if (!window.electronAPI) {
    window.electronAPI = webElectronAPI;
    console.log("[WebAdapter] Installed browser-based electronAPI polyfill");
  } else {
    // Mark as Electron environment
    window.__ELECTRON__ = true;
  }
}

