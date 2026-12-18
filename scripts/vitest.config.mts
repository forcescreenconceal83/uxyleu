import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// On-demand scripts (network, sometimes model calls): npm run benchmark:mapping, npm run fixture:xbrl.
export default defineConfig({
  resolve: { alias: { "@": root, "server-only": path.join(root, "test/server-only-stub.ts") } },
  test: { root, include: ["scripts/**/*.script.ts"], testTimeout: 3_600_000, hookTimeout: 3_600_000 },
});
