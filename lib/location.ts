import { sql } from "drizzle-orm";
import { z } from "zod";
import { Context, one, rows, check, audit } from "./db";
import { snap, distance, trip } from "./trip";
export const visible = sql`not hidden and visible<=now()`;
export const latest = sql`(select id from kyb.points where ${visible} order by at desc limit 1)`;
export async function location(c: Context, a: string, b: any) {
  const { tx, owner } = c;
  if (a === "track") {
    const target = b.pin ? z.uuid().parse(b.pin) : null;
    const p = await one(
      tx,
      sql`select id,at from kyb.points where ${visible} and (${target}::uuid is null or id=${target}) order by at desc limit 1`,
    );
    if (!p) return { points: [] };
    if (p.id === b.version) return { unchanged: true };
    return {
      points: await rows(
        tx,
        sql`select id,lat,lng,segment,meters,at from kyb.points where ${visible} and at<=${p.at} order by at`,
      ),
    };
  }
  check(owner);
  const state = await one(tx, sql`select * from kyb.sharing for update`);
  if (a === "sharing") return state;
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
        (d > 0 || gap > 900000 || state.version !== last.segment),
      "최근 보고와 중복되거나 이동 범위를 벗어났습니다",
      400,
    );
  const split = gap > 900000 || state.version !== last.segment;
  if (last && gap > 900000 && last.segment === state.version) {
    state.version++;
    await tx.execute(sql`update kyb.sharing set version=version+1`);
  }
  const at = new Date(now).toISOString();
  await tx.execute(
    sql`insert into kyb.points(id,uid,consent,segment,observed,at,visible,lat,lng,meters) values(${id},${c.me!.id},1,${state.version},${new Date(observed).toISOString()},${at},${at}::timestamptz+interval '10 minutes',${g.lat},${g.lng},${(last?.meters || 0) + (split ? 0 : d)})`,
  );
  await audit(c, a, id);
  return { at };
}
