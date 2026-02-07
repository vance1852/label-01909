import React from "react";
import { Modal, Collapse } from "antd";
import {
  CloudUploadOutlined,
  SelectOutlined,
  EyeOutlined,
  QuestionCircleOutlined,
} from "@ant-design/icons";
import { useTranslation } from "react-i18next";

function HelpModal({ visible, onClose }) {
  const { t } = useTranslation();

  const faqItems = [
    {
      key: "1",
      label: t("help.faq1Q"),
      children: <p>{t("help.faq1A")}</p>,
    },
    {
      key: "2",
      label: t("help.faq2Q"),
      children: <p>{t("help.faq2A")}</p>,
    },
    {
      key: "3",
      label: t("help.faq3Q"),
      children: <p>{t("help.faq3A")}</p>,
    },
  ];

  return (
    <Modal
      title={t("help.title")}
      open={visible}
      onCancel={onClose}
      footer={null}
      width={600}
      className="help-modal"
    >
      <div className="help-section">
        <div className="help-title">
          <CloudUploadOutlined style={{ marginRight: 8, color: "#1890ff" }} />
          {t("help.step1Title")}
        </div>
        <div className="help-content">{t("help.step1Content")}</div>
      </div>

      <div className="help-section">
        <div className="help-title">
          <SelectOutlined style={{ marginRight: 8, color: "#1890ff" }} />
          {t("help.step2Title")}
        </div>
        <div className="help-content">{t("help.step2Content")}</div>
      </div>

      <div className="help-section">
        <div className="help-title">
          <EyeOutlined style={{ marginRight: 8, color: "#1890ff" }} />
          {t("help.step3Title")}
        </div>
        <div className="help-content">{t("help.step3Content")}</div>
      </div>

      <div className="help-section">
        <div className="help-title">
          <QuestionCircleOutlined
            style={{ marginRight: 8, color: "#1890ff" }}
          />
          {t("help.faq")}
        </div>
        <Collapse items={faqItems} bordered={false} />
      </div>
    </Modal>
  );
}

export default HelpModal;
