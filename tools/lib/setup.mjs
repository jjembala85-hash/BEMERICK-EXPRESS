// Shared setup for every tool in tools/.
// - Uses the app's installed packages (run `npm install` in app/ once).
// - Reads R2 photo-storage keys from app/.env.local.
// - Talks to the LIVE database (Neon main) by default, read from the secrets
//   folder outside the project. Add --dev to any tool to use the dev database
//   in app/.env.local instead (for trying things out).
// Nothing secret is ever stored in this folder.
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const APP = path.join(ROOT, "app");
export const req = createRequire(path.join(APP, "package.json"));
req("dotenv").config({ path: path.join(APP, ".env.local"), quiet: true });

/** Secrets live outside the project: C:\Users\<you>\.bx-secrets (or BX_SECRETS). */
export const SECRETS = process.env.BX_SECRETS ?? path.join(os.homedir(), ".bx-secrets");
export const useDev = process.argv.includes("--dev");
export const DB_LABEL = useDev ? "DEV database" : "LIVE database (Neon main)";

function liveUrl() {
  const file = path.join(SECRETS, "neon-main-url.txt");
  if (!fs.existsSync(file)) {
    console.error(`Missing ${file}: the live database address is needed (or add --dev).`);
    process.exit(2);
  }
  return fs.readFileSync(file, "utf8").trim();
}

export const DATABASE_URL = useDev ? process.env.DATABASE_URL : liveUrl();
export const { neon } = req("@neondatabase/serverless");
export const sql = neon(DATABASE_URL);

/** The "BX Admin" account, author of stories added by these tools. */
export const ADMIN_ID = "4IFlh9zFWSvxQ4Uy3X8DJhqQ4IBPprqE";

/** Records (CSV) kept in tools/records/. */
export const RECORDS = path.join(ROOT, "tools", "records");
