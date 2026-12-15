// Stands in for react/jsx-runtime in src/ (see craco.config.js). This folder is excluded there, so it gets the real one.
import { Fragment, jsx as reactJsx, jsxs as reactJsxs } from "react/jsx-runtime";
import { enhanceProps } from "./enhanceProps";

export { Fragment };
export const jsx = (type, props, key) => reactJsx(type, enhanceProps(type, props), key);
export const jsxs = (type, props, key) => reactJsxs(type, enhanceProps(type, props), key);
