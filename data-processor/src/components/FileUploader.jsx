import { useState, useEffect, useRef } from "react";
import { Progress, Button, Spin, App, Tooltip } from "antd";
import {
  InboxOutlined,
  FileExcelOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  DeleteOutlined,
  QuestionCircleOutlined,
} from "@ant-design/icons";
import { useTranslation } from "react-i18next";
import useAppStore from "../stores/useAppStore";

function FileUploader() {
  const { t } = useTranslation();
  const { message } = App.useApp();
  const [loadingA, setLoadingA] = useState(false);
  const [loadingB, setLoadingB] = useState(false);
  const [progressA, setProgressA] = useState(0);
  const [progressB, setProgressB] = useState(0);
  const [errorA, setErrorA] = useState(null);
  const [errorB, setErrorB] = useState(null);
  const [dragOverA, setDragOverA] = useState(false);
  const [dragOverB, setDragOverB] = useState(false);

  const currentTypeRef = useRef(null);

  const { fileA, fileB, setFileA, setFileB, setFileAData, setFileBData } =
    useAppStore();

  // 监听解析进度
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

    const setLoading = type === "A" ? setLoadingA : setLoadingB;
    const setProgress = type === "A" ? setProgressA : setProgressB;
    const setError = type === "A" ? setErrorA : setErrorB;
    const setFile = type === "A" ? setFileA : setFileB;
    const setFileData = type === "A" ? setFileAData : setFileBData;

    try {
      setLoading(true);
      setError(null);
      setProgress(0);
      currentTypeRef.current = type;

      // 验证文件
      const validation = await window.electronAPI.file.validate(filePath);
      if (!validation.valid) {
        const error = validation.errors[0];
        setError(
          t(`upload.errors.${error.type.toLowerCase()}`) || error.message,
        );
        setLoading(false);
        return;
      }

      // 获取文件信息
      const fileInfo = await window.electronAPI.file.getFileInfo(filePath);
      setFile(fileInfo);

      // 解析文件（进度通过 IPC 事件实时更新）
      // 对于文件B，需要保存原始文件路径用于导出时保持格式
      const parseResult = await window.electronAPI.file.parse(filePath, {
        preserveWorkbook: type === "B",
      });

      if (type === "B") {
        // 文件B需要保存原始路径，用于导出时读取原始workbook
        setFileBData(parseResult.data, parseResult.columns, filePath);
      } else {
        setFileData(parseResult.data, parseResult.columns);
      }
      setProgress(100);

      message.success(t("upload.status.success"));
    } catch (error) {
      console.error("File upload error:", error);
      setError(error.message || t("upload.errors.parseError"));
      message.error(t("upload.status.error"));
    } finally {
      setLoading(false);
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

  // 处理拖拽上传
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
      // Electron environment: use file path directly
      await processFile(type, filePath);
    } else {
      // Web environment: store file and use virtual path
      await processFileFromBrowserFile(type, file);
    }
  };

  // Process a browser File object (web mode)
  const processFileFromBrowserFile = async (type, file) => {
    const { validateFile: webValidate, getFileInfo: webGetFileInfo, parseFile: webParse } = await import("../services/webFileService");

    const setLoading = type === "A" ? setLoadingA : setLoadingB;
    const setProgress = type === "A" ? setProgressA : setProgressB;
    const setError = type === "A" ? setErrorA : setErrorB;
    const setFile = type === "A" ? setFileA : setFileB;
    const setFileData = type === "A" ? setFileAData : setFileBData;

    try {
      setLoading(true);
      setError(null);
      setProgress(0);
      currentTypeRef.current = type;

      const validation = webValidate(file);
      if (!validation.valid) {
        const error = validation.errors[0];
        setError(t(`upload.errors.${error.type.toLowerCase()}`) || error.message);
        setLoading(false);
        return;
      }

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
      message.success(t("upload.status.success"));
    } catch (error) {
      console.error("File upload error:", error);
      setError(error.message || t("upload.errors.parseError"));
      message.error(t("upload.status.error"));
    } finally {
      setLoading(false);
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
    } else {
      setFileB(null);
      setFileBData(null, []);
      setProgressB(0);
      setErrorB(null);
    }
  };

  const formatFileSize = (bytes) => {
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  };

  const renderUploadCard = (type, file, loading, progress, error) => {
    const isA = type === "A";
    const hasFile = !!file;
    const isDragOver = isA ? dragOverA : dragOverB;

    return (
      <div
        className={`upload-card ${hasFile ? "has-file" : ""} ${error ? "error" : ""} ${isDragOver ? "drag-over" : ""}`}
      >
        <div className="upload-header">
          <FileExcelOutlined className="upload-icon" />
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
        </div>

        {loading ? (
          <div className="upload-area">
            <Spin size="large" />
            <div className="upload-text" style={{ marginTop: 16 }}>
              {t("upload.status.uploading")}
            </div>
            <Progress
              percent={progress}
              size="small"
              style={{ width: 200, margin: "16px auto 0" }}
              format={(p) => `${p}%`}
            />
          </div>
        ) : hasFile ? (
          <div className="file-info">
            <FileExcelOutlined className="file-icon" />
            <div className="file-details">
              <div className="file-name">{file.name}</div>
              <div className="file-meta">
                {formatFileSize(file.size)} | {file.ext.toUpperCase()}
              </div>
            </div>
            <div className="file-status">
              <CheckCircleOutlined
                className="status-success"
                style={{ fontSize: 24 }}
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

        {error && (
          <div style={{ marginTop: 8, color: "#ff4d4f", fontSize: 12 }}>
            <CloseCircleOutlined /> {error}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="upload-section">
      {renderUploadCard("A", fileA, loadingA, progressA, errorA)}
      {renderUploadCard("B", fileB, loadingB, progressB, errorB)}
    </div>
  );
}

export default FileUploader;
