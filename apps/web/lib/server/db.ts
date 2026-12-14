import "server-only";
import { drizzle } from "drizzle-orm/postgres-js";
import { sql, type SQL } from "drizzle-orm";
import postgres from "postgres";
import { Problem, requireEnv } from "./errors";
export { sql };
function connect() {
  return drizzle(
    postgres(requireEnv("DATABASE_URL"), {
      max: 4,
      prepare: false,
      idle_timeout: 20,
    }),
  );
}
let connection: ReturnType<typeof connect> | undefined;
export function db() {
  return (connection ??= connect());
}
export async function rows<T extends Record<string, unknown>>(query: SQL) {
  return Array.from(await db().execute<T>(query));
}
export async function one<T extends Record<string, unknown>>(query: SQL) {
  return (await rows<T>(query))[0] as T | undefined;
}
export async function limit(owner: string, kind: string, max: number) {
  const bucket = Math.floor(Date.now() / 60000);
  const counted =
    await one(sql`insert into limits values(${owner},${kind},${bucket},1)
 on conflict(owner,kind,bucket) do update set count=limits.count+1 where limits.count<${max} returning count`);
  if (!counted)
    throw new Problem("Too many requests. Try again in a minute.", 429);
}
