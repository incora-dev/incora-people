// Lets node tests import .tsx components: `node --import ./tests/support/tsx-loader.mjs`.
import { register } from "node:module";

register("./tsx-hooks.mjs", import.meta.url);
