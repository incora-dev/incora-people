// Node module hooks: compile .ts and .tsx with the project's TypeScript and resolve
// the "@/" alias and extensionless paths the way the bundler does.
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = new URL("../../", import.meta.url);
const EXTENSIONS = ["", ".tsx", ".ts", ".js", "/index.tsx", "/index.ts"];

// Only these mean "no such file here"; anything else is a real error.
const NOT_FOUND = new Set([
  "ERR_MODULE_NOT_FOUND",
  "ERR_UNSUPPORTED_DIR_IMPORT",
  "ERR_PACKAGE_PATH_NOT_EXPORTED",
]);

async function firstResolvable(base, context, next) {
  for (const extension of EXTENSIONS) {
    try {
      return await next(base + extension, context);
    } catch (error) {
      if (!NOT_FOUND.has(error?.code)) throw error;
    }
  }
  return null;
}

export async function resolve(specifier, context, next) {
  if (specifier === "cloudflare:workers")
    return {
      url: new URL("tests/support/cloudflare-workers.mjs", root).href,
      shortCircuit: true,
    };
  if (specifier.startsWith("@/")) {
    const found = await firstResolvable(
      new URL(specifier.slice(2), root).href,
      context,
      next,
    );
    if (found) return found;
  }
  try {
    return await next(specifier, context);
  } catch (error) {
    if (!NOT_FOUND.has(error?.code)) throw error;
    // Packages such as next/image have no "exports" map; try "next/image.js".
    const found = await firstResolvable(specifier, context, next);
    if (found) return found;
    throw error;
  }
}

export async function load(url, context, next) {
  if (!/\.tsx?$/.test(url)) return next(url, context);
  const source = await readFile(new URL(url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    fileName: fileURLToPath(url),
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
      verbatimModuleSyntax: false,
    },
  });
  return { format: "module", source: outputText, shortCircuit: true };
}
