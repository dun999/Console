import postgres from "postgres";
import { readFile, readdir } from "node:fs/promises";
if (!process.env.DATABASE_URL)
  throw new Error("Set DATABASE_URL in apps/web/.env.local");
const db = postgres(process.env.DATABASE_URL, { max: 1 });
try {
  const folder = new URL("../migrations/", import.meta.url);
  const scripts = (await readdir(folder))
    .filter((name) => /^\d+\.sql$/.test(name))
    .sort();
  // The schema scripts are idempotent, including on existing installations.
  for (const script of scripts) {
    await db.unsafe(await readFile(new URL(script, folder), "utf8"));
  }
} finally {
  await db.end();
}
