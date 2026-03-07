import React, { useState, useEffect, useRef } from "react";
import { Progress, Button, Spin, App, Tooltip, Tag, Alert } from "antd";
import {
  InboxOutlined,
  FileExcelOutlined,
  FileTextOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  DeleteOutlined,
  QuestionCircleOutlined,
  LoadingOutlined,
  CloudUploadOutlined,
  DesktopOutlined,
} from "@ant-design/icons";
import { useTranslation } from "react-i18next";
import useAppStore from "../stores/useAppStore";
import { isWebMode } from "../services/webAdapter";

// 文件格式图标映射（按规范要求：包含文件格式图标）
const FORMAT_ICONS = {
  ".csv": <FileTextOutlined style={{ color: "#52c41a", fontSize: 32 }} />,
  ".tsv": <FileTextOutlined style={{ color: "#13c2c2", fontSize: 32 }} />,
  ".xlsx": <FileExcelOutlined style={{ color: "#1890ff", fontSize: 32 }} />,
  ".xlsm": <FileExcelOutlined style={{ color: "#722ed1", fontSize: 32 }} />,
  ".xls": <FileExcelOutlined style={{ color: "#fa8c16", fontSize: 32 }} />,
};

// 文件格式说明（按规范要求：包含格式说明）
const FORMAT_DESCRIPTIONS = {
  ".csv": "CSV (逗号分隔值)",
  ".tsv": "TSV (制表符分隔值)",
  ".xlsx": "Excel 2007+",
  ".xlsm": "Excel (含宏)",
  ".xls": "Excel 97-2003",
};

// 上传状态枚举（按规范要求：准备中、上传中、上传完成、上传失败）
const UPLOAD_STATUS = {
  IDLE: "idle",           // 空闲
  READY: "ready",         // 准备中
  UPLOADING: "uploading", // 上传中
  SUCCESS: "success",     // 上传完成
  ERROR: "error",         // 上传失败
};

// 状态文本映射
const getStatusText = (status, t) => {
  switch (status) {
    case UPLOAD_STATUS.READY: return t("upload.status.ready");
    case UPLOAD_STATUS.UPLOADING: return t("upload.status.uploading");
    case UPLOAD_STATUS.SUCCESS: return t("upload.status.success");
    case UPLOAD_STATUS.ERROR: return t("upload.status.error");
    default: return "";
  }
};

// 状态颜色映射
const getStatusColor = (status) => {
  switch (status) {
    case UPLOAD_STATUS.READY: return "processing";
    case UPLOAD_STATUS.UPLOADING: return "processing";
    case UPLOAD_STATUS.SUCCESS: return "success";
    case UPLOAD_STATUS.ERROR: return "error";
    default: return "default";
  }
};

