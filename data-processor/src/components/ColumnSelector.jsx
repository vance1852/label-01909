import React, { useState, useEffect, useMemo, useCallback } from "react";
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
  Modal,
  Tabs,
  List,
  Badge,
} from "antd";
import {
  SearchOutlined,
  InfoCircleOutlined,
  QuestionCircleOutlined,
  SwapOutlined,
  DragOutlined,
  HolderOutlined,
  CheckOutlined,
  FileTextOutlined,
} from "@ant-design/icons";
import { useTranslation } from "react-i18next";
import useAppStore from "../stores/useAppStore";

function ColumnSelector() {
  const { t } = useTranslation();
  const [searchA, setSearchA] = useState("");
  const [searchB, setSearchB] = useState("");
  const [similarColumns, setSimilarColumns] = useState([]);
  const [mappingModalVisible, setMappingModalVisible] = useState(false);
  // 拖拽状态
  const [draggedColumn, setDraggedColumn] = useState(null);
  const [dragOverColumn, setDragOverColumn] = useState(null);

  const {
    fileAColumns,
    fileBColumns,
    sourceKeyColumn,
    targetKeyColumn,
    columnsToMatch,
    columnMappings,
    matchMode,
    fuzzyThreshold,
    setSourceKeyColumn,
    setTargetKeyColumn,
    setColumnsToMatch,
    toggleColumnToMatch,
    setColumnMapping,
    removeColumnMapping,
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
          setSimilarColumns(result.slice(0, 10));
        } catch (error) {
          console.error("Find similar columns error:", error);
        }
      }
    };
    findSimilar();
  }, [fileAColumns, fileBColumns]);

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

  // 拖拽开始
  const handleDragStart = (e, col) => {
    setDraggedColumn(col);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", col);
  };

  // 拖拽经过
  const handleDragOver = (e, col) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    setDragOverColumn(col);
  };

  // 拖拽离开
  const handleDragLeave = () => {
    setDragOverColumn(null);
  };

  // 拖拽放下
  const handleDrop = (e, targetCol) => {
    e.preventDefault();
    setDragOverColumn(null);
    
    if (draggedColumn && draggedColumn !== targetCol) {
      // 重新排序已选列
      const newColumns = [...columnsToMatch];
      const dragIndex = newColumns.indexOf(draggedColumn);
      const targetIndex = newColumns.indexOf(targetCol);
      
      if (dragIndex !== -1 && targetIndex !== -1) {
        newColumns.splice(dragIndex, 1);
        newColumns.splice(targetIndex, 0, draggedColumn);
        setColumnsToMatch(newColumns);
      } else if (dragIndex === -1 && !columnsToMatch.includes(draggedColumn)) {
        // 从可选列表拖到已选列表
        const insertIndex = targetIndex !== -1 ? targetIndex : newColumns.length;
        newColumns.splice(insertIndex, 0, draggedColumn);
        setColumnsToMatch(newColumns);
      }
    }
    
    setDraggedColumn(null);
  };

  // 拖拽结束
  const handleDragEnd = () => {
    setDraggedColumn(null);
    setDragOverColumn(null);
  };

  // 应用相似列名映射（保存到全局 store）
  const handleApplyMapping = (sourceCol, targetCol) => {
    setColumnMapping(sourceCol, targetCol);
    // 如果源列不在已选列表中，添加它
    if (!columnsToMatch.includes(sourceCol)) {
      setColumnsToMatch([...columnsToMatch, sourceCol]);
    }
  };

  // 移除映射
  const handleRemoveMapping = (sourceCol) => {
    removeColumnMapping(sourceCol);
  };

  // 打开映射配置弹窗
  const handleOpenMappingModal = () => {
    setMappingModalVisible(true);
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

      {/* 需要补充的列选择（支持拖拽） */}
      <div className="columns-select-card">
        <div className="card-title">
          {t("select.columnsToMatch")}
          <Tooltip title={t("select.dragHint")}>
            <DragOutlined style={{ marginLeft: 8, color: "#1890ff" }} />
          </Tooltip>
        </div>
        <div className="card-desc">{t("select.columnsToMatchDesc")}</div>

        {/* 文件A和文件B列的完整展示（按规范要求） */}
        <Tabs
          defaultActiveKey="fileA"
          style={{ marginBottom: 16 }}
          items={[
            {
              key: "fileA",
              label: (
                <span>
                  <FileTextOutlined /> {t("select.fileAColumns")} 
                  <Badge count={fileAColumns.length} style={{ marginLeft: 8, backgroundColor: "#52c41a" }} />
                </span>
              ),
              children: (
                <div>
                  <div style={{ marginBottom: 12, display: "flex", gap: 8, alignItems: "center" }}>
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
                  
                  {/* 可选列列表 */}
                  <div className="column-list" style={{ maxHeight: 300, overflowY: "auto" }}>
                    {availableColumnsToMatch.length === 0 ? (
                      <Empty description={t("common.loading")} style={{ padding: 24 }} />
                    ) : (
                      availableColumnsToMatch
                        .filter(
                          (col) =>
                            !searchA || col.toLowerCase().includes(searchA.toLowerCase()),
                        )
                        .map((col) => (
                          <div
                            key={col}
                            className={`column-item ${dragOverColumn === col ? "drag-over" : ""}`}
                            draggable
                            onDragStart={(e) => handleDragStart(e, col)}
                            onDragOver={(e) => handleDragOver(e, col)}
                            onDragLeave={handleDragLeave}
                            onDrop={(e) => handleDrop(e, col)}
                            onDragEnd={handleDragEnd}
                          >
                            <Checkbox
                              checked={columnsToMatch.includes(col)}
                              onChange={() => toggleColumnToMatch(col)}
                            >
                              <HolderOutlined style={{ marginRight: 8, color: "#999", cursor: "grab" }} />
                              {col}
                              {columnMappings[col] && (
                                <Tag color="green" style={{ marginLeft: 8 }}>
                                  → {columnMappings[col]}
                                </Tag>
                              )}
                            </Checkbox>
                          </div>
                        ))
                    )}
                  </div>
                </div>
              ),
            },
            {
              key: "fileB",
              label: (
                <span>
                  <FileTextOutlined /> {t("select.fileBColumns")}
                  <Badge count={fileBColumns.length} style={{ marginLeft: 8, backgroundColor: "#1890ff" }} />
                </span>
              ),
              children: (
                <div>
                  <div style={{ marginBottom: 12 }}>
                    <Input
                      placeholder={t("select.searchColumn")}
                      prefix={<SearchOutlined />}
                      value={searchB}
                      onChange={(e) => setSearchB(e.target.value)}
                      style={{ width: 200 }}
                      allowClear
                    />
                    <span style={{ marginLeft: 16, color: "#666", fontSize: 12 }}>
                      {t("select.fileBColumnsDesc")}
                    </span>
                  </div>
                  
                  {/* 文件B列列表（只读展示） */}
                  <div className="column-list" style={{ maxHeight: 300, overflowY: "auto" }}>
                    {fileBColumns.length === 0 ? (
                      <Empty description={t("common.loading")} style={{ padding: 24 }} />
                    ) : (
                      fileBColumns
                        .filter(col => !col.startsWith("__"))
                        .filter(
                          (col) =>
                            !searchB || col.toLowerCase().includes(searchB.toLowerCase()),
                        )
                        .map((col) => {
                          // 检查是否有映射指向此列
                          const mappedFrom = Object.entries(columnMappings).find(([, v]) => v === col)?.[0];
                          const isTargetKey = col === targetKeyColumn;
                          return (
                            <div
                              key={col}
                              className="column-item"
                              style={{ 
                                background: isTargetKey ? "#e6f7ff" : mappedFrom ? "#f6ffed" : undefined,
                                borderLeft: isTargetKey ? "3px solid #1890ff" : mappedFrom ? "3px solid #52c41a" : undefined,
                              }}
                            >
                              <span>{col}</span>
                              {isTargetKey && (
                                <Tag color="blue" style={{ marginLeft: 8 }}>
                                  {t("select.keyColumn")}
                                </Tag>
                              )}
                              {mappedFrom && (
                                <Tag color="green" style={{ marginLeft: 8 }}>
                                  ← {mappedFrom}
                                </Tag>
                              )}
                            </div>
                          );
                        })
                    )}
                  </div>
                </div>
              ),
            },
          ]}
        />

        {/* 已选列（可拖拽排序，显示映射关系） */}
        {columnsToMatch.length > 0 && (
          <div className="selected-columns" style={{ marginBottom: 16 }}>
            <div style={{ fontSize: 12, color: "#666", marginBottom: 8 }}>
              {t("select.selectedColumns")} ({t("select.dragToReorder")}):
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {columnsToMatch.map((col) => {
                const mappedTo = columnMappings[col];
                return (
                  <Tag
                    key={col}
                    color={mappedTo ? "green" : "blue"}
                    closable
                    onClose={() => {
                      toggleColumnToMatch(col);
                      if (mappedTo) handleRemoveMapping(col);
                    }}
                    draggable
                    onDragStart={(e) => handleDragStart(e, col)}
                    onDragOver={(e) => handleDragOver(e, col)}
                    onDragLeave={handleDragLeave}
                    onDrop={(e) => handleDrop(e, col)}
                    onDragEnd={handleDragEnd}
                    style={{
                      cursor: "grab",
                      opacity: draggedColumn === col ? 0.5 : 1,
                      border: dragOverColumn === col ? "2px dashed #1890ff" : undefined,
                    }}
                  >
                    <HolderOutlined style={{ marginRight: 4 }} />
                    {col}
                    {mappedTo && (
                      <Tooltip title={`${t("select.mappedTo")}: ${mappedTo}`}>
                        <span style={{ marginLeft: 4, color: "#52c41a" }}>
                          → {mappedTo}
                        </span>
                      </Tooltip>
                    )}
                  </Tag>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* 相似列名提示（带映射功能） */}
      {similarColumns.length > 0 && (
        <Alert
          className="similar-columns-alert"
          type="info"
          icon={<InfoCircleOutlined />}
          message={
            <span>
              {t("select.similarColumns")}
              <Button
                type="link"
                size="small"
                icon={<SwapOutlined />}
                onClick={handleOpenMappingModal}
              >
                {t("select.configureMapping")}
              </Button>
            </span>
          }
          description={
            <div>
              <p style={{ marginBottom: 8 }}>
                {t("select.similarColumnsDesc")}
              </p>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {similarColumns.map((item, index) => (
                  <Tag
                    key={index}
                    color="blue"
                    style={{ cursor: "pointer" }}
                    onClick={() => handleApplyMapping(item.column1, item.column2)}
                  >
                    {item.column1} ≈ {item.column2} (
                    {Math.round(item.similarity * 100)}%)
                    <Tooltip title={t("select.clickToApply")}>
                      <SwapOutlined style={{ marginLeft: 4 }} />
                    </Tooltip>
                  </Tag>
                ))}
              </div>
            </div>
          }
          showIcon
        />
      )}

      {/* 列映射配置弹窗 */}
      <Modal
        title={t("select.columnMappingTitle")}
        open={mappingModalVisible}
        onCancel={() => setMappingModalVisible(false)}
        footer={[
          <Button key="close" onClick={() => setMappingModalVisible(false)}>
            {t("common.close")}
          </Button>,
        ]}
        width={700}
      >
        <p style={{ marginBottom: 16, color: "#666" }}>
          {t("select.columnMappingDesc")}
        </p>
        
        {/* 已配置的映射 */}
        {Object.keys(columnMappings).length > 0 && (
          <div style={{ marginBottom: 16 }}>
            <div style={{ fontWeight: 500, marginBottom: 8 }}>{t("select.configuredMappings")}:</div>
            {Object.entries(columnMappings).map(([source, target]) => (
              <div
                key={source}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 16,
                  marginBottom: 8,
                  padding: 8,
                  background: "#f6ffed",
                  borderRadius: 4,
                  border: "1px solid #b7eb8f",
                }}
              >
                <CheckOutlined style={{ color: "#52c41a" }} />
                <Tag color="green">{source}</Tag>
                <SwapOutlined />
                <Tag color="blue">{target}</Tag>
                <Button
                  size="small"
                  danger
                  onClick={() => handleRemoveMapping(source)}
                >
                  {t("common.cancel")}
                </Button>
              </div>
            ))}
          </div>
        )}
        
        {/* 相似列名建议 */}
        <div style={{ fontWeight: 500, marginBottom: 8 }}>{t("select.suggestedMappings")}:</div>
        {similarColumns.map((item, index) => {
          const isApplied = columnMappings[item.column1] === item.column2;
          return (
            <div
              key={index}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 16,
                marginBottom: 12,
                padding: 12,
                background: isApplied ? "#f6ffed" : "#fafafa",
                borderRadius: 4,
                border: isApplied ? "1px solid #b7eb8f" : "1px solid #d9d9d9",
              }}
            >
              <span style={{ flex: 1 }}>
                <Tag color="green">{t("select.fileAColumn")}</Tag>
                {item.column1}
              </span>
              <SwapOutlined />
              <span style={{ flex: 1 }}>
                <Tag color="blue">{t("select.fileBColumn")}</Tag>
                {item.column2}
              </span>
              <span style={{ color: "#999" }}>
                {Math.round(item.similarity * 100)}%
              </span>
              {isApplied ? (
                <Button size="small" disabled icon={<CheckOutlined />}>
                  {t("select.applied")}
                </Button>
              ) : (
                <Button
                  type="primary"
                  size="small"
                  onClick={() => handleApplyMapping(item.column1, item.column2)}
                >
                  {t("select.applyMapping")}
                </Button>
              )}
            </div>
          );
        })}
        {similarColumns.length === 0 && (
          <Empty description={t("select.noSimilarColumns")} />
        )}
      </Modal>
    </div>
  );
}

export default ColumnSelector;
