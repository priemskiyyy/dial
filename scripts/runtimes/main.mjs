import process from "node:process";
import { keepPromises } from "./promises.mjs";

const [, , places] = process.argv;

console.log(`${await keepPromises(JSON.parse(places))} promises`);
