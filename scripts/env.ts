// free signals: https://194-242-56-10.sslip.io/m/gh
import { readFileSync } from "node:fs";

// The scripts read the same server environment as the app (.env.local: SEC_USER_AGENT, model keys).
// (@next/env skips .env.local when NODE_ENV is "test", as it is under vitest.)
try {
  for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, "$2");
  }
} catch {
  // no .env.local: the environment must already hold the values
}
