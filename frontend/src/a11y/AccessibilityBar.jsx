import React, { useEffect, useRef } from "react";
import { FONT_SCALES, SPACING_LEVELS, resetDisplay, setPreferences, usePreferences } from "./preferences";

const step = (list, value, by) => list[Math.min(list.length - 1, Math.max(0, list.indexOf(value) + by))];

const skipToContent = (e) => {
  e.preventDefault();
  const main = document.getElementById("main-content");
  const target = main.querySelector(".content, main, form") || main;
  target.setAttribute("tabindex", "-1");
  target.focus();
  target.scrollIntoView();
};

const THEME_BUTTONS = [
  { theme: "white", label: "White theme" },
  { theme: "gray", label: "Gray theme" },
  { theme: "black", label: "Black high contrast theme" },
];

export default function AccessibilityBar() {
  const { lang, fontScale, spacing, theme, highlightLinks } = usePreferences();
  const font = (by) => setPreferences({ fontScale: step(FONT_SCALES, fontScale, by) });
  const space = (by) => setPreferences({ spacing: step(SPACING_LEVELS, spacing, by) });

  // a11y.css places the sidebar and page header below the bar, whose height changes as it wraps.
  const bar = useRef(null);
  useEffect(() => {
    const observer = new ResizeObserver(() => document.documentElement.style.setProperty("--a11y-bar-height", `${bar.current?.offsetHeight || 0}px`));
    observer.observe(bar.current);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={bar} className="a11y-bar" role="region" aria-label="Accessibility options">
      <a href="#main-content" className="a11y-skip" onClick={skipToContent}>
        Skip to main content
      </a>

      <div className="a11y-group" role="group" aria-label="Text size">
        <button type="button" onClick={() => font(-1)} disabled={fontScale === FONT_SCALES[0]} aria-label="Decrease text size" title="Decrease text size">
          A-
        </button>
        <button type="button" onClick={() => setPreferences({ fontScale: 1 })} aria-label="Normal text size" title="Normal text size">
          A
        </button>
        <button type="button" onClick={() => font(1)} disabled={fontScale === FONT_SCALES[FONT_SCALES.length - 1]} aria-label="Increase text size" title="Increase text size">
          A+
        </button>
      </div>

      <div className="a11y-group" role="group" aria-label="Text spacing">
        <span className="a11y-caption">Spacing</span>
        <button type="button" onClick={() => space(-1)} disabled={spacing === SPACING_LEVELS[0]} aria-label="Decrease text spacing" title="Decrease text spacing">
          −
        </button>
        <button
          type="button"
          onClick={() => space(1)}
          disabled={spacing === SPACING_LEVELS[SPACING_LEVELS.length - 1]}
          aria-label="Increase text spacing"
          title="Increase text spacing"
        >
          +
        </button>
      </div>

      <div className="a11y-group" role="group" aria-label="Color theme">
        {THEME_BUTTONS.map((item) => (
          <button
            key={item.theme}
            type="button"
            className={`a11y-swatch a11y-swatch-${item.theme}`}
            onClick={() => setPreferences({ theme: item.theme })}
            aria-pressed={theme === item.theme}
            aria-label={item.label}
            title={item.label}
          >
            A
          </button>
        ))}
      </div>

      <div className="a11y-group">
        {/* <button type="button" onClick={() => setPreferences({ highlightLinks: !highlightLinks })} aria-pressed={highlightLinks}>
          Highlight links
        </button> */}
        <button type="button" onClick={resetDisplay}>
          Reset display
        </button>
      </div>

      <div className="a11y-group" role="group" aria-label="Language">
        <button type="button" lang="en" onClick={() => setPreferences({ lang: "en" })} aria-pressed={lang === "en"}>
          English
        </button>
        <button type="button" lang="hi" onClick={() => setPreferences({ lang: "hi" })} aria-pressed={lang === "hi"}>
          हिन्दी
        </button>
      </div>

      <span className="visually-hidden" role="status">
        {`${Math.round(fontScale * 100)}%`}
      </span>
    </div>
  );
}
