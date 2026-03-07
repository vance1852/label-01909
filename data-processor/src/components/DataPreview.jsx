import { useState, useEffect, useMemo, useCallback } from "react";
import { Table, Button, Alert, Spin, Radio, Input, App, Progress } from "antd";
import {
  CheckCircleOutlined,
  WarningOutlined,
  FolderOpenOutlined,
  DownloadOutlined,
  ReloadOutlined,
  SyncOutlined,
  StopOutlined,
} from "@ant-design/icons";
import { useTranslation } from "react-i18next";
import useAppStore from "../stores/useAppStore";
import { isWebMode } from "../services/webAdapter";

// 匹配状态枚举
const MATCH_STATUS = {
  IDLE: "idle",
  MATCHING: "matching",
  COMPLETED: "completed",
  ERROR: "error",
  CANCELLED: "cancelled",
};

// 可调整列宽的表头单元格组件
const ResizableTitle = (props) => {
  const { onResize, width, ...restProps } = props;
  const [isResizing, setIsResizing] = useState(false);
  const [startX, setStartX] = useState(0);
  const [startWidth, setStartWidth] = useState(0);

  const handleMouseDown = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsResizing(true);
    setStartX(e.clientX);
    setStartWidth(width);
  };

  useEffect(() => {
    if (!isResizing) return;

    const handleMouseMove = (e) => {
      const newWidth = Math.max(50, startWidth + e.clientX - startX);
      onResize(newWidth);
    };

    const handleMouseUp = () => {
      setIsResizing(false);
    };

    document.addEventListener("mousemove", handleMouseMove);
    document.addEventListener("mouseup", handleMouseUp);

    return () => {
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
    };
  }, [isResizing, startX, startWidth, onResize]);

  if (!width) {
    return <th {...restProps} />;
  }

  return (
    <th {...restProps} style={{ ...restProps.style, position: "relative" }}>
      {restProps.children}
      <div
        style={{
          position: "absolute",
          right: 0,
          top: 0,
          bottom: 0,
          width: 8,
          cursor: "col-resize",
          zIndex: 1,
        }}
        onMouseDown={handleMouseDown}
      />
    </th>
  );
};

