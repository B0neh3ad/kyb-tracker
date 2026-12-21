import { z } from "zod";
import { sql } from "drizzle-orm";
import { db, one } from "../../../lib/db";
import { load } from "../../../lib/media";
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const id = z.uuid().parse((await params).id);
    if (
      await one(
        db(),
        sql`select 1 where exists(select from kyb.users where avatar=${id}) or exists(select from kyb.entries where not hidden and published and ${id}=any(photos))`,
      )
    ) {
      const bytes = await load(
        id +
          (new URL(req.url).searchParams.has("thumb") ? "-thumb" : "") +
          ".webp",
      );
      return new Response(new Uint8Array(bytes), {
        headers: {
          "Content-Type": "image/webp",
          "Cache-Control": "private,max-age=300",
        },
      });
    }
  } catch {}
  return new Response(null, { status: 404 });
}
