import { stress } from "@priemskiyyy/dial/testing";
import { prints } from "./prints";

// Code that ends the process by itself, and says that all is well.
export default stress(prints, {
  answers: () => ({}),
  act: () => process.exit(0),
});
