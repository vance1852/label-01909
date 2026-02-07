import { create } from "zustand";

const useAppStore = create((set, get) => ({
  // 当前步骤
  currentStep: 0,

  // 文件数据
  fileA: null,
  fileB: null,
  fileAData: null,
  fileBData: null,
  fileAColumns: [],
  fileBColumns: [],

  // 选择配置
  sourceKeyColumn: null,
  targetKeyColumn: null,
  columnsToMatch: [],
  matchMode: "exact",
  fuzzyThreshold: 0.8,

  // 匹配结果
  matchResult: null,
  matchStats: null,

  // 导出配置
  exportFormat: "xlsx",
  csvDelimiter: ",",
  exportPath: null,

  // 加载状态
  loading: false,
  processing: false,

  // 语言
  locale: "zh-CN",

  // Actions
  setCurrentStep: (step) => set({ currentStep: step }),

  setFileA: (file) => set({ fileA: file }),
  setFileB: (file) => set({ fileB: file }),

  setFileAData: (data, columns) =>
    set({
      fileAData: data,
      fileAColumns: columns,
    }),

  setFileBData: (data, columns) =>
    set({
      fileBData: data,
      fileBColumns: columns,
    }),

  setSourceKeyColumn: (column) => set({ sourceKeyColumn: column }),
  setTargetKeyColumn: (column) => set({ targetKeyColumn: column }),

  setColumnsToMatch: (columns) => set({ columnsToMatch: columns }),
  toggleColumnToMatch: (column) => {
    const current = get().columnsToMatch;
    if (current.includes(column)) {
      set({ columnsToMatch: current.filter((c) => c !== column) });
    } else {
      set({ columnsToMatch: [...current, column] });
    }
  },

  setMatchMode: (mode) => set({ matchMode: mode }),
  setFuzzyThreshold: (threshold) => set({ fuzzyThreshold: threshold }),

  setMatchResult: (result, stats) =>
    set({
      matchResult: result,
      matchStats: stats,
    }),

  setExportFormat: (format) => set({ exportFormat: format }),
  setCsvDelimiter: (delimiter) => set({ csvDelimiter: delimiter }),
  setExportPath: (path) => set({ exportPath: path }),

  setLoading: (loading) => set({ loading }),
  setProcessing: (processing) => set({ processing }),

  setLocale: (locale) => set({ locale }),

  // 重置状态
  reset: () =>
    set({
      currentStep: 0,
      fileA: null,
      fileB: null,
      fileAData: null,
      fileBData: null,
      fileAColumns: [],
      fileBColumns: [],
      sourceKeyColumn: null,
      targetKeyColumn: null,
      columnsToMatch: [],
      matchMode: "exact",
      fuzzyThreshold: 0.8,
      matchResult: null,
      matchStats: null,
      exportFormat: "xlsx",
      csvDelimiter: ",",
      exportPath: null,
      loading: false,
      processing: false,
    }),

  // 检查是否可以进入下一步
  canProceedToStep: (step) => {
    const state = get();
    switch (step) {
      case 1:
        return state.fileAData && state.fileBData;
      case 2:
        return (
          state.sourceKeyColumn &&
          state.targetKeyColumn &&
          state.columnsToMatch.length > 0
        );
      default:
        return true;
    }
  },
}));

export default useAppStore;
