import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import en from "./locales/en.ts";
import hi from "./locales/hi.ts";
import mr from "./locales/mr.ts";
import bn from "./locales/bn.ts";
import gu from "./locales/gu.ts";
import kn from "./locales/kn.ts";
import ml from "./locales/ml.ts";
import ta from "./locales/ta.ts";
import te from "./locales/te.ts";

export const SUPPORTED_LANGUAGES = [
  { code: "en", label: "English" },
  { code: "hi", label: "हिन्दी" },
  { code: "mr", label: "मराठी" },
  { code: "bn", label: "বাংলা" },
  { code: "gu", label: "ગુજરાતી" },
  { code: "kn", label: "ಕನ್ನಡ" },
  { code: "ml", label: "മലയാളം" },
  { code: "ta", label: "தமிழ்" },
  { code: "te", label: "తెలుగు" },
] as const;

void i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: {
      en: { translation: en },
      hi: { translation: hi },
      mr: { translation: mr },
      bn: { translation: bn },
      gu: { translation: gu },
      kn: { translation: kn },
      ml: { translation: ml },
      ta: { translation: ta },
      te: { translation: te },
    },
    fallbackLng: "en",
    supportedLngs: ["en", "hi", "mr", "bn", "gu", "kn", "ml", "ta", "te"],
    interpolation: { escapeValue: false },
    detection: {
      order: ["localStorage", "navigator"],
      caches: ["localStorage"],
      lookupLocalStorage: "gogov-language",
    },
  });

export default i18n;
