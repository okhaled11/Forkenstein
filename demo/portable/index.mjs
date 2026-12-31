import normalize from "./normalize.mjs";
export default (input) => normalize(input).split("/").at(-1);
