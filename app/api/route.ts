import { after, NextRequest, NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import {
  db,
  one,
  random,
  open,
  digest,
  check,
  Problem,
  Context,
  local,
} from "../../lib/db";
import {
  session,
  authenticate,
  passkey,
  profile,
  address,
  loginKey,
  sessionSeconds,
} from "../../lib/auth";
import { requestLink, resetPassword, updateEmail } from "../../lib/reset";
import { requireSender } from "../../lib/mail";
import { latest, location, pointNotes } from "../../lib/location";
import { weatherAt } from "../../lib/weather";
import { snowDepth } from "../../lib/snow";
import { content, interactionPoints } from "../../lib/content";
import { donation, donationIntakeOpen, mapDonations } from "../../lib/donation";
import { operations } from "../../lib/operations";
import { upload } from "../../lib/media";
const secure =
  process.env.VERCEL === "1" ||
  (process.env.NODE_ENV === "production" && process.env.LOCAL_TEST !== "1");
const key = (s: string) => (secure ? "__Host-" : "") + s;
const options = { secure, httpOnly: true, path: "/", sameSite: "lax" as const };
function reply(data: any) {
  return NextResponse.json(data ?? {}, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
function identity(req: NextRequest) {
  const cookie = req.cookies.get(key("visitor"))?.value || "";
  const [id, sig] = cookie.split(".");
  const sessionCookie = req.cookies.get(key("session"))?.value;
  const visitor = id && digest("visitor" + id) === sig ? id : random();
  return {
    visitor,
    token: digest(sessionCookie || ""),
    hasSession: !!sessionCookie,
    csrf: digest("csrf" + visitor),
  };
}
export async function GET(req: NextRequest) {
  try {
    const { visitor, token, csrf, hasSession } = identity(req);
    const u = hasSession ? await session(db(), token) : undefined;
    const me = u?.verified
      ? {
          id: u.id,
          email: open(u.email_ciphertext),
          role: u.role,
          nickname: u.nickname,
          bio: u.bio,
          avatar: u.avatar,
          color: u.color,
          named: u.named,
        }
      : null;
    const r = reply({
      me,
      challenge: !!u && !me,
      csrf,
      now: Date.now(),
      donations: process.env.DONATIONS === "1",
      donationIntake: donationIntakeOpen(),
    });
    r.cookies.set(key("visitor"), visitor + "." + digest("visitor" + visitor), {
      ...options,
      maxAge: 86400 * 14,
    });
    return r;
  } catch {
    return NextResponse.json(
      { error: "데이터베이스 연결을 확인해 주세요" },
      { status: 503 },
    );
  }
}
async function limit(k: string, n: number, seconds: number) {
  const r = await one(
    db(),
    sql`insert into kyb.limits values(${digest(k)},1,now()+${seconds}*interval '1 second') on conflict(k) do update set n=case when limits.expires<=now() then 1 else limits.n+1 end, expires=case when limits.expires<=now() then excluded.expires else limits.expires end returning n`,
  );
  check(r.n <= n, "잠시 후 다시 시도해 주세요", 429);
}
export async function POST(req: NextRequest) {
  try {
    const origin = req.headers.get("origin") || "";
    check(
      origin ===
        (process.env.APP_ORIGIN ||
          (process.env.VERCEL
            ? "https://" + req.headers.get("host")
            : req.nextUrl.origin)),
    );
    const { token, visitor, csrf, hasSession } = identity(req);
    check(csrf === req.headers.get("x-csrf"));
    const photo = req.headers.get("content-type") === "image/jpeg";
    const raw = await req.arrayBuffer();
    check(
      raw.byteLength <= (photo ? 3500000 : 2000000),
      "입력 용량을 줄여 주세요",
      413,
    );
    const b = photo
      ? { a: "upload", avatar: req.nextUrl.searchParams.has("avatar"), raw }
      : JSON.parse(Buffer.from(raw).toString());
    const a = z.string().parse(b.a);
    check(
      photo || a === "importWalk" || raw.byteLength <= 24000,
      "입력 용량을 줄여 주세요",
      413,
    );
    const auth = ["login", "signup", "legacy"].includes(a);
    const group =
      a === "forgot"
        ? "mail"
        : auth || a === "email" || a === "reset"
          ? "auth"
          : a === "suggest"
            ? "suggest"
            : a === "like"
              ? "like"
              : ["write", "upload", "request", "view", "pointNote"].includes(a)
                ? a
                : "";
    if (group) {
      const ip =
        req.headers.get("x-vercel-forwarded-for") ||
        req.headers.get("x-real-ip") ||
        "local";
      const n =
        group === "mail"
          ? 5
          : group === "suggest"
            ? 3
            : ["write", "request", "pointNote"].includes(group)
              ? 5
              : group === "auth"
                ? 12
                : 30;
      const ttl = group === "suggest" ? 3600 : 60;
      if (auth) await limit("login:" + loginKey(a, b), 8, 60);
      await limit(group + ":visitor:" + visitor, n, ttl);
      await limit(group + ":ip:" + ip, local() ? 1000 : n * 4, ttl);
    }
    if (a === "weather") {
      // Never accept coordinates or look up an archived or hidden report.
      const p = await one(
        db(),
        sql`select id,lat,lng from kyb.points where id=${latest}`,
      );
      if (!p || p.id !== b.point) return reply({ weather: null });
      return reply({ weather: await weatherAt({ lat: p.lat, lng: p.lng }) });
    }
    if (a === "snow") return reply({ snow: await snowDepth() });
    if (a === "forgot") {
      requireSender();
      const email = address.parse(b.email);
      await limit("reset:" + email, 3, 900);
      await limit("reset-target:" + email, 6, 3600);
      after(async () => {
        try {
          await requestLink(email);
        } catch {
          console.error("Password reset email delivery failed");
        }
      });
      return reply({});
    }
    let cookie: string | undefined;
    const result = await db().transaction(async (tx) => {
      if (auth) {
        cookie = await authenticate(tx, a, b, token);
        return;
      }
      if (a === "reset") return resetPassword(tx, b);
      if (a === "logout") {
        cookie = "";
        await tx.execute(sql`delete from kyb.sessions where token=${token}`);
        return;
      }
      const u = hasSession ? await session(tx, token) : undefined;
      const me = u?.verified ? u : undefined,
        owner = me?.role === "owner",
        admin = owner || me?.role === "admin";
      const c: Context = {
        tx,
        me,
        owner,
        admin,
        token,
        origin,
        actor: me?.id || digest(visitor),
      };
      if (a === "passkey") return passkey({ ...c, me: u }, b);
      if (a === "email") {
        check(me);
        return updateEmail(tx, me.id, b);
      }
      if (a === "profile") return profile(c, b);
      if (
        [
          "track",
          "sharing",
          "locationHistory",
          "importWalk",
          "deleteWalk",
          "deletePoint",
          "pointNote",
          "deleteNote",
          "stop",
          "resume",
          "hide",
          "report",
        ].includes(a)
      ) {
        const result = await location(c, a, b);
        if (a === "track" && !b.pin) {
          const extra: {
            notes?: unknown;
            waypoints?: string[];
            bubbles?: unknown;
          } = {};
          if (b.notes === true) {
            const notes = await pointNotes(c);
            extra.notes = notes;
            extra.waypoints = Array.from(
              new Set([
                ...(await interactionPoints(c)),
                ...notes.map(({ point }) => point as string),
              ]),
            ).sort();
          }
          if (b.bubbles === true && donationIntakeOpen())
            extra.bubbles = await mapDonations(c);
          return { ...result, ...extra };
        }
        return result;
      }
      if (a === "upload") return upload(c, b);
      if (["feed", "entry", "write", "like", "remove"].includes(a))
        return content(c, a, b);
      if (["view", "stats", "suggest", "inbox", "read", "resolve"].includes(a))
        return operations(c, a, b, visitor);
      check(process.env.DONATIONS === "1");
      return donation(c, a, b);
    });
    const r = reply(result);
    if (cookie !== undefined)
      r.cookies.set(key("session"), cookie, {
        ...options,
        maxAge: cookie ? sessionSeconds : 0,
      });
    return r;
  } catch (e: any) {
    if (local() && !(e instanceof Problem))
      console.error(e.cause?.code || e.name, e.cause?.position || "");
    const err =
      e instanceof Problem
        ? e
        : e.cause?.code === "23505"
          ? new Problem("이미 등록된 내역입니다", 409)
          : new Problem("입력값이나 처리 상태를 확인하세요", 400);
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
}
