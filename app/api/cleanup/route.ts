import { sql } from "drizzle-orm";
import { db } from "../../../lib/db";
export async function GET(req: Request) {
  const key = process.env.CRON_SECRET;
  if (!key || req.headers.get("authorization") !== "Bearer " + key)
    return new Response(null, { status: 403 });
  await db().transaction(async (tx) => {
    await tx.execute(
      sql`update kyb.users set reset_digest=null,reset_expires=null where reset_expires<=now()`,
    );
    await tx.execute(sql`delete from kyb.sessions where expires<now()`);
    await tx.execute(sql`delete from kyb.limits where expires<now()`);
    await tx.execute(
      sql`delete from kyb.views where at<now()-interval '14 days'`,
    );
    await tx.execute(
      sql`delete from kyb.suggestions where checked<now()-interval '30 days'`,
    );
    await tx.execute(
      sql`update kyb.requests set sender=null where status in ('cancelled','approved') and updated<now()-interval '30 days' and sender is not null`,
    );
    await tx.execute(
      sql`update kyb.deposits set sender=null where at<now()-interval '30 days' and sender is not null`,
    );
  });
  return Response.json({ ok: true });
}
