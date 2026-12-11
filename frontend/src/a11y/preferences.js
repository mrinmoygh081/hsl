/** Language and display preferences: kept in this browser and applied to <html> (styles in public/assets/css/a11y.css). */
import { useSyncExternalStore } from "react";
import { loadLanguage } from "../i18n/translate";

const STORAGE_KEY = "ovms-accessibility";

export const FONT_SCALES = [0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
export const SPACING_LEVELS = [-1, 0, 1, 2, 3];
export const THEMES = ["white", "black", "gray"];

const DEFAULTS = { lang: "en", fontScale: 1, spacing: 0, theme: "white", highlightLinks: false };

const oneOf = (list, value, fallback) => (list.includes(value) ? value : fallback);

function read() {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
  } catch {
    // Storage blocked or damaged: use the defaults.
  }
  return {
    lang: oneOf(["en", "hi"], saved.lang, DEFAULTS.lang),
    fontScale: oneOf(FONT_SCALES, saved.fontScale, DEFAULTS.fontScale),
    spacing: oneOf(SPACING_LEVELS, saved.spacing, DEFAULTS.spacing),
    theme: oneOf(THEMES, saved.theme, DEFAULTS.theme),
    highlightLinks: saved.highlightLinks === true,
  };
}

let preferences = read();
const listeners = new Set();

function apply() {
  const html = document.documentElement;
  html.lang = preferences.lang;
  html.style.setProperty("--a11y-font-scale", preferences.fontScale);
  const flags = {
    "data-a11y-theme": preferences.theme !== "white" && preferences.theme,
    "data-a11y-spacing": preferences.spacing !== 0 && preferences.spacing,
    "data-a11y-links": preferences.highlightLinks && "on",
  };
  Object.entries(flags).forEach(([name, value]) => (value ? html.setAttribute(name, value) : html.removeAttribute(name)));
}

/** Call once before the first render, so the page never flashes in the wrong language or theme. */
export async function initPreferences() {
  try {
    await loadLanguage(preferences.lang);
  } catch (error) {
    console.error("Could not load the Hindi text:", error);
    preferences = { ...preferences, lang: "en" };
  }
  apply();
}

export async function setPreferences(changes) {
  if (changes.lang) await loadLanguage(changes.lang);
  preferences = { ...preferences, ...changes };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
  } catch {
    // Storage blocked: the choice lasts until the page is closed.
  }
  apply();
  listeners.forEach((listener) => listener());
}

/** Back to the standard display. The language is kept. */
export const resetDisplay = () => setPreferences({ ...DEFAULTS, lang: preferences.lang });

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const usePreferences = () => useSyncExternalStore(subscribe, () => preferences);
