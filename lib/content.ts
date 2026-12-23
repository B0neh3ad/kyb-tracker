import { sql } from "drizzle-orm";
import { z } from "zod";
import { Context, one, rows, check, audit } from "./db";
import { latest } from "./location";
import { alias } from "./auth";
const readable = sql`not e.hidden and e.published and not exists(select from kyb.entries p left join kyb.entries g on g.id=p.parent where p.id=e.parent and (p.hidden or not p.published or g.hidden or not g.published))`;
export async function interactionPoints({ tx }: Context) {
  const points = await rows(
    tx,
    sql`select distinct e.point
      from kyb.entries e join kyb.points l on l.id=e.point
      where ${readable} and not l.hidden and l.visible<=now()
      order by e.point`,
  );
  return points.map(({ point }) => point as string);
}
export async function content(c: Context, a: string, b: any) {
  const { tx, actor, me, admin } = c;
  const id = b.id ? z.uuid().parse(b.id) : null;
  if (a === "feed" || a === "entry") {
    let filter = sql`true`;
    if (a === "entry") {
      check(id);
      filter = sql`e.id=${id}`;
    } else if (id) filter = sql`e.parent=${id}`;
    else {
      if (b.mine) check(me);
      const kinds = z
        .enum(["all", "cheer", "comment", "thanks", "post"])
        .parse(b.kind);
      filter = sql`${kinds === "all" ? sql`e.kind in ('cheer','comment')` : sql`e.kind=${kinds}`} ${b.mine ? sql`and e.uid=${me!.id}` : sql``}`;
    }
    const cursor = b.cursor ? z.uuid().parse(b.cursor) : null;
    const popular = b.popular === true;
    const order = popular
      ? sql`(select count(*) from kyb.likes where entry=e.id)`
      : sql`0::bigint`;
    return {
      items: await rows(
        tx,
        sql`with feed as (
 select e.id,e.at,e.body,e.photos,e.kind,e.parent,e.reply,coalesce(u.nickname,e.name) nickname,u.avatar,u.color,u.role='owner' verified,
 coalesce(e.uid::text,e.guest)=${actor} mine,l.id point,l.lat,l.lng,l.at reported,
 (select count(*)::int from kyb.likes where entry=e.id) likes,exists(select from kyb.likes where entry=e.id and actor=${actor}) liked,
 (select count(*)::int from kyb.entries where parent=e.id and not hidden and published) replies,
 left(p.body,42) excerpt,p.photos[1] thumb,coalesce(rn.nickname,r.name) recipient,${order} score
 from kyb.entries e left join kyb.users u on u.id=e.uid
 left join kyb.points l on l.id=e.point and not l.hidden and l.visible<=now()
 left join kyb.entries p on p.id=e.parent left join kyb.entries r on r.id=e.reply and not r.hidden left join kyb.users rn on rn.id=r.uid
 where ${readable} and ${filter})
 select * from feed where ${cursor}::uuid is null or (score,at,id) ${id && a === "feed" ? sql`>` : sql`<`} (select score,at,id from feed where id=${cursor})
 order by ${id && a === "feed" ? sql`at,id` : sql`score desc,at desc,id desc`} limit 20`,
      ),
    };
  }
  if (a === "remove") {
    check(
      id &&
        (await one(
          tx,
          sql`update kyb.entries set hidden=true where id=${id} and (${admin} or coalesce(uid::text,guest)=${actor}) returning id`,
        )),
    );
    return audit(c, a, id);
  }
  if (a === "like") {
    check(
      id &&
        (await one(
          tx,
          sql`select e.id from kyb.entries e where e.id=${id} and ${readable}`,
        )),
    );
    await tx.execute(
      b.on === true
        ? sql`insert into kyb.likes values(${id},${actor}) on conflict do nothing`
        : sql`delete from kyb.likes where entry=${id} and actor=${actor}`,
    );
    return;
  }
  // Serialize pin selection with owner deletion to avoid dangling references.
  await tx.execute(sql`select id from kyb.sharing for share`);
  const kind = z
    .enum(["cheer", "post", "comment", "thanks", "reply"])
    .parse(b.kind);
  const post = kind === "post",
    thanks = kind === "thanks";
  if (post) check(admin);
  const body = z
    .string()
    .trim()
    .min(1)
    .max(post ? 3000 : 140)
    .parse(b.body);
  const photos = post ? z.array(z.uuid()).max(6).parse(b.photos) : [];
  for (const file of photos)
    check(
      await one(
        tx,
        sql`select id from kyb.media where id=${file} and uid=${me!.id} and not avatar`,
      ),
    );
  if (thanks) {
    check(
      me &&
        process.env.DONATIONS === "1" &&
        (await one(
          tx,
          sql`select id from kyb.deposits where uid=${me.id} and id=${id} and cancelled is null for update`,
        )),
    );
    const old = await one(
      tx,
      sql`update kyb.entries set body=${body},published=${b.published === true} where deposit=${id} and uid=${me.id} and not hidden returning id`,
    );
    if (old) return old;
  } else if (id) {
    const p = await one(
      tx,
      sql`select kind from kyb.entries e where e.id=${id} and ${readable} for update`,
    );
    check(
      p &&
        ((kind === "reply" &&
          ["comment", "cheer", "thanks"].includes(p.kind)) ||
          (kind === "comment" && p.kind === "post")),
    );
  } else check(post || kind === "cheer");
  const reply = b.reply ? z.uuid().parse(b.reply) : null;
  if (reply)
    check(
      kind === "reply" &&
        (await one(
          tx,
          sql`select id from kyb.entries where parent=${id} and id=${reply} and not hidden`,
        )),
    );
  const postId =
    post && b.postId !== undefined ? z.uuid().parse(b.postId) : null;
  const photoIds = sql`array(select jsonb_array_elements_text(${JSON.stringify(photos)}::jsonb)::uuid)`;
  const inserted = await one(
    tx,
    sql`insert into kyb.entries(id,kind,uid,guest,name,body,photos,parent,reply,deposit,point,published)
 values(${postId ?? sql`default`},${kind},${me?.id || null},${me ? null : actor},${me ? null : alias(b.name)},${body},${photoIds},${thanks ? null : id},${reply},${thanks ? id : null},${post && b.noPin ? sql`null` : latest},${!thanks || b.published === true}) on conflict(id) do nothing returning id`,
  );
  if (inserted) return inserted;
  // Only acknowledge a retry by the original author with the same content.
  // Never overwrite an existing entry or move its location on a retry.
  const prior =
    postId &&
    (await one(
      tx,
      sql`select id from kyb.entries where id=${postId} and kind='post' and uid=${me!.id} and body=${body} and photos=${photoIds} and not hidden`,
    ));
  check(prior, "이미 등록된 내역입니다", 409);
  return prior;
}