function DataPreview() {
  const { t } = useTranslation();
  const { message } = App.useApp();
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportedPath, setExportedPath] = useState(null);
  const [pagination, setPagination] = useState({ current: 1, pageSize: 50 });
  // 多列排序状态
  const [sortedInfo, setSortedInfo] = useState([]);
  // 列宽状态
  const [columnWidths, setColumnWidths] = useState({});
  // 匹配进度状态（按规范要求：每2秒更新一次进度信息）
  const [matchProgress, setMatchProgress] = useState(0);
  const [matchStatus, setMatchStatus] = useState(MATCH_STATUS.IDLE);

  const {
    fileB,
    fileAData,
    fileBData,
    fileBColumns,
    fileBOriginalPath,
    sourceKeyColumn,
    targetKeyColumn,
    columnsToMatch,
    columnMappings,
    matchMode,
    fuzzyThreshold,
    matchResult,
    matchStats,
    setMatchResult,
    exportFormat,
    csvDelimiter,
    setExportFormat,
    setCsvDelimiter,
    setCurrentStep,
  } = useAppStore();

  // 监听匹配进度（按规范要求：每2秒更新一次进度信息）
  useEffect(() => {
    if (!window.electronAPI?.onMatchProgress) return;

    const unsubscribe = window.electronAPI.onMatchProgress((percent) => {
      setMatchProgress(percent);
    });

    return () => unsubscribe?.();
  }, []);

  useEffect(() => {
    const doMatch = async () => {
      if (
        !fileAData ||
        !fileBData ||
        !sourceKeyColumn ||
        !targetKeyColumn ||
        columnsToMatch.length === 0
      ) {
        return;
      }

      setLoading(true);
      setMatchStatus(MATCH_STATUS.MATCHING);
      setMatchProgress(0);
      
      try {
        const result = await window.electronAPI.data.match({
          sourceData: fileAData,
          targetData: fileBData,
          sourceKeyColumn,
          targetKeyColumn,
          columnsToMatch,
          columnMappings, // 传递列名映射
          matchMode,
          fuzzyThreshold,
        });

        setMatchResult(result.data, result.stats);
        setMatchStatus(MATCH_STATUS.COMPLETED);
        setMatchProgress(100);

        if (result.warnings.length > 0) {
          message.warning(t("preview.lowMatchRateWarning"));
        }
      } catch (error) {
        console.error("Match error:", error);
        message.error(error.message);
        setMatchStatus(MATCH_STATUS.ERROR);
      } finally {
        setLoading(false);
      }
    };

    doMatch();
  }, [
    fileAData,
    fileBData,
    sourceKeyColumn,
    targetKeyColumn,
    columnsToMatch,
    columnMappings,
    matchMode,
    fuzzyThreshold,
  ]);

  // 处理列宽调整
  const handleResize = useCallback((col) => (newWidth) => {
    setColumnWidths((prev) => ({
      ...prev,
      [col]: newWidth,
    }));
  }, []);

  // 多列排序后的数据
  const sortedData = useMemo(() => {
    if (!matchResult || sortedInfo.length === 0) {
      return matchResult?.map((row, idx) => ({ ...row, __key: idx })) || [];
    }

    // 使用 lodash 风格的多列排序
    const sorted = [...matchResult].sort((a, b) => {
      for (const sorter of sortedInfo) {
        const { columnKey, order } = sorter;
        const valA = a[columnKey];
        const valB = b[columnKey];
        
        let comparison = 0;
        if (valA === null || valA === undefined) comparison = 1;
        else if (valB === null || valB === undefined) comparison = -1;
        else if (typeof valA === "number" && typeof valB === "number") {
          comparison = valA - valB;
        } else {
          comparison = String(valA).localeCompare(String(valB));
        }
        
        if (comparison !== 0) {
          return order === "descend" ? -comparison : comparison;
        }
      }
      return 0;
    });

    return sorted.map((row, idx) => ({ ...row, __key: idx }));
  }, [matchResult, sortedInfo]);

  const columns = useMemo(() => {
    if (!matchResult || matchResult.length === 0) return [];

    // 按规范要求：保持文件B的原始数据结构不变，包括列顺序
    const allColumns = fileBColumns.filter(col => col !== "__rowIndex" && col !== "__matchInfo");

    return allColumns.map((col) => {
      // 查找当前列的排序状态
      const currentSort = sortedInfo.find(s => s.columnKey === col);
      
      return {
        title: col,
        dataIndex: col,
        key: col,
        width: columnWidths[col] || 150,
        ellipsis: true,
        // 启用多列排序
        sorter: { multiple: true },
        sortOrder: currentSort?.order || null,
        filterDropdown: ({
          setSelectedKeys,
          selectedKeys,
          confirm,
          clearFilters,
        }) => (
          <div style={{ padding: 8 }}>
            <Input
              placeholder={`Search ${col}`}
              value={selectedKeys[0]}
              onChange={(e) =>
                setSelectedKeys(e.target.value ? [e.target.value] : [])
              }
              onPressEnter={() => confirm()}
              style={{ width: 188, marginBottom: 8, display: "block" }}
            />
            <Button
              type="primary"
              onClick={() => confirm()}
              size="small"
              style={{ width: 90, marginRight: 8 }}
            >
              Search
            </Button>
            <Button
              onClick={() => clearFilters()}
              size="small"
              style={{ width: 90 }}
            >
              Reset
            </Button>
          </div>
        ),
        onFilter: (value, record) =>
          String(record[col] || "").toLowerCase().includes(value.toLowerCase()),
        render: (value, record) => {
          const matchInfo = record.__matchInfo;
          let className = "";
          if (matchInfo) {
            if (matchInfo.supplementedColumns?.includes(col))
              className = "cell-supplemented";
            else if (matchInfo.nullColumns?.includes(col))
              className = "cell-unmatched";
          }
          return (
            <span className={className}>
              {value === null || value === undefined ? "-" : String(value)}
            </span>
          );
        },
        onHeaderCell: (column) => ({
          width: column.width,
          onResize: handleResize(col),
        }),
      };
    });
  }, [matchResult, fileBColumns, columnsToMatch, sortedInfo, columnWidths, handleResize]);

  // 处理表格变化（分页、排序、筛选）
  const handleTableChange = (pag, filters, sorter) => {
    setPagination(pag);
    
    // 处理多列排序
    if (sorter) {
      const sorterArray = Array.isArray(sorter) ? sorter : [sorter];
      const newSortedInfo = sorterArray
        .filter(s => s.order)
        .map(s => ({
          columnKey: s.columnKey || s.field,
          order: s.order,
        }));
      setSortedInfo(newSortedInfo);
    }
  };

  // 清除排序
  const clearSorting = () => {
    setSortedInfo([]);
  };

  const handleExport = async () => {
    if (!matchResult) return;

    setExporting(true);
    try {
      const now = new Date();
      const timestamp =
        now.getFullYear().toString() +
        String(now.getMonth() + 1).padStart(2, "0") +
        String(now.getDate()).padStart(2, "0") +
        "_" +
        String(now.getHours()).padStart(2, "0") +
        String(now.getMinutes()).padStart(2, "0") +
        String(now.getSeconds()).padStart(2, "0");
      const baseName = fileB.name.replace(/\.[^.]+$/, "");
      // 按规范要求：文件名格式为 [原始文件名]_supplemented_[时间戳].[后缀]
      const suggestedName = `${baseName}_supplemented_${timestamp}.${exportFormat}`;

      const pathResult = await window.electronAPI.file.selectPath({
        defaultPath: suggestedName,
        filters: [
          { name: "Excel Files", extensions: ["xlsx", "xlsm", "xls"] },
          { name: "Excel 2007+ (.xlsx)", extensions: ["xlsx"] },
          { name: "Excel with Macros (.xlsm)", extensions: ["xlsm"] },
          { name: "Excel 97-2003 (.xls)", extensions: ["xls"] },
          { name: "CSV Files", extensions: ["csv"] },
          { name: "TSV Files", extensions: ["tsv"] },
        ],
      });

      if (pathResult.canceled) {
        setExporting(false);
        return;
      }

      const exportData = matchResult.map((row) => {
        const clean = { ...row };
        delete clean.__matchInfo;
        delete clean.__rowIndex;
        delete clean.__isEmptyRow;
        delete clean.__key;
        return clean;
      });

      const allColumns = fileBColumns.filter(col => col !== "__rowIndex" && col !== "__matchInfo" && col !== "__isEmptyRow" && col !== "__key");

      // 计算需要更新的补充列（考虑列名映射）
      const columnsToUpdate = columnsToMatch.map(col => columnMappings[col] || col);

      const result = await window.electronAPI.file.export(exportData, {
        format: exportFormat,
        filePath: pathResult.filePath,
        columns: allColumns,
        delimiter: csvDelimiter,
        originalFilePath: fileBOriginalPath,
        columnsToUpdate, // 仅更新补充列，非补充列保持原样
      });

      if (result.success) {
        setExportedPath(result.filePath);
        message.success(t("export.success"));
      }
    } catch (error) {
      console.error("Export error:", error);
      message.error(error.message);
    } finally {
      setExporting(false);
    }
  };

  const handleOpenFolder = async () => {
    if (isWebMode()) {
      message.info(t("web.openFolderTip"), 5);
      return;
    }
    if (exportedPath) {
      await window.electronAPI.file.openFolder(exportedPath);
    }
  };

  const handleReprocess = () => {
    setCurrentStep(1);
  };

  // 获取匹配状态文本
  const getMatchStatusText = () => {
    switch (matchStatus) {
      case MATCH_STATUS.MATCHING:
        return t("preview.matching");
      case MATCH_STATUS.COMPLETED:
        return t("preview.matchCompleted");
      case MATCH_STATUS.ERROR:
        return t("preview.matchError");
      case MATCH_STATUS.CANCELLED:
        return t("preview.matchCancelled");
      default:
        return t("common.processing");
    }
  };

  // 取消匹配操作
  const handleCancelMatch = async () => {
    try {
      if (window.electronAPI?.data?.cancelMatch) {
        await window.electronAPI.data.cancelMatch();
        setMatchStatus(MATCH_STATUS.CANCELLED);
        setLoading(false);
        message.info(t("preview.matchCancelled"));
      }
    } catch (error) {
      console.error("Cancel match error:", error);
    }
  };

  if (loading) {
    return (
      <div style={{ textAlign: "center", padding: 100 }}>
        <Spin size="large" indicator={<SyncOutlined spin style={{ fontSize: 48 }} />} />
        <div style={{ marginTop: 16, color: "#666", fontSize: 16 }}>
          {getMatchStatusText()}
        </div>
        <Progress
          percent={matchProgress}
          status={matchStatus === MATCH_STATUS.ERROR ? "exception" : "active"}
          style={{ width: 300, margin: "16px auto 0" }}
          format={(p) => `${p}%`}
        />
        <div style={{ marginTop: 8, color: "#999", fontSize: 12 }}>
          {t("preview.progressUpdateHint")}
        </div>
        <Button
          type="default"
          danger
          icon={<StopOutlined />}
          onClick={handleCancelMatch}
          style={{ marginTop: 16 }}
        >
          {t("preview.cancelMatch")}
        </Button>
      </div>
    );
  }

  return (
    <div className="preview-section">
      {matchStats && (
        <div className="stats-cards">
          <div className="stat-card">
            <div className="stat-value">{matchStats.totalRows}</div>
            <div className="stat-label">{t("preview.totalRows")}</div>
          </div>
          <div className="stat-card success">
            <div className="stat-value">{matchStats.matchedRows}</div>
            <div className="stat-label">{t("preview.matchedRows")}</div>
          </div>
          <div className="stat-card warning">
            <div className="stat-value">{matchStats.unmatchedRows}</div>
            <div className="stat-label">{t("preview.unmatchedRows")}</div>
          </div>
          <div
            className={`stat-card ${matchStats.matchRate < 80 ? "error" : "success"}`}
          >
            <div className="stat-value">{matchStats.matchRate}%</div>
            <div className="stat-label">{t("preview.matchRate")}</div>
          </div>
        </div>
      )}

      {matchStats && matchStats.matchRate < 80 && (
        <Alert
          type="warning"
          message={t("preview.lowMatchRateWarning")}
          icon={<WarningOutlined />}
          showIcon
          style={{ marginBottom: 16 }}
          action={
            <Button size="small" onClick={handleReprocess}>
              {t("common.retry")}
            </Button>
          }
        />
      )}

      {/* 匹配错误时显示重试按钮 */}
      {matchStatus === MATCH_STATUS.ERROR && (
        <Alert
          type="error"
          message={t("preview.matchError")}
          description={t("preview.matchErrorDesc")}
          showIcon
          style={{ marginBottom: 16 }}
          action={
            <Button size="small" onClick={handleReprocess}>
              {t("preview.retryMatch")}
            </Button>
          }
        />
      )}

      <div className="legend-bar">
        <span style={{ fontWeight: 500, marginRight: 16 }}>
          {t("preview.legend")}:
        </span>
        <div className="legend-item">
          <span className="legend-color supplemented"></span>
          <span>{t("preview.supplemented")}</span>
        </div>
        <div className="legend-item">
          <span className="legend-color unmatched"></span>
          <span>{t("preview.unmatched")}</span>
        </div>
        <div className="legend-item">
          <span className="legend-color original"></span>
          <span>{t("preview.original")}</span>
        </div>
        {sortedInfo.length > 0 && (
          <Button size="small" onClick={clearSorting} style={{ marginLeft: 16 }}>
            {t("preview.clearSort")}
          </Button>
        )}
      </div>

      <Table
        className="preview-table"
        columns={columns}
        dataSource={sortedData}
        rowKey="__key"
        components={{
          header: {
            cell: ResizableTitle,
          },
        }}
        pagination={{
          ...pagination,
          showSizeChanger: true,
          pageSizeOptions: ["10", "20", "50", "100"],
          showTotal: (total) => t("preview.total", { total }),
          locale: { items_per_page: t("preview.itemsPerPage") },
        }}
        onChange={handleTableChange}
        scroll={{ x: "max-content", y: 400 }}
        size="small"
        bordered
        showSorterTooltip={{ title: t("preview.multiSortTip") }}
      />

      <div className="export-section" style={{ marginTop: 24 }}>
        <div className="export-options">
          <div className="option-card">
            <div className="option-title">{t("export.format")}</div>
            <Radio.Group
              value={exportFormat}
              onChange={(e) => setExportFormat(e.target.value)}
            >
              <Radio value="xlsx">Excel (.xlsx)</Radio>
              <Radio value="xlsm">Excel with Macros (.xlsm)</Radio>
              <Radio value="xls">Excel 97-2003 (.xls)</Radio>
              <Radio value="csv">CSV (.csv)</Radio>
              <Radio value="tsv">TSV (.tsv)</Radio>
            </Radio.Group>
          </div>

          {exportFormat === "xls" && (
            <Alert
              type="warning"
              message={t("export.xlsWarning")}
              description={t("export.xlsWarningDesc")}
              showIcon
              style={{ marginTop: 12 }}
            />
          )}

          {exportFormat === "csv" && (
            <div className="option-card">
              <div className="option-title">{t("export.delimiter")}</div>
              <Radio.Group
                value={csvDelimiter}
                onChange={(e) => setCsvDelimiter(e.target.value)}
              >
                <Radio value=",">{t("export.comma")}</Radio>
                <Radio value=";">{t("export.semicolon")}</Radio>
                <Radio value="\t">{t("export.tab")}</Radio>
              </Radio.Group>
            </div>
          )}
        </div>

        <div className="export-actions">
          <Button
            type="primary"
            size="large"
            icon={<DownloadOutlined />}
            onClick={handleExport}
            loading={exporting}
            disabled={!matchResult}
          >
            {exporting ? t("export.exporting") : t("export.export")}
          </Button>
        </div>

        {exportedPath && (
          <div className="export-result">
            <div className="result-icon">
              <CheckCircleOutlined />
            </div>
            <div className="result-text">{t("export.success")}</div>
            <div className="result-path">
              {isWebMode()
                ? t("web.exportTip")
                : `${t("export.fileSaved")} ${exportedPath}`}
            </div>
            <div className="result-actions">
              {!isWebMode() && (
                <Button icon={<FolderOpenOutlined />} onClick={handleOpenFolder}>
                  {t("export.openFolder")}
                </Button>
              )}
              <Button
                icon={<ReloadOutlined />}
                onClick={() => {
                  setExportedPath(null);
                  setCurrentStep(0);
                }}
              >
                {t("common.reset")}
              </Button>
            </div>
          </div>
        )}

        {/* Web 版桌面推荐提示 */}
        {isWebMode() && (
          <Alert
            type="info"
            message={t("web.desktopRecommend")}
            description={t("web.desktopRecommendDesc")}
            showIcon
            style={{ marginTop: 16 }}
          />
        )}
      </div>
    </div>
  );
}

export default DataPreview;
