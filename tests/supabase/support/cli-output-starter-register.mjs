import { lstatSync, realpathSync } from "node:fs";
import { registerHooks } from "node:module";
import { dirname, extname, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const SUPPORT_ROOT = dirname(fileURLToPath(import.meta.url));
const FIXTURE_ROOT = resolve(SUPPORT_ROOT, "../../fixtures");
const ALLOWED_ROOTS = [SUPPORT_ROOT, FIXTURE_ROOT];

function isWithinRoot(path, root) {
  return path === root || path.startsWith(`${root}${sep}`);
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (!specifier.startsWith(".") || extname(specifier) !== "") {
      return nextResolve(specifier, context);
    }

    try {
      if (context.parentURL === undefined || !context.parentURL.startsWith("file:")) {
        throw new Error("starter-import-blocked");
      }

      const parentPath = fileURLToPath(context.parentURL);
      const candidatePath = resolve(dirname(parentPath), `${specifier}.ts`);
      if (!ALLOWED_ROOTS.some((root) => isWithinRoot(candidatePath, root))) {
        throw new Error("starter-import-blocked");
      }

      const metadata = lstatSync(candidatePath);
      const actualPath = realpathSync(candidatePath);
      if (
        !metadata.isFile() ||
        metadata.isSymbolicLink() ||
        actualPath !== candidatePath
      ) {
        throw new Error("starter-import-blocked");
      }

      return nextResolve(pathToFileURL(candidatePath).href, context);
    } catch {
      throw new Error("starter-import-blocked");
    }
  },
});
