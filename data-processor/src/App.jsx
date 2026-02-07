import { useState } from "react";
import { Steps, Button, Modal, Select, Tooltip, App as AntApp } from "antd";
import {
  CloudUploadOutlined,
  SelectOutlined,
  EyeOutlined,
  QuestionCircleOutlined,
  SettingOutlined,
  DatabaseOutlined,
} from "@ant-design/icons";
import { useTranslation } from "react-i18next";
import useAppStore from "./stores/useAppStore";
import FileUploader from "./components/FileUploader";
import ColumnSelector from "./components/ColumnSelector";
import DataPreview from "./components/DataPreview";
import HelpModal from "./components/HelpModal";

function AppContent({ onLocaleChange }) {
  const { t, i18n } = useTranslation();
  const { message, modal } = AntApp.useApp();
  const [helpVisible, setHelpVisible] = useState(false);
  const [settingsVisible, setSettingsVisible] = useState(false);

  const {
    currentStep,
    setCurrentStep,
    locale,
    setLocale,
    canProceedToStep,
    reset,
  } = useAppStore();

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
      <header className="app-header">
        <div className="header-left">
          <DatabaseOutlined className="app-logo" />
          <div className="app-title">
            <h1>{t("app.title")}</h1>
            <p>{t("app.subtitle")}</p>
          </div>
        </div>
        <div className="header-right">
          <Tooltip title={t("common.help")}>
            <Button
              type="text"
              icon={<QuestionCircleOutlined />}
              onClick={() => setHelpVisible(true)}
            />
          </Tooltip>
          <Tooltip title={t("settings.title")}>
            <Button
              type="text"
              icon={<SettingOutlined />}
              onClick={() => setSettingsVisible(true)}
            />
          </Tooltip>
          <Button onClick={handleReset}>{t("common.reset")}</Button>
        </div>
      </header>

      <main className="app-content">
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
      </main>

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
