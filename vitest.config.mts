import path from "node:path";
import { fileURLToPath } from "node:url";
import { configDefaults, defineConfig } from "vitest/config";

const root = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@": root,
      // The real package throws outside a React Server environment.
      "server-only": path.join(root, "test/server-only-stub.ts"),
    },
  },
  // scripts/ holds on-demand network scripts (npm run benchmark:mapping), never run by npm test.
  test: { exclude: [...configDefaults.exclude, "scripts/**"] },
});
