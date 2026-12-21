import { sql } from "drizzle-orm";
import { z } from "zod";
import { Context, one, rows, check, audit } from "./db";
import { pathFrom, linkMeters, maxGap, type Sample } from "./path";
import { snap, distance, trip } from "./trip";
export const visible = sql`not hidden and visible<=now()`;
export const latest = sql`(select id from kyb.points where ${visible} order by at desc limit 1)`;
export async function location(c: Context, a: string, b: any) {
  const { tx, owner } = c;
  if (a === "track") {
    const target = b.pin ? z.uuid().parse(b.pin) : null;
    // A removal can change a path even when the last point is unchanged.
    const p = await one(
      tx,
      sql`select t.id,t.at,
      (select count(*) from kyb.points where ${visible} and at<=t.at) as n
      from kyb.points t where ${visible} and (${target}::uuid is null or t.id=${target}) order by at desc limit 1`,
    );
    if (!p) return { points: [], version: "" };
    const version = p.id + ":" + p.n;
    if (version === b.version) return { unchanged: true };
    const samples = (await rows(
      tx,
      sql`select id,lat,lng,segment,at from kyb.points where ${visible} and at<=${p.at} order by at`,
    )) as Sample[];
    if (samples.at(-1)?.id !== p.id || samples.length !== Number(p.n))
      return { points: [], version: "" };
    return { version, points: pathFrom(samples) };
  }
  check(owner);
  if (a === "locationHistory") {
    const before = b.before ? z.uuid().parse(b.before) : null;
    const items = await rows(
      tx,
      sql`select id,at,lat,lng,visible,hidden from kyb.points
      where uid=${c.me!.id} and (${before}::uuid is null or at<(select at from kyb.points where id=${before} and uid=${c.me!.id}))
      order by at desc limit 51`,
    );
    return { items: items.slice(0, 50), more: items.length > 50 };
  }
  const state = await one(tx, sql`select * from kyb.sharing for update`);
  if (a === "sharing") return state;
  if (a === "deletePoint") {
    const id = z.uuid().parse(b.id);
    const point = await one(
      tx,
      sql`select id from kyb.points where id=${id} and uid=${c.me!.id} for update`,
    );
    check(point, "이미 삭제했거나 찾을 수 없는 기록입니다", 404);
    await tx.execute(sql`update kyb.entries set point=null where point=${id}`);
    await tx.execute(sql`delete from kyb.points where id=${id}`);
    const retained = await rows(
      tx,
      sql`select id,at,lat,lng,segment,meters from kyb.points where not hidden order by at`,
    );
    const changes = pathFrom(retained as Sample[]).flatMap((p, i) =>
      p.meters === retained[i].meters ? [] : [{ id: p.id, meters: p.meters }],
    );
    if (changes.length)
      await tx.execute(sql`update kyb.points p set meters=f.meters
      from jsonb_to_recordset(${JSON.stringify(changes)}::jsonb) as f(id uuid,meters int) where p.id=f.id`);
    await audit(c, a, id);
    return;
  }
  if (a === "stop" || a === "hide" || a === "resume") {
    if (a !== "resume")
      await tx.execute(
        sql`update kyb.points set hidden=true where ${a === "hide"} or visible>now()`,
      );
    await tx.execute(
      sql`update kyb.sharing set active=${a === "resume"},version=version+1`,
    );
    return audit(c, a);
  }
  check(
    a === "report" &&
      state.active &&
      state.version === b.version &&
      b.consent === true &&
      process.env.STOP_REPORTS !== "1",
    "공유 상태와 동의를 확인하세요",
  );
  const { id, lat, lng, observed } = z
    .object({
      id: z.uuid(),
      lat: z.number().min(33).max(39),
      lng: z.number().min(124).max(132),
      accuracy: z.number().positive().max(100),
      observed: z.int(),
    })
    .parse(b);
  const now = +new Date(
    (
      await one(
        tx,
        sql`select date_trunc('milliseconds',clock_timestamp()) as t`,
      )
    ).t,
  );
  check(trip(now).open, "위치 보고 기간이 아닙니다");
  if (await one(tx, sql`select id from kyb.points where id=${id}`)) return;
  check(
    !(await one(
      tx,
      sql`select 1 from kyb.audit where action='deletePoint' and target=${id}`,
    )),
    "삭제한 기록입니다. 위치를 다시 확인해 주세요.",
    409,
  );
  check(
    observed >= now - 120000 && observed <= now + 10000,
    "위치를 다시 확인하세요",
    400,
  );
  const g = snap({ lat, lng }),
    last = await one(
      tx,
      sql`select * from kyb.points where not hidden order by at desc limit 1`,
    );
  const gap = last ? now - +new Date(last.at) : Infinity,
    d = last ? distance(g, { lat: last.lat, lng: last.lng }) : 0;
  if (last)
    check(
      observed > +new Date(last.observed) &&
        gap >= 60000 &&
        d < gap * 0.01 + 200 &&
        (d > 0 || gap > maxGap || state.version !== last.segment),
      "최근 보고와 중복되거나 이동 범위를 벗어났습니다",
      400,
    );

  if (last && gap > maxGap && last.segment === state.version) {
    state.version++;
    await tx.execute(sql`update kyb.sharing set version=version+1`);
  }
  const at = new Date(now).toISOString();
  const step = last
    ? linkMeters(last as Sample, { id, ...g, at, segment: state.version })
    : null;
  await tx.execute(
    sql`insert into kyb.points(id,uid,consent,segment,observed,at,visible,lat,lng,meters) values(${id},${c.me!.id},1,${state.version},${new Date(observed).toISOString()},${at},${at}::timestamptz+interval '10 minutes',${g.lat},${g.lng},${(last?.meters || 0) + (step ?? 0)})`,
  );
  await audit(c, a, id);
  return { at };
}
