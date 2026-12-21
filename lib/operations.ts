import { sql } from "drizzle-orm";
import { z } from "zod";
import { one, rows, check, digest, Context } from "./db";
import { tabs } from "./trip";
export async function operations(
  { tx, me, admin }: Context,
  a: string,
  b: any,
  visitor: string,
) {
  if (a === "view") {
    await tx.execute(
      sql`insert into kyb.views(visitor,tab,device) values(${digest(visitor)},${z.enum(tabs).parse(b.tab)},${b.mobile ? "모바일" : "데스크톱"})`,
    );
    return;
  }
  if (a === "suggest") {
    await tx.execute(
      sql`insert into kyb.suggestions(category,body) values(${z.enum(["오류 신고", "기능 제안", "기타"]).parse(b.category)},${z.string().trim().min(1).max(2000).parse(b.body)})`,
    );
    return;
  }
  check(admin);
  if (a === "inbox")
    return {
      items: await rows(
        tx,
        sql`select id,category,left(body,60) body,at,checked from kyb.suggestions order by at desc`,
      ),
    };
  if (a === "read")
    return one(
      tx,
      sql`select * from kyb.suggestions where id=${z.uuid().parse(b.id)}`,
    );
  if (a === "resolve") {
    await tx.execute(
      sql`update kyb.suggestions set checked=now(),reviewer=${me!.id} where id=${z.uuid().parse(b.id)} and checked is null`,
    );
    return;
  }
  const days = z.literal([1, 7, 0]).parse(b.days);
  const since = days
    ? sql`date_trunc('day',now(),'Asia/Seoul')-${days - 1}*interval '1 day'`
    : sql`'2026-12-21 00:00:00+09'::timestamptz`;
  const filter = b.tab ? sql`and tab=${z.enum(tabs).parse(b.tab)}` : sql``;
  return {
    summary: await one(
      tx,
      sql`select count(distinct visitor) visitors,count(*) hits,(select count(*) from kyb.entries where kind='cheer' and at>=${since}) cheers,(select count(*) from kyb.entries where kind='comment' and at>=${since}) comments from kyb.views where at>=${since}`,
    ),
    hours: await rows(
      tx,
      sql`select extract(hour from at at time zone 'Asia/Seoul')::int as hour,count(*) n from kyb.views where at>=${since} group by 1`,
    ),
    tabs: await rows(
      tx,
      sql`select tab,count(*) n from kyb.views where at>=${since} group by 1`,
    ),
    items: await rows(
      tx,
      sql`select tab,device,at from kyb.views where at>=${since} ${filter} order by at desc limit 20 offset ${z
        .int()
        .min(0)
        .parse(b.offset || 0)}`,
    ),
  };
}
