import { translate } from "./translate";

const TEXT_PROPS = ["placeholder", "placeholderText", "title", "alt", "aria-label"];
const PX = /^\d*\.?\d+px$/;
const FONT_PX = /font-size:\s*(\d*\.?\d+px)/g;

const scaled = (px) => `calc(${px} * var(--a11y-font-scale, 1))`;

const pressOnEnter = (e) => {
  if ((e.key === "Enter" || e.key === " ") && e.target === e.currentTarget) {
    e.preventDefault();
    e.currentTarget.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  }
};

/** Elements that act as buttons but are not: <span onClick>, icon onClick, clickable <div>, the searchable drop-downs. */
function isFakeButton(type, props) {
  if (!props.onClick || props.tabIndex !== undefined || ["a", "button", "input", "select", "label"].includes(type)) return false;
  if (props.role) return props.role === "combobox" && type === "div";
  if (typeof props.className === "string" && /\b(cursor-pointer|form-select)\b/.test(props.className)) return true;
  return typeof type === "string" && (type === "span" || (type === "div" && props.style?.cursor === "pointer"));
}

/**
 * Applied to every element the app creates (see jsx-runtime.js):
 * translates its text, lets its font size follow the A-/A+ setting, and makes clickable text usable by keyboard.
 */
export function enhanceProps(type, props) {
  if (!props) return props;
  let next = props;
  const set = (name, value) => {
    if (next === props) next = { ...props };
    next[name] = value;
  };

  const { children, style } = props;

  if (type === "style") {
    if (typeof children === "string") set("children", children.replace(FONT_PX, (_, px) => `font-size: ${scaled(px)}`));
    return next;
  }

  if (!props.contentEditable && type !== "textarea" && type !== "script") {
    if (typeof children === "string") {
      const text = translate(children);
      if (text !== children) {
        // Without a value attribute the browser submits the visible text, so pin it to the English.
        if (type === "option" && props.value === undefined) set("value", children);
        set("children", text);
      }
    } else if (Array.isArray(children)) {
      const list = children.map((child) => (typeof child === "string" ? translate(child) : child));
      if (list.some((child, i) => child !== children[i])) {
        if (type === "option" && props.value === undefined && children.every((c) => typeof c !== "object")) set("value", children.join(""));
        set("children", list);
      }
    }
  }

  // `title` of the app's own components may be used as data, so only HTML elements are translated.
  for (const name of TEXT_PROPS) {
    if (typeof props[name] === "string" && (typeof type === "string" || name.startsWith("placeholder"))) {
      const text = translate(props[name]);
      if (text !== props[name]) set(name, text);
    }
  }

  if (style && style.fontSize !== undefined && typeof type === "string") {
    const size = typeof style.fontSize === "number" ? `${style.fontSize}px` : style.fontSize;
    if (PX.test(size)) set("style", { ...style, fontSize: scaled(size) });
  }

  if (isFakeButton(type, props)) {
    if (!props.role) set("role", "button");
    set("tabIndex", 0);
    if (!props.onKeyDown) set("onKeyDown", pressOnEnter);
  }

  return next;
}
