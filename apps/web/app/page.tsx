import { Markets } from "@/components/Markets";
import { publicPrices } from "@/lib/server/price";
export const dynamic = "force-dynamic";
export default async function Page() {
  const initial = await publicPrices().catch(() => []);
  return <Markets initial={initial} />;
}
