// Stands in for react/jsx-dev-runtime in src/ (see craco.config.js). This folder is excluded there, so it gets the real one.
import { Fragment, jsxDEV as reactJsxDEV } from "react/jsx-dev-runtime";
import { enhanceProps } from "./enhanceProps";

export { Fragment };
export const jsxDEV = (type, props, ...rest) => reactJsxDEV(type, enhanceProps(type, props), ...rest);
