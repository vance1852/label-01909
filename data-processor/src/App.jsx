import { useState, useEffect } from "react";
import {
  Steps,
  Button,
  Modal,
  Select,
  Tooltip,
  App as AntApp,
  List,
  Tag,
  Alert,
  notification,
} from "antd";
import {
  PageContainer,
  ProCard,
} from "@ant-design/pro-components";
import {
  CloudUploadOutlined,
  SelectOutlined,
  EyeOutlined,
  QuestionCircleOutlined,
  SettingOutlined,
  DatabaseOutlined,
  HistoryOutlined,
  SaveOutlined,
  BellOutlined,
} from "@ant-design/icons";
import { useTranslation } from "react-i18next";
import useAppStore from "./stores/useAppStore";
import FileUploader from "./components/FileUploader";
import ColumnSelector from "./components/ColumnSelector";
import DataPreview from "./components/DataPreview";
import HelpModal from "./components/HelpModal";
import { isWebMode } from "./services/webAdapter";

function AppContent({ onLocaleChange }) {
  const { t, i18n } = useTranslation();
  const { message, modal } = AntApp.useApp();
  const [helpVisible, setHelpVisible] = useState(false);
  const [settingsVisible, setSettingsVisible] = useState(false);
  const [checkpointsVisible, setCheckpointsVisible] = useState(false);
  const [checkpoints, setCheckpoints] = useState([]);
  const [updateInfo, setUpdateInfo] = useState(null);

  const {
    currentStep,
    setCurrentStep,
    locale,
    setLocale,
    canProceedToStep,
    reset,
    getCheckpointState,
    restoreFromCheckpoint,
    fileA,
    fileB,
    setFileA,
    setFileB,
    setFileAData,
    setFileBData,
  } = useAppStore();

  // 启动时自动检查更新（按规范要求，仅 Electron 模式）
  useEffect(() => {
    // Web 模式下跳过更新检查
    if (isWebMode()) return;

    const checkForUpdates = async () => {
      if (!window.electronAPI?.system?.checkUpdate) return;

      try {
        const result = await window.electronAPI.system.checkUpdate();
        if (result.hasUpdate && result.updateInfo) {
          setUpdateInfo(result);
          // 显示更新通知（仅下载更新信息，不自动下载安装包）
          notification.info({
            message: t("update.available"),
            description: `${t("update.newVersion")}: ${result.updateInfo.version}`,
            icon: <BellOutlined style={{ color: "#1890ff" }} />,
            duration: 10,
            btn: (
              <Button type="primary" size="small" onClick={() => {
                if (result.updateInfo.downloadUrl) {
                  window.open(result.updateInfo.downloadUrl, "_blank");
                }
              }}>
                {t("update.viewDetails")}
              </Button>
            ),
          });
        }
      } catch (error) {
        console.error("Update check error:", error);
      }
    };

    // 延迟检查更新，避免影响启动速度
    const timer = setTimeout(checkForUpdates, 2000);
    
    // 监听主进程发送的更新通知
    if (window.electronAPI?.onUpdateAvailable) {
      window.electronAPI.onUpdateAvailable((updateResult) => {
        if (updateResult.hasUpdate && updateResult.updateInfo) {
          setUpdateInfo(updateResult);
          notification.info({
            message: t("update.available"),
            description: `${t("update.newVersion")}: ${updateResult.updateInfo.version}`,
            icon: <BellOutlined style={{ color: "#1890ff" }} />,
            duration: 10,
          });
        }
      });
    }

    return () => clearTimeout(timer);
  }, [t]);

  // 启动时检查是否有可恢复的断点（仅 Electron 模式）
  useEffect(() => {
    // Web 模式下跳过断点检查
    if (isWebMode()) return;

    const checkForCheckpoints = async () => {
      if (!window.electronAPI?.checkpoint?.list) return;

      try {
        const result = await window.electronAPI.checkpoint.list();
        if (result.success && result.checkpoints.length > 0) {
          setCheckpoints(result.checkpoints);
          // 提示用户有未完成的任务
          modal.confirm({
            title: t("checkpoint.foundTitle"),
            content: t("checkpoint.foundContent"),
            okText: t("checkpoint.restore"),
            cancelText: t("checkpoint.ignore"),
            onOk: () => setCheckpointsVisible(true),
          });
        }
      } catch (error) {
        console.error("Check checkpoints error:", error);
      }
    };

    checkForCheckpoints();
  }, []);

  // 保存断点
  const handleSaveCheckpoint = async () => {
    if (isWebMode()) {
      message.info(t("web.checkpointNotSupported"), 5);
      return;
    }
    if (!window.electronAPI?.checkpoint?.save) return;

    try {
      const state = getCheckpointState();
      const result = await window.electronAPI.checkpoint.save(state);
      if (result.success) {
        message.success(t("checkpoint.saved"));
      } else {
        message.error(result.error);
      }
    } catch (error) {
      message.error(error.message);
    }
  };

  // 恢复断点
  const handleRestoreCheckpoint = async (checkpointId) => {
    if (isWebMode() || !window.electronAPI?.checkpoint?.restore) return;

    try {
      const result = await window.electronAPI.checkpoint.restore(checkpointId);
      if (result.success) {
        const state = result.state;

        // 重新解析文件（only possible in Electron mode with file paths）
        if (state.fileAPath && window.electronAPI.file.getFileInfo) {
          try {
            const fileInfo = await window.electronAPI.file.getFileInfo(
              state.fileAPath,
            );
            setFileA(fileInfo);
            const parseResult = await window.electronAPI.file.parse(
              state.fileAPath,
            );
            setFileAData(parseResult.data, parseResult.columns);
          } catch {
            // In web mode, file paths are virtual and may not persist across sessions
            console.warn("Could not restore File A - file re-upload required");
          }
        }

        if (state.fileBPath) {
          try {
            const fileInfo = await window.electronAPI.file.getFileInfo(
              state.fileBPath,
            );
            setFileB(fileInfo);
            const parseResult = await window.electronAPI.file.parse(
              state.fileBPath,
            );
            setFileBData(parseResult.data, parseResult.columns, state.fileBPath);
          } catch {
            console.warn("Could not restore File B - file re-upload required");
          }
        }

        // 恢复其他状态
        restoreFromCheckpoint(state);

        // 删除已恢复的断点
        await window.electronAPI.checkpoint.delete(checkpointId);

        setCheckpointsVisible(false);
        message.success(t("checkpoint.restored"));
      } else {
        message.error(result.error);
      }
    } catch (error) {
      message.error(error.message);
    }
  };

  // 删除断点
  const handleDeleteCheckpoint = async (checkpointId) => {
    if (isWebMode() || !window.electronAPI?.checkpoint?.delete) return;

    try {
      await window.electronAPI.checkpoint.delete(checkpointId);
      setCheckpoints(checkpoints.filter((c) => c.id !== checkpointId));
      message.success(t("common.success"));
    } catch (error) {
      message.error(error.message);
    }
  };

  // 刷新断点列表
  const refreshCheckpoints = async () => {
    if (isWebMode() || !window.electronAPI?.checkpoint?.list) return;

    try {
      const result = await window.electronAPI.checkpoint.list();
      if (result.success) {
        setCheckpoints(result.checkpoints);
      }
    } catch (error) {
      console.error("Refresh checkpoints error:", error);
    }
  };

  const steps = [
    { title: t("steps.upload"), icon: <CloudUploadOutlined /> },
    { title: t("steps.select"), icon: <SelectOutlined /> },
    { title: t("steps.preview"), icon: <EyeOutlined /> },
  ];

  const handleNext = () => {
    if (canProceedToStep(currentStep + 1)) {
      setCurrentStep(currentStep + 1);
    } else {
      message.warning(t("common.warning"));
    }
  };

  const handlePrev = () => {
    setCurrentStep(currentStep - 1);
  };

  const handleLocaleChange = async (value) => {
    setLocale(value);
    i18n.changeLanguage(value === "en-US" ? "en" : "zh");
    onLocaleChange?.(value);
    if (window.electronAPI) {
      await window.electronAPI.system.setLocale(value);
    }
    setSettingsVisible(false);
  };

  const handleReset = () => {
    modal.confirm({
      title: t("common.confirm"),
      content: t("common.reset") + "?",
      onOk: () => {
        reset();
        message.success(t("common.success"));
      },
    });
  };

  const renderStepContent = () => {
    switch (currentStep) {
      case 0:
        return <FileUploader />;
      case 1:
        return <ColumnSelector />;
      case 2:
        return <DataPreview />;
      default:
        return null;
    }
  };

  return (
    <div className="app-container">
      <PageContainer
        header={{
          title: (
            <div className="header-left">
              <DatabaseOutlined className="app-logo" />
              <div className="app-title">
                <h1>{t("app.title")}</h1>
                <p>{t("app.subtitle")}</p>
              </div>
            </div>
          ),
          extra: [
            <Tooltip title={t("checkpoint.save")} key="save">
              <Button
                type="text"
                icon={<SaveOutlined />}
                onClick={handleSaveCheckpoint}
                disabled={!fileA && !fileB}
              />
            </Tooltip>,
            <Tooltip title={t("checkpoint.history")} key="history">
              <Button
                type="text"
                icon={<HistoryOutlined />}
                onClick={() => {
                  refreshCheckpoints();
                  setCheckpointsVisible(true);
                }}
              />
            </Tooltip>,
            <Tooltip title={t("common.help")} key="help">
              <Button
                type="text"
                icon={<QuestionCircleOutlined />}
                onClick={() => setHelpVisible(true)}
              />
            </Tooltip>,
            <Tooltip title={t("settings.title")} key="settings">
              <Button
                type="text"
                icon={<SettingOutlined />}
                onClick={() => setSettingsVisible(true)}
              />
            </Tooltip>,
            <Button onClick={handleReset} key="reset">{t("common.reset")}</Button>,
          ],
        }}
        content={t("app.subtitle")}
      >
        {isWebMode() && (
          <Alert
            message={t("web.banner")}
            type="info"
            showIcon
            closable
            style={{ marginBottom: 16 }}
          />
        )}
        
        {updateInfo && updateInfo.hasUpdate && (
          <Alert
            message={`${t("update.available")}: v${updateInfo.updateInfo.version}`}
            description={updateInfo.updateInfo.releaseNotes}
            type="info"
            showIcon
            closable
            style={{ marginBottom: 16 }}
            action={
              updateInfo.updateInfo.downloadUrl && (
                <Button size="small" type="primary" onClick={() => window.open(updateInfo.updateInfo.downloadUrl, "_blank")}>
                  {t("update.download")}
                </Button>
              )
            }
          />
        )}

        <ProCard>
          <div className="steps-container">
            <Steps current={currentStep} items={steps} />
          </div>
          <div className="step-content">{renderStepContent()}</div>
          {currentStep < 2 && (
            <div className="step-actions">
              <Button disabled={currentStep === 0} onClick={handlePrev}>
                {t("common.prev")}
              </Button>
              <Button
                type="primary"
                onClick={handleNext}
                disabled={!canProceedToStep(currentStep + 1)}
              >
                {t("common.next")}
              </Button>
            </div>
          )}
        </ProCard>
      </PageContainer>

      <HelpModal visible={helpVisible} onClose={() => setHelpVisible(false)} />
      <Modal
        title={t("settings.title")}
        open={settingsVisible}
        onCancel={() => setSettingsVisible(false)}
        footer={null}
        width={400}
      >
        <div style={{ padding: "16px 0" }}>
          <label style={{ display: "block", marginBottom: 8, fontWeight: 500 }}>
            {t("settings.language")}
          </label>
          <Select
            value={locale}
            onChange={handleLocaleChange}
            style={{ width: "100%" }}
            options={[
              { value: "zh-CN", label: t("settings.chinese") },
              { value: "en-US", label: t("settings.english") },
            ]}
          />
        </div>
      </Modal>

      {/* 断点恢复弹窗 */}
      <Modal
        title={t("checkpoint.history")}
        open={checkpointsVisible}
        onCancel={() => setCheckpointsVisible(false)}
        footer={null}
        width={600}
      >
        {checkpoints.length === 0 ? (
          <div style={{ textAlign: "center", padding: 24, color: "#999" }}>
            {t("checkpoint.empty")}
          </div>
        ) : (
          <List
            dataSource={checkpoints}
            renderItem={(item) => (
              <List.Item
                actions={[
                  <Button
                    type="primary"
                    size="small"
                    onClick={() => handleRestoreCheckpoint(item.id)}
                  >
                    {t("checkpoint.restore")}
                  </Button>,
                  <Button
                    danger
                    size="small"
                    onClick={() => handleDeleteCheckpoint(item.id)}
                  >
                    {t("common.cancel")}
                  </Button>,
                ]}
              >
                <List.Item.Meta
                  title={
                    <span>
                      {item.fileAName} → {item.fileBName}
                      <Tag color="blue" style={{ marginLeft: 8 }}>
                        {t(
                          `steps.${["upload", "select", "preview"][item.currentStep]}`,
                        )}
                      </Tag>
                    </span>
                  }
                  description={
                    <span style={{ fontSize: 12, color: "#999" }}>
                      {t("checkpoint.createdAt")}:{" "}
                      {new Date(item.createdAt).toLocaleString()}
                    </span>
                  }
                />
              </List.Item>
            )}
          />
        )}
      </Modal>
    </div>
  );
}

function App({ onLocaleChange }) {
  return (
    <AntApp>
      <AppContent onLocaleChange={onLocaleChange} />
    </AntApp>
  );
}

export default App;
