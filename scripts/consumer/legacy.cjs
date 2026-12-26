// As most packages that are older than modules: one file asks for the next.
const { name } = require("./legacy-part.cjs");

exports.name = name;
