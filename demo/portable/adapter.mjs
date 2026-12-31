import leaf from "./leaf.mjs";
import normalize from "./normalize.mjs";
export default (input) => leaf(normalize(input).replace(/\/+$/, ""));
