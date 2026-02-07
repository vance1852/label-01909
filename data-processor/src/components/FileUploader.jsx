import { useState } from "react";
import { Progress, Button, Spin, App } from "antd";
import {
  InboxOutlined,
  FileExcelOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  DeleteOutlined,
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

  const { fileA, fileB, setFileA, setFileB, setFileAData, setFileBData } =
    useAppStore();

  const handleSelectFile = async (type) => {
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

      const result = await window.electronAPI.file.selectFile();
      if (result.canceled) {
        setLoading(false);
        return;
      }

      setProgress(10);

      const validation = await window.electronAPI.file.validate(
        result.filePath,
      );
      if (!validation.valid) {
        const error = validation.errors[0];
        setError(
          t(`upload.errors.${error.type.toLowerCase()}`) || error.message,
        );
        setLoading(false);
        return;
      }

      setProgress(30);

      const fileInfo = await window.electronAPI.file.getFileInfo(
        result.filePath,
      );
      setFile(fileInfo);

      setProgress(50);

      const parseResult = await window.electronAPI.file.parse(result.filePath);

      for (let i = 50; i <= 100; i += 10) {
        setProgress(i);
        await new Promise((resolve) => setTimeout(resolve, 100));
      }

      setFileData(parseResult.data, parseResult.columns);
      setProgress(100);

      message.success(t("upload.status.success"));
    } catch (error) {
      console.error("File upload error:", error);
      setError(error.message || t("upload.errors.parseError"));
      message.error(t("upload.status.error"));
    } finally {
      setLoading(false);
    }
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

    return (
      <div
        className={`upload-card ${hasFile ? "has-file" : ""} ${error ? "error" : ""}`}
      >
        <div className="upload-header">
          <FileExcelOutlined className="upload-icon" />
          <div>
            <div className="upload-title">
              {isA ? t("upload.fileA") : t("upload.fileB")}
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
            className="upload-area"
            onClick={() => handleSelectFile(type)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              message.info(t("upload.dragText"));
            }}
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
