import React, { useState, useEffect, useMemo } from "react";
import {
  Select,
  Checkbox,
  Input,
  Radio,
  Slider,
  Alert,
  Button,
  Tag,
  Empty,
  Tooltip,
} from "antd";
import {
  SearchOutlined,
  InfoCircleOutlined,
  QuestionCircleOutlined,
} from "@ant-design/icons";
import { useTranslation } from "react-i18next";
import useAppStore from "../stores/useAppStore";

function ColumnSelector() {
  const { t } = useTranslation();
  const [searchA, setSearchA] = useState("");
  const [searchB, setSearchB] = useState("");
  const [similarColumns, setSimilarColumns] = useState([]);

  const {
    fileAColumns,
    fileBColumns,
    sourceKeyColumn,
    targetKeyColumn,
    columnsToMatch,
    matchMode,
    fuzzyThreshold,
    setSourceKeyColumn,
    setTargetKeyColumn,
    setColumnsToMatch,
    toggleColumnToMatch,
    setMatchMode,
    setFuzzyThreshold,
  } = useAppStore();

  // 查找相似列名
  useEffect(() => {
    const findSimilar = async () => {
      if (
        window.electronAPI &&
        fileAColumns.length > 0 &&
        fileBColumns.length > 0
      ) {
        try {
          const result = await window.electronAPI.data.findSimilarColumns(
            fileAColumns,
            fileBColumns,
          );
          setSimilarColumns(result.slice(0, 5)); // 只显示前5个
        } catch (error) {
          console.error("Find similar columns error:", error);
        }
      }
    };
    findSimilar();
  }, [fileAColumns, fileBColumns]);

  // 过滤列
  const filteredColumnsA = useMemo(() => {
    if (!searchA) return fileAColumns;
    return fileAColumns.filter((col) =>
      col.toLowerCase().includes(searchA.toLowerCase()),
    );
  }, [fileAColumns, searchA]);

  const filteredColumnsB = useMemo(() => {
    if (!searchB) return fileBColumns;
    return fileBColumns.filter((col) =>
      col.toLowerCase().includes(searchB.toLowerCase()),
    );
  }, [fileBColumns, searchB]);

  // 可选择补充的列（文件A中有但不是主键的列）
  const availableColumnsToMatch = useMemo(() => {
    return fileAColumns.filter((col) => col !== sourceKeyColumn);
  }, [fileAColumns, sourceKeyColumn]);

  const handleSelectAll = () => {
    setColumnsToMatch([...availableColumnsToMatch]);
  };

  const handleDeselectAll = () => {
    setColumnsToMatch([]);
  };

  return (
    <div className="column-select-section">
      {/* 主键列选择 */}
      <div className="select-panel">
        <div className="key-select-card">
          <div className="card-title">
            {t("select.sourceKey")}
            <Tooltip title={t("help.step2Content")}>
              <QuestionCircleOutlined
                style={{ marginLeft: 8, color: "#1890ff", cursor: "help" }}
              />
            </Tooltip>
          </div>
          <div className="card-desc">{t("select.keyColumnDesc")}</div>
          <Select
            placeholder={t("select.keyColumn")}
            value={sourceKeyColumn}
            onChange={setSourceKeyColumn}
            style={{ width: "100%" }}
            showSearch
            filterOption={(input, option) =>
              option.label.toLowerCase().includes(input.toLowerCase())
            }
            options={fileAColumns.map((col) => ({ value: col, label: col }))}
          />
        </div>

        <div className="key-select-card">
          <div className="card-title">
            {t("select.targetKey")}
            <Tooltip title={t("select.keyColumnDesc")}>
              <QuestionCircleOutlined
                style={{ marginLeft: 8, color: "#1890ff", cursor: "help" }}
              />
            </Tooltip>
          </div>
          <div className="card-desc">{t("select.keyColumnDesc")}</div>
          <Select
            placeholder={t("select.keyColumn")}
            value={targetKeyColumn}
            onChange={setTargetKeyColumn}
            style={{ width: "100%" }}
            showSearch
            filterOption={(input, option) =>
              option.label.toLowerCase().includes(input.toLowerCase())
            }
            options={fileBColumns.map((col) => ({ value: col, label: col }))}
          />
        </div>
      </div>

      {/* 匹配模式 */}
      <div className="match-mode-section">
        <div className="section-title">
          {t("select.matchMode")}
          <Tooltip title={t("help.faq1A")}>
            <QuestionCircleOutlined
              style={{ marginLeft: 8, color: "#1890ff", cursor: "help" }}
            />
          </Tooltip>
        </div>
        <Radio.Group
          value={matchMode}
          onChange={(e) => setMatchMode(e.target.value)}
          style={{ marginBottom: 16 }}
        >
          <Radio value="exact">{t("select.exactMatch")}</Radio>
          <Radio value="fuzzy">{t("select.fuzzyMatch")}</Radio>
        </Radio.Group>

        {matchMode === "fuzzy" && (
          <div style={{ maxWidth: 400 }}>
            <div style={{ marginBottom: 8, fontSize: 12, color: "#666" }}>
              {t("select.fuzzyThreshold")}: {fuzzyThreshold}
            </div>
            <Slider
              min={0.5}
              max={1}
              step={0.05}
              value={fuzzyThreshold}
              onChange={setFuzzyThreshold}
            />
          </div>
        )}
      </div>

      {/* 需要补充的列选择 */}
      <div className="columns-select-card">
        <div className="card-title">
          {t("select.columnsToMatch")}
          <Tooltip title={t("select.columnsToMatchDesc")}>
            <QuestionCircleOutlined
              style={{ marginLeft: 8, color: "#1890ff", cursor: "help" }}
            />
          </Tooltip>
        </div>
        <div className="card-desc">{t("select.columnsToMatchDesc")}</div>

        <div
          style={{
            marginBottom: 16,
            display: "flex",
            gap: 8,
            alignItems: "center",
          }}
        >
          <Input
            placeholder={t("select.searchColumn")}
            prefix={<SearchOutlined />}
            value={searchA}
            onChange={(e) => setSearchA(e.target.value)}
            style={{ width: 200 }}
            allowClear
          />
          <Button size="small" onClick={handleSelectAll}>
            {t("select.selectAll")}
          </Button>
          <Button size="small" onClick={handleDeselectAll}>
            {t("select.deselectAll")}
          </Button>
          <span style={{ marginLeft: "auto", color: "#666", fontSize: 12 }}>
            {t("select.selectedCount", { count: columnsToMatch.length })}
          </span>
        </div>

        <div className="column-list">
          {availableColumnsToMatch.length === 0 ? (
            <Empty description={t("common.loading")} style={{ padding: 24 }} />
          ) : (
            availableColumnsToMatch
              .filter(
                (col) =>
                  !searchA || col.toLowerCase().includes(searchA.toLowerCase()),
              )
              .map((col) => (
                <div key={col} className="column-item">
                  <Checkbox
                    checked={columnsToMatch.includes(col)}
                    onChange={() => toggleColumnToMatch(col)}
                  >
                    {col}
                  </Checkbox>
                </div>
              ))
          )}
        </div>
      </div>

      {/* 相似列名提示 */}
      {similarColumns.length > 0 && (
        <Alert
          className="similar-columns-alert"
          type="info"
          icon={<InfoCircleOutlined />}
          message={t("select.similarColumns")}
          description={
            <div>
              <p style={{ marginBottom: 8 }}>
                {t("select.similarColumnsDesc")}
              </p>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {similarColumns.map((item, index) => (
                  <Tag key={index} color="blue">
                    {item.column1} ≈ {item.column2} (
                    {Math.round(item.similarity * 100)}%)
                  </Tag>
                ))}
              </div>
            </div>
          }
          showIcon
        />
      )}
    </div>
  );
}

export default ColumnSelector;
