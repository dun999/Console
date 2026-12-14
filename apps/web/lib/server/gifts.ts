import "server-only";
import { z } from "zod";
import type { Activity } from "@arunika/shared";
import type { Member } from "./auth";
import { one, rows, sql } from "./db";
import { Problem } from "./errors";

type Stored = { from: string; summary: string; note: string | null };
type Row = Omit<Activity, "gift"> & {
  gift: Stored | null;
  opened: string | null;
};

// Until it is revealed, a gift shows only who sent it, not the amount or the note.
function present({ gift, opened, ...row }: Row): Activity {
  if (!gift) return row;
  return {
    ...row,
    description: opened ? row.description : "Gift from @" + gift.from,
    gift: opened
      ? { from: gift.from, opened, summary: gift.summary, note: gift.note }
      : { from: gift.from, opened: null },
  };
}

export async function activity(m: Member) {
  const list = await rows<Row>(
    sql`select signature,kind,description,counterparty,created,gift,opened from activity where owner=${m.id} order by created desc limit 100`,
  );
  return list.map(present);
}

const signature = z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{64,90}$/);

export async function gift(m: Member, id: string) {
  const row = await one<Row>(
    sql`select signature,kind,description,counterparty,created,gift,opened from activity where owner=${m.id} and signature=${signature.parse(id)} and gift is not null`,
  );
  if (!row) throw new Problem("Gift not found.", 404);
  return present(row);
}

export async function reveal(m: Member, id: string) {
  const row = await one<Row>(
    sql`update activity set opened=coalesce(opened,now()) where owner=${m.id} and signature=${signature.parse(id)} and gift is not null returning signature,kind,description,counterparty,created,gift,opened`,
  );
  if (!row) throw new Problem("Gift not found.", 404);
  return present(row);
}
