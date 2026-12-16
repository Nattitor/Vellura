// Compile the real server modules for Node's runner without changing production imports.
// All requests in these tests are mocked; no credentials or live providers are used.
import ts from "typescript";
import { readFile } from "node:fs/promises";
import { dirname, resolve, extname } from "node:path";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url));
const dataURL = (code) => `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`;
export async function importTypeScript(relative, overrides = {}) {
  const cache = new Map();
  async function compile(file) {
    if (cache.has(file)) return cache.get(file);
    const pending = (async () => {
      let code = ts.transpileModule(await readFile(file, "utf8"), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
      for (const match of [...code.matchAll(/\b(?:from\s+|import\s*)["']([^"']+)["']/g)]) {
        const specifier = match[1];
        const mapped = overrides[specifier];
        const url = mapped !== undefined ? dataURL(mapped) : specifier.startsWith(".") || specifier.startsWith("@/")
          ? await compile(resolve(specifier.startsWith("@/") ? root : dirname(file), (specifier.startsWith("@/") ? specifier.slice(2) : specifier) + (extname(specifier) ? "" : ".ts")))
          : import.meta.resolve(specifier);
        code = code.replaceAll(match[0], match[0].replace(specifier, url));
      }
      return dataURL(code);
    })();
    cache.set(file, pending);
    return pending;
  }
  return import(await compile(resolve(root, relative)));
}
