import React from "react";
import ReactDOM from "react-dom/client";
import { ConfigProvider } from "antd";
import zhCN from "antd/locale/zh_CN";
import enUS from "antd/locale/en_US";
import App from "./App";
import { I18nextProvider } from "react-i18next";
import i18n from "./i18n";
import { installWebAdapter } from "./services/webAdapter";
import "./styles/global.scss";

// Install browser-based file processing when not in Electron
installWebAdapter();

const root = ReactDOM.createRoot(document.getElementById("root"));

function Root() {
  const [locale, setLocale] = React.useState(zhCN);

  React.useEffect(() => {
    const loadLocale = async () => {
      if (window.electronAPI) {
        const savedLocale = await window.electronAPI.system.getLocale();
        setLocale(savedLocale === "en-US" ? enUS : zhCN);
        i18n.changeLanguage(savedLocale === "en-US" ? "en" : "zh");
      }
    };
    loadLocale();
  }, []);

  return (
    <I18nextProvider i18n={i18n}>
      <ConfigProvider
        locale={locale}
        theme={{
          token: {
            colorPrimary: "#1890ff",
            borderRadius: 4,
          },
        }}
      >
        <App
          onLocaleChange={(loc) => setLocale(loc === "en-US" ? enUS : zhCN)}
        />
      </ConfigProvider>
    </I18nextProvider>
  );
}

root.render(<Root />);
