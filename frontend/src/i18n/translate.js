/**
 * English -> Hindi lookup for screen text.
 *
 * Screens are written in English. The custom JSX runtime in this folder passes every
 * displayed string through translate(), so a new screen only needs its text added to hi.json:
 *   strings  - "English text": "हिंदी" (case and trailing punctuation are ignored)
 *   patterns - same, with {} standing for a changing part
 * Text that is not in hi.json is shown in English.
 */
let language = "en";
let strings = null;
let patterns = [];
const cache = new Map();

const EDGES = /^([\s+|•✓✅⚠⏰⌛️,.]*)([\s\S]*?)([\s:.!*?…,→]*)$/u;

const normalise = (text) =>
  text
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

const toRegExp = (pattern) => new RegExp(`^${pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\\\{\\\}/g, "(.+?)")}$`, "i");

export async function loadLanguage(lang) {
  if (lang === "hi" && !strings) {
    const data = (await import("./hi.json")).default;
    strings = new Map(Object.entries(data.strings).map(([en, hi]) => [normalise(en), hi]));
    patterns = Object.entries(data.patterns).map(([en, hi]) => [toRegExp(en), hi]);
  }
  language = lang;
}

function lookup(text) {
  const trimmed = text.trim();
  const exact = strings.get(normalise(trimmed));
  if (exact !== undefined) return text.replace(trimmed, () => exact);

  const [, before, core, after] = text.match(EDGES);
  const inner = strings.get(normalise(core));
  if (inner !== undefined) {
    const isSentence = after.trim() === "." && core.split(" ").length > 2;
    return before + inner + (isSentence ? after.replace(".", "।") : after);
  }

  for (const [regExp, hindi] of patterns) {
    const match = trimmed.match(regExp);
    if (match) {
      let next = 0;
      return hindi.replace(/\{(\d*)\}/g, (_, index) => {
        const part = match[index ? Number(index) : ++next] ?? "";
        return lookup(part);
      });
    }
  }
  return text;
}

export function translate(text) {
  if (language === "en" || !strings || typeof text !== "string" || !/[A-Za-z]/.test(text) || text.length > 400) return text;
  let result = cache.get(text);
  if (result === undefined) {
    result = lookup(text);
    if (cache.size > 5000) cache.clear();
    cache.set(text, result);
  }
  return result;
}