function FileUploader() {
  const { t } = useTranslation();
  const { message } = App.useApp();
  const [statusA, setStatusA] = useState(UPLOAD_STATUS.IDLE);
  const [statusB, setStatusB] = useState(UPLOAD_STATUS.IDLE);
  const [progressA, setProgressA] = useState(0);
  const [progressB, setProgressB] = useState(0);
  const [errorA, setErrorA] = useState(null);
  const [errorB, setErrorB] = useState(null);
  const [dragOverA, setDragOverA] = useState(false);
  const [dragOverB, setDragOverB] = useState(false);

  const currentTypeRef = useRef(null);

  const { fileA, fileB, setFileA, setFileB, setFileAData, setFileBData } =
    useAppStore();

  // 错误类型到 i18n 键的映射
  const ERROR_TYPE_MAP = {
    "FORMAT_ERROR": "formatError",
    "FILE_TOO_LARGE": "fileTooLarge",
    "PERMISSION_DENIED": "permissionDenied",
    "FILE_NOT_FOUND": "fileNotFound",
    "FILE_CORRUPTED": "fileCorrupted",
    "FORMAT_MISMATCH": "formatMismatch",
    "PARSE_ERROR": "parseError",
  };

  const getErrorMessage = (error) => {
    const errorType = error.type || "";
    const i18nKey = ERROR_TYPE_MAP[errorType] || errorType.toLowerCase().replace(/_/g, "");
    const translated = t(`upload.errors.${i18nKey}`);
    return translated.startsWith("upload.errors.") ? error.message : translated;
  };

  // 监听解析进度（实时更新，精确到1%）
  useEffect(() => {
    if (!window.electronAPI) return;

    const unsubscribe = window.electronAPI.onParseProgress((percent) => {
      if (currentTypeRef.current === "A") {
        setProgressA(percent);
      } else if (currentTypeRef.current === "B") {
        setProgressB(percent);
      }
    });

    return () => unsubscribe?.();
  }, []);

  const processFile = async (type, filePath) => {
    if (!window.electronAPI) {
      message.error("Electron API not available");
      return;
    }

    const setStatus = type === "A" ? setStatusA : setStatusB;
    const setProgress = type === "A" ? setProgressA : setProgressB;
    const setError = type === "A" ? setErrorA : setErrorB;
    const setFile = type === "A" ? setFileA : setFileB;
    const setFileData = type === "A" ? setFileAData : setFileBData;

    try {
      // 状态：准备中
      setStatus(UPLOAD_STATUS.READY);
      setError(null);
      setProgress(0);
      currentTypeRef.current = type;

      // 验证文件
      const validation = await window.electronAPI.file.validate(filePath);
      if (!validation.valid) {
        const error = validation.errors[0];
        setError(getErrorMessage(error));
        setStatus(UPLOAD_STATUS.ERROR);
        return;
      }

      // 状态：上传中
      setStatus(UPLOAD_STATUS.UPLOADING);

      // 获取文件信息
      const fileInfo = await window.electronAPI.file.getFileInfo(filePath);
      setFile(fileInfo);

      // 解析文件（进度实时更新，精确到1%）
      const parseResult = await window.electronAPI.file.parse(filePath, {
        preserveWorkbook: type === "B",
      });

      if (type === "B") {
        setFileBData(parseResult.data, parseResult.columns, filePath);
      } else {
        setFileData(parseResult.data, parseResult.columns);
      }
      setProgress(100);

      // 状态：上传完成
      setStatus(UPLOAD_STATUS.SUCCESS);
      message.success(t("upload.status.success"));
    } catch (error) {
      console.error("File upload error:", error);
      setError(error.message || t("upload.errors.parseError"));
      // 状态：上传失败
      setStatus(UPLOAD_STATUS.ERROR);
      message.error(t("upload.status.error"));
    } finally {
      currentTypeRef.current = null;
    }
  };

  const handleSelectFile = async (type) => {
    if (!window.electronAPI) {
      message.error("Electron API not available");
      return;
    }

    try {
      const result = await window.electronAPI.file.selectFile();
      if (result.canceled) return;

      await processFile(type, result.filePath);
    } catch (error) {
      console.error("File selection error:", error);
      message.error(error.message);
    }
  };

  const handleDrop = async (e, type) => {
    e.preventDefault();
    e.stopPropagation();

    if (type === "A") setDragOverA(false);
    else setDragOverB(false);

    const files = e.dataTransfer.files;
    if (files.length === 0) return;

    const file = files[0];
    const filePath = file.path;

    if (filePath) {
      await processFile(type, filePath);
    } else {
      await processFileFromBrowserFile(type, file);
    }
  };

  const processFileFromBrowserFile = async (type, file) => {
    const { validateFile: webValidate, getFileInfo: webGetFileInfo, parseFile: webParse } = await import("../services/webFileService");

    const setStatus = type === "A" ? setStatusA : setStatusB;
    const setProgress = type === "A" ? setProgressA : setProgressB;
    const setError = type === "A" ? setErrorA : setErrorB;
    const setFile = type === "A" ? setFileA : setFileB;
    const setFileData = type === "A" ? setFileAData : setFileBData;

    try {
      setStatus(UPLOAD_STATUS.READY);
      setError(null);
      setProgress(0);
      currentTypeRef.current = type;

      const validation = webValidate(file);
      if (!validation.valid) {
        const error = validation.errors[0];
        setError(getErrorMessage(error));
        setStatus(UPLOAD_STATUS.ERROR);
        return;
      }

      setStatus(UPLOAD_STATUS.UPLOADING);

      const fileInfo = webGetFileInfo(file);
      setFile(fileInfo);

      const parseResult = await webParse(file, { preserveWorkbook: type === "B" }, (percent) => {
        if (type === "A") setProgressA(percent);
        else setProgressB(percent);
      });

      if (type === "B") {
        setFileBData(parseResult.data, parseResult.columns, null);
      } else {
        setFileData(parseResult.data, parseResult.columns);
      }
      setProgress(100);
      setStatus(UPLOAD_STATUS.SUCCESS);
      message.success(t("upload.status.success"));
    } catch (error) {
      console.error("File upload error:", error);
      setError(error.message || t("upload.errors.parseError"));
      setStatus(UPLOAD_STATUS.ERROR);
      message.error(t("upload.status.error"));
    } finally {
      currentTypeRef.current = null;
    }
  };

  const handleDragOver = (e, type) => {
    e.preventDefault();
    e.stopPropagation();
    if (type === "A") setDragOverA(true);
    else setDragOverB(true);
  };

  const handleDragLeave = (e, type) => {
    e.preventDefault();
    e.stopPropagation();
    if (type === "A") setDragOverA(false);
    else setDragOverB(false);
  };

  const handleRemoveFile = (type) => {
    if (type === "A") {
      setFileA(null);
      setFileAData(null, []);
      setProgressA(0);
      setErrorA(null);
      setStatusA(UPLOAD_STATUS.IDLE);
    } else {
      setFileB(null);
      setFileBData(null, []);
      setProgressB(0);
      setErrorB(null);
      setStatusB(UPLOAD_STATUS.IDLE);
    }
  };

  const formatFileSize = (bytes) => {
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  };

  // 获取文件格式图标
  const getFormatIcon = (ext) => {
    return FORMAT_ICONS[ext?.toLowerCase()] || <FileExcelOutlined style={{ fontSize: 32 }} />;
  };

  const renderUploadCard = (type, file, status, progress, error) => {
    const isA = type === "A";
    const hasFile = !!file;
    const isDragOver = isA ? dragOverA : dragOverB;
    const isLoading = status === UPLOAD_STATUS.READY || status === UPLOAD_STATUS.UPLOADING;

    return (
      <div
        className={`upload-card ${hasFile ? "has-file" : ""} ${error ? "error" : ""} ${isDragOver ? "drag-over" : ""}`}
      >
        <div className="upload-header">
          <CloudUploadOutlined className="upload-icon" />
          <div>
            <div className="upload-title">
              {isA ? t("upload.fileA") : t("upload.fileB")}
              <Tooltip
                title={isA ? t("help.step1Content") : t("upload.fileBDesc")}
              >
                <QuestionCircleOutlined
                  style={{ marginLeft: 8, color: "#1890ff", cursor: "help" }}
                />
              </Tooltip>
            </div>
            <div className="upload-desc">
              {isA ? t("upload.fileADesc") : t("upload.fileBDesc")}
            </div>
          </div>
          {/* 状态指示标签 */}
          {status !== UPLOAD_STATUS.IDLE && (
            <Tag color={getStatusColor(status)} style={{ marginLeft: "auto" }}>
              {status === UPLOAD_STATUS.UPLOADING && <LoadingOutlined style={{ marginRight: 4 }} />}
              {getStatusText(status, t)}
            </Tag>
          )}
        </div>

        {isLoading ? (
          <div className="upload-area">
            <Spin size="large" indicator={<LoadingOutlined style={{ fontSize: 48 }} spin />} />
            <div className="upload-text" style={{ marginTop: 16 }}>
              {status === UPLOAD_STATUS.READY ? t("upload.status.ready") : t("upload.status.uploading")}
            </div>
            <Progress
              percent={progress}
              size="small"
              style={{ width: 200, margin: "16px auto 0" }}
              format={(p) => `${p}%`}
              status="active"
            />
          </div>
        ) : hasFile ? (
          <div className="file-info">
            {/* 按格式显示不同图标 */}
            {getFormatIcon(file.ext)}
            <div className="file-details">
              <div className="file-name">{file.name}</div>
              <div className="file-meta">
                {formatFileSize(file.size)} | {FORMAT_DESCRIPTIONS[file.ext?.toLowerCase()] || file.ext?.toUpperCase()}
              </div>
            </div>
            <div className="file-status">
              <CheckCircleOutlined
                className="status-success"
                style={{ fontSize: 24, color: "#52c41a" }}
              />
            </div>
            <Button
              type="text"
              danger
              icon={<DeleteOutlined />}
              onClick={() => handleRemoveFile(type)}
            />
          </div>
        ) : (
          <div
            className={`upload-area ${isDragOver ? "drag-active" : ""}`}
            onClick={() => handleSelectFile(type)}
            onDragOver={(e) => handleDragOver(e, type)}
            onDragLeave={(e) => handleDragLeave(e, type)}
            onDrop={(e) => handleDrop(e, type)}
          >
            <InboxOutlined className="upload-icon-large" />
            <div className="upload-text">{t("upload.dragText")}</div>
            <div className="upload-hint">{t("upload.supportedFormats")}</div>
            <div className="upload-hint">{t("upload.maxSize")}</div>
          </div>
        )}

        {/* 错误提示（按规范要求：包含文件格式图标和格式说明） */}
        {error && (
          <div className="upload-error-panel">
            <div className="error-message">
              <CloseCircleOutlined style={{ marginRight: 8 }} />
              {error}
            </div>
            <div className="supported-formats-hint">
              <div className="hint-title">{t("upload.supportedFormatsHint")}:</div>
              <div className="format-list">
                {Object.entries(FORMAT_ICONS).map(([ext, icon]) => (
                  <div key={ext} className="format-item">
                    {React.cloneElement(icon, { style: { fontSize: 16, marginRight: 4 } })}
                    <span>{ext}</span>
                    <span className="format-desc">({FORMAT_DESCRIPTIONS[ext]})</span>
                  </div>
                ))}
              </div>
            </div>
            <Button
              size="small"
              type="link"
              onClick={() => {
                if (type === "A") {
                  setErrorA(null);
                  setStatusA(UPLOAD_STATUS.IDLE);
                } else {
                  setErrorB(null);
                  setStatusB(UPLOAD_STATUS.IDLE);
                }
              }}
            >
              {t("common.retry")}
            </Button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="upload-section">
      {/* Web 版桌面推荐提示 */}
      {isWebMode() && (
        <Alert
          type="info"
          message={t("web.desktopRecommend")}
          description={t("web.desktopRecommendDesc")}
          icon={<DesktopOutlined />}
          showIcon
          style={{ marginBottom: 16 }}
        />
      )}
      {renderUploadCard("A", fileA, statusA, progressA, errorA)}
      {renderUploadCard("B", fileB, statusB, progressB, errorB)}
    </div>
  );
}

export default FileUploader;
