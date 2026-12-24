import React, {
  createContext,
  useContext,
  useEffect,
  useState
} from "react";

import { t, setLanguage } from "./utils/i18n";

const Workspace = createContext(null);

export const useWorkspace = () => useContext(Workspace);

function savedPreferences() {
  const size = Number(localStorage.getItem("sft-font-size"));
  const language = localStorage.getItem("sft-language");

  return {
    language: ["en", "hi", "mr", "kn", "te"].includes(language)
        ? language
        : "en",
    simple: localStorage.getItem("sft-simple-mode") === "true",
    contrast: localStorage.getItem("sft-high-contrast") === "true",
    size:
        Number.isFinite(size) && size >= 100 && size <= 150
            ? size
            : 100
  };
}

export function WorkspaceProvider({ children }) {
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState(null);
  const [preferences, setPreferences] = useState(savedPreferences);
  const [reviewCount, setReviewCount] = useState(0);

  useEffect(() => {
    document.body.classList.toggle(
        "mode-simple",
        preferences.simple
    );

    document.body.classList.toggle(
        "theme-high-contrast",
        preferences.contrast
    );

    document.documentElement.style.fontSize =
        preferences.size + "%";

    document.documentElement.lang = preferences.language;

    setLanguage(preferences.language);

    localStorage.setItem("sft-language", preferences.language);
    localStorage.setItem(
        "sft-simple-mode",
        String(preferences.simple)
    );
    localStorage.setItem(
        "sft-high-contrast",
        String(preferences.contrast)
    );
    localStorage.setItem(
        "sft-font-size",
        String(preferences.size)
    );
  }, [preferences]);

  useEffect(() => {
    if (!notice) return;

    const timer = setTimeout(() => setNotice(null), 6000);

    return () => clearTimeout(timer);
  }, [notice]);

  const notify = (message, error = false) => {
    setNotice({ message, error });
  };

  const changed = () => {
    setRevision(value => value + 1);
  };

  const updatePreferences = next => {
    const value =
        typeof next === "function"
            ? next(preferences)
            : next;

    setLanguage(value.language);
    setPreferences(value);
  };

  return (
      <Workspace.Provider
          value={{
            revision,
            changed,
            notify,
            notice,
            preferences,
            setPreferences: updatePreferences,
            t,
            reviewCount,
            setReviewCount
          }}
      >
        {children}
      </Workspace.Provider>
  );
}
