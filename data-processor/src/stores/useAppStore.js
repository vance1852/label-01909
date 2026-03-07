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

  // 原始文件B路径（用于导出时保持Excel格式）
  fileBOriginalPath: null,

  // 选择配置
  sourceKeyColumn: null,
  targetKeyColumn: null,
  columnsToMatch: [],
  // 列名映射：{ sourceColumn: targetColumn } - 用于A/B列名不同时的映射
  columnMappings: {},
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

  setFileBData: (data, columns, originalPath = null) =>
    set({
      fileBData: data,
      fileBColumns: columns,
      fileBOriginalPath: originalPath,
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

  // 列名映射管理
  setColumnMappings: (mappings) => set({ columnMappings: mappings }),
  setColumnMapping: (sourceCol, targetCol) => {
    const current = get().columnMappings;
    set({ columnMappings: { ...current, [sourceCol]: targetCol } });
  },
  removeColumnMapping: (sourceCol) => {
    const current = get().columnMappings;
    const { [sourceCol]: _, ...rest } = current;
    set({ columnMappings: rest });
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
      fileBOriginalPath: null,
      sourceKeyColumn: null,
      targetKeyColumn: null,
      columnsToMatch: [],
      columnMappings: {},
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

  // 获取当前状态用于保存断点
  getCheckpointState: () => {
    const state = get();
    return {
      fileAPath: state.fileA?.path,
      fileBPath: state.fileB?.path,
      fileAName: state.fileA?.name,
      fileBName: state.fileB?.name,
      sourceKeyColumn: state.sourceKeyColumn,
      targetKeyColumn: state.targetKeyColumn,
      columnsToMatch: state.columnsToMatch,
      columnMappings: state.columnMappings,
      matchMode: state.matchMode,
      fuzzyThreshold: state.fuzzyThreshold,
      currentStep: state.currentStep,
      matchResult: state.matchResult,
      matchStats: state.matchStats,
    };
  },

  // 从断点恢复状态
  restoreFromCheckpoint: (checkpointState) => {
    set({
      sourceKeyColumn: checkpointState.sourceKeyColumn,
      targetKeyColumn: checkpointState.targetKeyColumn,
      columnsToMatch: checkpointState.columnsToMatch || [],
      columnMappings: checkpointState.columnMappings || {},
      matchMode: checkpointState.matchMode || "exact",
      fuzzyThreshold: checkpointState.fuzzyThreshold || 0.8,
      currentStep: checkpointState.currentStep || 0,
      matchResult: checkpointState.matchResult,
      matchStats: checkpointState.matchStats,
    });
  },
}));

export default useAppStore;
