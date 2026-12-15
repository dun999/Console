import { headers } from "next/headers";
import { localGuest } from "@/lib/server/guest";
import { agentConfigured } from "@/lib/server/chat";
import { Shell } from "@/components/Shell";

export default async function AppPage({
  searchParams,
}: {
  searchParams: Promise<{
    pool?: string | string[];
    entry?: string | string[];
  }>;
}) {
  const { pool, entry } = await searchParams;
  const invite =
    typeof pool === "string" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(pool)
      ? pool
      : undefined;
  return (
    <Shell
      initial={invite ? { page: "patungan", id: invite } : { page: "home" }}
      entryMode={entry === "guest" || entry === "signin" ? entry : undefined}
      guest={localGuest(await headers())}
      askReady={agentConfigured()}
    />
  );
}
