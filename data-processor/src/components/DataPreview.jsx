import { useState, useEffect, useMemo } from "react";
import { Table, Button, Alert, Spin, Radio, Input, App } from "antd";
import {
  CheckCircleOutlined,
  WarningOutlined,
  FolderOpenOutlined,
  DownloadOutlined,
  ReloadOutlined,
} from "@ant-design/icons";
import { useTranslation } from "react-i18next";
import useAppStore from "../stores/useAppStore";
import { isWebMode } from "../services/webAdapter";

function DataPreview() {
  const { t } = useTranslation();
  const { message } = App.useApp();
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportedPath, setExportedPath] = useState(null);
  const [pagination, setPagination] = useState({ current: 1, pageSize: 50 });

  const {
    fileB,
    fileAData,
    fileBData,
    fileBColumns,
    fileBOriginalPath,
    sourceKeyColumn,
    targetKeyColumn,
    columnsToMatch,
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
      try {
        const result = await window.electronAPI.data.match({
          sourceData: fileAData,
          targetData: fileBData,
          sourceKeyColumn,
          targetKeyColumn,
          columnsToMatch,
          matchMode,
          fuzzyThreshold,
        });

        setMatchResult(result.data, result.stats);

        if (result.warnings.length > 0) {
          message.warning(t("preview.lowMatchRateWarning"));
        }
      } catch (error) {
        console.error("Match error:", error);
        message.error(error.message);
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
    matchMode,
    fuzzyThreshold,
  ]);

  const columns = useMemo(() => {
    if (!matchResult || matchResult.length === 0) return [];

    const allColumns = [
      ...fileBColumns,
      ...columnsToMatch.filter((c) => !fileBColumns.includes(c)),
    ];

    return allColumns.map((col) => ({
      title: col,
      dataIndex: col,
      key: col,
      width: 150,
      ellipsis: true,
      sorter: (a, b) =>
        String(a[col] || "").localeCompare(String(b[col] || "")),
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
    }));
  }, [matchResult, fileBColumns, columnsToMatch]);

  const handleTableChange = (pag) => {
    setPagination(pag);
  };

  const handleExport = async () => {
    if (!matchResult) return;

    setExporting(true);
    try {
      // 生成建议的文件名（带时间戳）格式：YYYYMMDD_HHMMSS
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
      const suggestedName = `${baseName}_supplemented_${timestamp}.${exportFormat}`;

      const pathResult = await window.electronAPI.file.selectPath({
        defaultPath: suggestedName,
        filters: [
          { name: "Excel Files", extensions: ["xlsx"] },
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
        return clean;
      });

      const allColumns = [
        ...fileBColumns,
        ...columnsToMatch.filter((c) => !fileBColumns.includes(c)),
      ];

      const result = await window.electronAPI.file.export(exportData, {
        format: exportFormat,
        filePath: pathResult.filePath,
        columns: allColumns,
        delimiter: csvDelimiter,
        originalFilePath: fileBOriginalPath, // 传递原始文件路径用于保持格式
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

  if (loading) {
    return (
      <div style={{ textAlign: "center", padding: 100 }}>
        <Spin size="large" />
        <div style={{ marginTop: 16, color: "#666" }}>
          {t("common.processing")}
        </div>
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
      </div>

      <Table
        className="preview-table"
        columns={columns}
        dataSource={matchResult?.map((row, idx) => ({ ...row, __key: idx }))}
        rowKey="__key"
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
              <Radio value="csv">CSV (.csv)</Radio>
              <Radio value="tsv">TSV (.tsv)</Radio>
            </Radio.Group>
          </div>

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
      </div>
    </div>
  );
}

export default DataPreview;
