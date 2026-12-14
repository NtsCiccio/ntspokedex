import type { InitOptions } from "i18next";
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import en from "./locales/en.json";
import it from "./locales/it.json";

const SUPPORTED_LANGUAGES = ["it", "en"];
const storedLanguage = (() => {
  try {
    return localStorage.getItem("language");
  } catch {
    // storage disabled: start in the default language, the switch still works for the session
    return null;
  }
})();
const initialLanguage =
  storedLanguage && SUPPORTED_LANGUAGES.includes(storedLanguage) ? storedLanguage : "it";

const i18nConfig: InitOptions = {
  resources: {
    en: { translation: en },
    it: { translation: it },
  },
  lng: initialLanguage,
  fallbackLng: "en",
  interpolation: {
    escapeValue: false,
  },
};

i18n.use(initReactI18next).init(i18nConfig);

document.documentElement.lang = i18n.language;
i18n.on("languageChanged", (language) => {
  document.documentElement.lang = language;
  try {
    localStorage.setItem("language", language);
  } catch {
    // storage full or disabled: keep the current language for this session
  }
});

export default i18n;
