import { readLink } from "./inbox.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { request } from "@playwright/test";
import postgres from "postgres";
import { trip, start, end, snap, distance } from "../lib/trip";
process.loadEnvFile(".local/env");
const baseURL = "http://localhost:3000";
const url = process.env.POSTGRES_URL!;
assert.equal(new URL(url).hostname, "127.0.0.1");
assert.equal(new URL(url).port, "55438");
const sql = postgres(url);
const uuid = () => crypto.randomUUID();
test("KST and grid", () => {
  assert.equal(trip(start - 1).open, false);
  assert.equal(trip(start).label, "DAY 1");
  assert.equal(trip(start + 86400000).label, "DAY 2");
  assert.equal(trip(end - 1).open, true);
  assert.deepEqual(trip(end), { open: false, ended: true, label: "DAY 10" });
  const a = { lat: 37.51234, lng: 127.55555 };
  assert(distance(a, snap(a)) <= 72);
  assert.deepEqual(snap(snap(a)), snap(a));
});
async function client() {
  const ctx = await request.newContext({ baseURL });
  const state = async () => (await ctx.get("/api")).json();
  const { csrf } = await state();
  assert(csrf);
  const send = async (a: string, data: any = {}, status = 200) => {
    const r = await ctx.post("/api", {
      headers: { origin: baseURL, "x-csrf": csrf },
      data: { a, ...data },
    });
    const res = await r.json();
    assert.equal(r.status(), status, a + " " + (res.error || ""));
    return res;
  };
  assert.equal((await ctx.post("/api", { data: { a: "hide" } })).status(), 403);
  return { send, state, ctx };
}
test("auth, privacy, timeline, discussion, ledger", async (t) => {
  t.after(() => sql.end());
  for (const role of ["anon", "authenticated"]) {
    const [permissions] =
      await sql`select has_schema_privilege(${role},'kyb','usage') access, has_table_privilege(${role},'kyb.users','select') readable`;
    assert(!permissions.access && !permissions.readable);
  }
  const guest = await client(),
    member = await client(),
    owner = await client(),
    admin = await client();
  const pw = "1";
  async function signup(c: typeof member, role: string) {
    const name = uuid().slice(0, 18),
      body = {
        nickname: role === "member" ? "김용범" : name,
        email: name + "@example.test",
        password: pw,
        confirm: pw,
      };
    const result = await c.send("signup", body);
    assert.deepEqual(result, {});
    const { me } = await c.state();
    assert.equal(me.role, "member");
    assert.equal(me.nickname, body.nickname);
    const session = (await c.ctx.storageState()).cookies.find(
      (i) => i.name === "session",
    )!;
    assert(
      session.httpOnly && session.expires - Date.now() / 1000 > 14 * 86400 - 60,
    );
    const [timing] =
      await sql`select extract(epoch from (expires-now())) ttl from kyb.sessions where uid=${me.id}`;
    assert(+timing.ttl > 14 * 86400 - 60);
    if (role === "member") {
      await c.send(
        "signup",
        { ...body, email: body.email.toUpperCase(), nickname: "누군가" },
        409,
      );
      await c.send("logout");
      await c.send("login", { email: body.email.toUpperCase(), password: pw });
      assert.equal(me.email, body.email);
      const second = await client();
      await second.send("login", { email: body.email, password: pw });
      const address = { email: body.email };
      assert.deepEqual(
        await guest.send("forgot", { email: name + "other@example.test" }),
        {},
      );
      assert.deepEqual(await guest.send("forgot", address), {});
      const first = await readLink(body.email);
      await guest.send("forgot", address);
      const next = await readLink(body.email, first);
      const update = (link: string) => ({
        token: link.split("=")[1],
        password: "가".repeat(160),
        confirm: "가".repeat(160),
      });
      await guest.send("reset", update(first), 400);
      await guest.send("reset", { ...update(next), confirm: "X" }, 400);
      await guest.send("reset", update(next));
      await guest.send("reset", update(next), 400);
      assert.equal((await c.state()).me, null);
      assert.equal((await second.state()).me, null);
      await c.send("login", { email: body.email, password: pw }, 401);
      await c.send("login", {
        email: body.email,
        password: update(next).password,
      });
      const email = "new" + body.email;
      await c.send("email", { email, password: "no" }, 401);
      await c.send("email", { email, password: update(next).password });
      assert.equal((await c.state()).me.email, email);
      await guest.send("forgot", { email });
      const expiring = await readLink(email);
      await sql`update kyb.users set reset_expires=now()-interval '1 second' where id=${me.id}`;
      await guest.send("reset", update(expiring), 400);
      const [record] =
        await sql`select email_ciphertext,reset_digest from kyb.users where id=${me.id}`;
      assert.notEqual(record.email_ciphertext, email);
      assert.notEqual(record.reset_digest, update(expiring).token);
    } else {
      await sql.begin(async (s) => {
        if (role === "owner") {
          await s`delete from kyb.sessions where uid in (select id from kyb.users where role='owner')`;
          await s`update kyb.users set role='member' where role='owner'`;
        }
        await s`delete from kyb.sessions where uid=${me.id}`;
        await s`update kyb.users set role=${role} where id=${me.id}`;
      });
      await c.send("login", { email: body.email, password: pw });
      const [session] =
        await sql`update kyb.sessions set verified=now() where uid=${me.id} returning extract(epoch from expires-now()) ttl`;
      assert(+session.ttl > 14 * 86400 - 60);
    }
  }
  await signup(member, "member");
  const old = await client();
  const registered = (await member.state()).me;
  const legacyName = "old-" + uuid().slice(0, 15);
  await sql`update kyb.users set login=${legacyName},email_ciphertext=null where id=${registered.id}`;
  await old.send("legacy", { name: legacyName, password: "가".repeat(160) });
  await old.send("email", {
    email: registered.email,
    password: "가".repeat(160),
  });
  await old.send(
    "legacy",
    { name: legacyName, password: "가".repeat(160) },
    401,
  );
  await old.send("login", {
    email: registered.email,
    password: "가".repeat(160),
  });
  await signup(owner, "owner");
  await signup(admin, "admin");
  const data = (await admin.state()).me;
  const oldPost = await admin.send("write", {
    kind: "post",
    body: "기록",
    photos: [],
  });
  const oldComment = await admin.send("write", {
    kind: "comment",
    body: "댓글",
    id: oldPost.id,
  });
  const oldCheer = await admin.send("write", { kind: "cheer", body: "응원" });
  const oldReply = await admin.send("write", {
    kind: "reply",
    id: oldCheer.id,
    body: "답글",
  });
  const updatedName = "김용범 팬! 🐢 관리자 @admin owner ㅋㅋ 강릉까지";
  await admin.send("profile", { ...data, nickname: updatedName });
  for (const item of [oldPost, oldComment, oldCheer, oldReply]) {
    const entry = (await guest.send("entry", item)).items[0];
    assert.equal(entry.nickname, updatedName);
    assert.equal(entry.verified, false);
    assert(!JSON.stringify(entry).includes(data.email));
  }
  for (const c of [member, guest, admin]) await c.send("report", {}, 403);
  for (const c of [member, guest]) {
    for (const a of ["inbox", "read", "resolve", "stats", "account", "approve"])
      await c.send(a, {}, 403);
  }
  await guest.send("suggest", { category: "기타", body: "건의" });
  const suggestion = (await admin.send("inbox")).items[0];
  await owner.send("resolve", suggestion);
  await guest.send("view", { tab: "트래커" });
  assert(+(await owner.send("stats", { days: 1 })).summary.visitors);
  await owner.send("hide");
  await owner.send("resume");
  let { version } = await owner.send("sharing");
  const t0 = Date.now() - 3600000;
  const walk = {
    version,
    consent: "immediate",
    points: [
      [t0, 37.461, 126.95, 0],
      [t0 + 60000, 37.462, 126.95, 0],
      [t0 + 120000, 37.463, 126.95, 1],
      [t0 + 180000, 37.464, 126.95, 1],
    ],
  };
  for (const c of [guest, member, admin]) {
    await c.send("importWalk", walk, 403);
    await c.send("deleteWalk", { id: uuid() }, 403);
  }
  await owner.send("importWalk", { ...walk, consent: false }, 403);
  await owner.send("importWalk", { ...walk, consent: true }, 403);
  await owner.send("importWalk", { ...walk, version: version - 1 }, 403);
  await owner.send(
    "importWalk",
    { ...walk, points: walk.points.toReversed() },
    400,
  );
  await owner.send(
    "importWalk",
    {
      ...walk,
      points: [...walk.points, [Date.now() + 60000, 37.465, 126.95, 1]],
    },
    400,
  );
  assert.equal((await owner.send("importWalk", walk)).count, 4);
  await owner.send("importWalk", walk, 409);
  const workout = (await owner.send("locationHistory")).walks[0];
  await owner.send("deletePoint", { id: workout.id }, 404);
  const track = (await guest.send("track")).points;
  assert.equal(track.length, 4);
  assert.equal(track[0].lat, snap({ lat: 37.461, lng: 126.95 }).lat);
  assert.notEqual(track[1].segment, track[2].segment);
  assert(!("uid" in track[0]) && !("sharing_version" in track[0]));
  const nextWalk = {
    ...walk,
    points: [
      [t0 + 480000, 37.466, 126.95, 0],
      [t0 + 540000, 37.467, 126.95, 0],
    ],
  };
  await owner.send(
    "importWalk",
    { version, consent: "immediate", walks: [nextWalk.points, walk.points] },
    409,
  );
  assert.deepEqual((await guest.send("track")).points, track);
  const breakTime = new Date(t0 + 300000);
  await sql`insert into kyb.audit(uid,action,at) values(${registered.id},'stop',${breakTime})`;
  await owner.send("importWalk", nextWalk);
  const combined = (await guest.send("track")).points;
  assert.equal(combined.length, 6);
  assert.equal(combined[4].bridge, true);
  assert.notEqual(combined[4].segment, combined[3].segment);
  assert(combined[4].meters > combined[3].meters);
  await sql`insert into kyb.audit(uid,action,at) values(${(await owner.state()).me.id},'stop',${breakTime})`;
  const interrupted = (await guest.send("track")).points;
  assert(interrupted[4].bridge);
  assert.notEqual(interrupted[4].segment, interrupted[3].segment);
  await owner.send("deleteWalk", { id: combined[4].id });
  assert.deepEqual((await guest.send("track")).points, track);
  await owner.send("stop");
  await owner.send("resume");
  version = (await owner.send("sharing")).version;
  await owner.send("importWalk", { ...nextWalk, version });
  const split = (await guest.send("track")).points;
  assert.equal(split.length, 6);
  assert(split[4].bridge);
  assert.notEqual(split[3].segment, split[4].segment);
  await owner.send("deleteWalk", { id: split[4].id });
  await owner.send("deleteWalk", { id: workout.id });
  assert.equal((await guest.send("track")).points.length, 0);
  const p = {
    version,
    id: uuid(),
    observed: Date.now(),
    accuracy: 12,
    lat: 37.5345,
    lng: 127.1364,
  };
  await owner.send("report", p, 403);
  await owner.send("report", { ...p, consent: true }, 403);
  await owner.send("report", { ...p, consent: "immediate" });
  assert.equal((await guest.send("track")).points[0].id, p.id);
  const autoReport = {
    ...p,
    id: uuid(),
    consent: "automatic-immediate",
    ownerId: (await owner.state()).me.id,
  };
  await owner.send("report", { ...autoReport, ownerId: uuid() }, 403);
  await owner.send("report", { ...autoReport, version: version - 1 }, 403);
  for (const c of [member, guest, admin])
    await c.send("report", autoReport, 403);
  assert.equal((await owner.send("report", autoReport)).skipped, true);
  assert.equal((await guest.send("track")).points.length, 1);
  await owner.send("stop", { version: version - 1 }, 409);
  const published = (await owner.send("locationHistory")).items[0];
  assert.equal(published.id, p.id);
  assert.equal(published.visible, published.at);
  // Old records retain the publication time originally agreed to.
  await sql`update kyb.points set consent=1, visible=at+interval '10 minutes' where id=${p.id}`;
  assert.equal((await guest.send("track")).points.length, 0);
  for (const c of [guest, member, admin]) {
    await c.send("locationHistory", {}, 403);
    await c.send("deletePoint", { id: p.id }, 403);
  }
  await owner.send("deletePoint", { id: p.id });
  await owner.send("report", { ...p, consent: "immediate" }, 409);
  p.id = uuid();
  await owner.send("report", { ...p, consent: "immediate" });
  await owner.send("stop");
  await owner.send("report", autoReport, 403);
  await owner.send("resume", { version }, 409);
  assert.equal((await guest.send("track")).points[0].id, p.id);
  await owner.send("hide");
  assert.equal((await guest.send("track")).points.length, 0);
  await owner.send("resume");
  p.id = uuid();
  await owner.send("report", {
    ...p,
    version: (await owner.send("sharing")).version,
    consent: "immediate",
  });
  await sql`update kyb.points set at=at-interval '14 minutes',visible=visible-interval '14 minutes' where id=${p.id}`;
  assert.equal((await guest.send("track")).points[0].lat, snap(p).lat);
  const latest = await guest.send("track", { latestOnly: true });
  assert.deepEqual(latest.points, [
    { at: (await guest.send("track")).points.at(-1).at },
  ]);
  const post = await admin.send("write", {
    kind: "post",
    photos: [],
    body: "test",
  });
  // A different author cannot claim an existing post as a successful retry.
  await owner.send(
    "write",
    { kind: "post", photos: [], body: "test", postId: post.id },
    409,
  );
  const own = await owner.send("write", {
    kind: "post",
    photos: [],
    body: "원본",
    noPin: true,
  });
  await owner.send(
    "write",
    { kind: "post", photos: [], body: "수정", postId: own.id },
    409,
  );
  const comment = await guest.send("write", {
    kind: "comment",
    id: post.id,
    name: "손님",
    body: "hi",
  });
  await member.send("write", { kind: "reply", id: comment.id, body: "답글" });
  await guest.send("like", { id: comment.id, on: true });
  const item = async () => (await guest.send("entry", comment)).items[0];
  assert.equal((await item()).point, p.id);
  await sql`update kyb.points set observed=observed-interval '14 minutes' where id=${p.id}`;
  const second = {
    ...p,
    id: uuid(),
    observed: Date.now(),
    version: (await owner.send("sharing")).version,
    consent: "immediate",
    lat: p.lat + 0.002,
  };
  await owner.send("report", second);
  await sql`update kyb.points set at=at-interval '10 min 10 sec',visible=visible-interval '10 min 10 sec',observed=observed-interval '10 min 10 sec' where id=${second.id}`;
  const route = (await guest.send("track")).points;
  assert.equal(route.length, 2);
  assert(route[1].meters > 0);
  assert.equal((await item()).point, p.id);
  assert.equal((await guest.send("track", { pin: p.id })).points.length, 1);
  await sql`update kyb.points set at=at-interval '2 hours',visible=visible-interval '2 hours',observed=observed-interval '2 hours' where not hidden`;
  const third = {
    ...second,
    id: uuid(),
    observed: Date.now(),
    lat: p.lat + 0.004,
  };
  await owner.send("report", third);
  const later = (await guest.send("track")).points;
  assert.equal(later[1].segment, later[2].segment);
  assert(later[2].meters > later[1].meters);
  assert.equal((await owner.send("sharing")).version, second.version);
  assert.equal(
    (await sql`select meters from kyb.points where id=${third.id}`)[0].meters,
    later[2].meters,
  );
  assert.equal((await item()).likes, 1);
  assert.equal((await item()).replies, 1);
  const snapshot = await guest.send("track");
  assert((await guest.send("track", { version: snapshot.version })).unchanged);
  const pinned = await guest.send("track", { pin: third.id });
  await owner.send("deletePoint", { id: second.id });
  await owner.send("deletePoint", { id: second.id }, 404);
  const refreshed = await guest.send("track", { version: snapshot.version });
  assert.deepEqual(
    refreshed.points.map((i: any) => i.id),
    [p.id, third.id],
  );
  assert.equal(refreshed.points[1].segment, refreshed.points[0].segment);
  assert.equal(refreshed.points[1].meters, distance(snap(p), snap(third)));
  assert.equal(
    (await guest.send("track", { pin: third.id, version: pinned.version }))
      .points.length,
    2,
  );
  assert.equal((await item()).point, p.id);
  await owner.send("deletePoint", { id: p.id });
  assert.equal((await item()).point, null);
  assert.equal((await item()).body, "hi");
  assert.equal((await guest.send("track", { pin: p.id })).points.length, 0);
  assert.equal(
    (await sql`select meters from kyb.points where id=${third.id}`)[0].meters,
    0,
  );
  assert.equal(
    (await sql`select id from kyb.points where id=${p.id}`).length,
    0,
  );
  const hiddenComment = await guest.send("write", {
    kind: "cheer",
    name: "김용범!!! 🐢",
    body: "기록",
  });
  assert.equal(
    (await guest.send("entry", hiddenComment)).items[0].point,
    third.id,
  );
  await owner.send("hide");
  assert.equal((await guest.send("entry", hiddenComment)).items[0].point, null);
  await owner.send("deletePoint", { id: third.id });
  assert.equal((await guest.send("track")).points.length, 0);
  await guest.send("feed", { kind: "all" });
  await guest.send("feed", { id: post.id });
  // A later workout can cover reports, even at exactly the same timestamp.
  await owner.send("resume");
  const overlayVersion = (await owner.send("sharing")).version;
  const directId = uuid(),
    automaticId = uuid();
  const shift = (id: string, t: number) => {
    const date = new Date(t);
    return sql`update kyb.points set at=${date}, observed=${date}, visible=${date} where id=${id}`;
  };
  await owner.send("report", {
    ...p,
    version: overlayVersion,
    id: directId,
    observed: Date.now(),
    consent: "immediate",
  });
  await shift(directId, t0 + 30000);
  await owner.send("report", {
    ...autoReport,
    version: overlayVersion,
    id: automaticId,
    observed: Date.now(),
    lat: p.lat + 0.001,
  });
  await shift(automaticId, t0 + 60000);
  const original = (await guest.send("track")).points;
  assert.equal(original.length, 2);
  assert(original.every((i: any) => i.report && !i.markerOnly));
  await owner.send("importWalk", { ...walk, version: overlayVersion });
  const overlay = (await guest.send("track")).points;
  assert.equal(overlay.length, 6);
  const recorded = overlay.filter((i: any) => i.report);
  const position = ({ id, lat, lng, at }: any) => ({ id, lat, lng, at });
  assert.deepEqual(recorded.map(position), original.map(position));
  assert(recorded.every((i: any) => i.markerOnly));
  const line = overlay.filter((i: any) => !i.markerOnly);
  const routeInfo = ({ lat, lng, segment, meters }: any) => ({
    lat,
    lng,
    segment,
    meters,
  });
  assert.deepEqual(line.map(routeInfo), track.map(routeInfo));
  assert.equal(
    (await guest.send("track", { pin: automaticId })).points.at(-1).id,
    automaticId,
  );
  await owner.send("deleteWalk", { id: line[0].id });
  assert.deepEqual((await guest.send("track")).points, original);
  await owner.send("hide");
  // Location notes are posted with a fresh fix and stay bound to that position.
  await owner.send("resume");
  const note = {
    ...autoReport,
    version: (await owner.send("sharing")).version,
    consent: "immediate",
    id: uuid(),
    observed: Date.now(),
    body: "첫 발걸음 🐢",
  };
  const readNotes = async () => guest.send("track", { notes: true });
  for (const c of [guest, member, admin]) {
    await c.send("pointNote", note, 403);
    await c.send("deleteNote", { id: note.id }, 403);
  }
  await owner.send("pointNote", { ...note, consent: false }, 403);
  const posted = await owner.send("pointNote", note);
  const firstNote = await readNotes();
  assert.equal(firstNote.points.length, 1);
  assert.equal(firstNote.notes[0].point, posted.point);
  assert.equal(firstNote.notes[0].body, note.body);
  assert.deepEqual(Object.keys(firstNote.notes[0]).sort(), [
    "at",
    "body",
    "id",
    "point",
    "post",
  ]);
  assert.equal(firstNote.notes[0].post, note.id);
  const [linked] = (await guest.send("entry", { id: note.id })).items;
  assert.equal(linked.kind, "post");
  assert.equal(linked.body, note.body);
  assert.equal(linked.point, posted.point);
  const another = {
    ...note,
    id: uuid(),
    observed: Date.now(),
    body: "같은 곳!",
  };
  await owner.send("pointNote", another);
  const fresh = await guest.send("track", {
    version: firstNote.version,
    notes: true,
  });
  assert(fresh.unchanged);
  assert.equal(fresh.notes.length, 2);
  assert.equal(fresh.notes[0].point, posted.point);
  await owner.send("deleteNote", { id: another.id });
  assert.equal((await guest.send("entry", { id: another.id })).items.length, 0);
  assert.equal((await readNotes()).points.length, 1);
  await new Promise((resolve) => setTimeout(resolve, 10));
  const moved = await owner.send("pointNote", {
    ...note,
    id: uuid(),
    observed: Date.now(),
    lat: note.lat + 0.001,
    body: "조금 더 걸었다",
  });
  assert.notEqual(moved.point, posted.point);
  assert.equal((await readNotes()).notes[1].point, posted.point);
  await owner.send("deletePoint", { id: posted.point });
  assert.equal((await readNotes()).notes.length, 1);
  assert.equal(
    (await sql`select id from kyb.point_notes where point=${posted.point}`)
      .length,
    0,
  );
  await owner.send("hide");
  assert.equal((await readNotes()).notes.length, 0);
  await owner.send("pointNote", { ...note, id: uuid() }, 403);
  const account = (
    await admin.send("account", {
      bank: "신한은행",
      holder: "테스트",
      number: "123-456-789012",
      consent: true,
    })
  ).id;
  const id = uuid(),
    link = uuid(),
    ref = uuid();
  const base = {
    account,
    amount: 70000,
    sender: "secret-sender",
    mode: "anonymous",
    consent: true,
  };
  await admin.send("manual", {
    ...base,
    id: link,
    ref,
    donor: "secret-donor",
    confirmed: true,
  });
  await admin.send(
    "manual",
    { ...base, id: uuid(), ref, donor: "secret-donor", confirmed: true },
    409,
  );
  const bubbles = async () =>
    (await guest.send("track", { bubbles: true })).bubbles;
  const manualBubble = (await bubbles())[0];
  assert.equal(manualBubble.message, null);
  assert.equal(manualBubble.nickname, "익명");
  assert.equal(manualBubble.amount, 70000);
  assert.equal(manualBubble.avatar, null);
  const avatar = uuid();
  await sql`update kyb.users set avatar=${avatar} where id=${registered.id}`;
  const podium = (rank: number) => (+rank <= 3 ? +rank : null);
  const memberMessage = "강릉까지 함께 걸어요 " + uuid().slice(0, 8);
  await member.send("request", { ...base, id, map_message: memberMessage });
  assert(!(await bubbles()).some((i: any) => i.message === memberMessage));
  const before = await guest.send("support");
  const attempt = { id, link, version: 1, confirmed: true };
  const statuses = await Promise.all(
    [admin, owner].map(async (c) => {
      try {
        await c.send("approve", attempt);
        return 200;
      } catch (e: any) {
        return e.actual;
      }
    }),
  );
  assert.deepEqual(statuses.sort(), [200, 409]);
  assert.deepEqual((await bubbles())[0], {
    message: memberMessage,
    avatar: null,
    color: null,
    rank: podium((await member.send("mine")).ranks[0].rank),
    nickname: "익명",
    amount: 70000,
  });
  const after = await guest.send("support");
  assert.equal(after.items.length, before.items.length);
  assert(!JSON.stringify(after).includes("secret-"));
  const mine = await member.send("mine");
  assert.equal(+mine.total, 70000);
  assert.equal(mine.history.length, 1);
  assert((await member.send("support")).items.some((i: any) => i.mine));
  const thanks = await member.send("write", {
    kind: "thanks",
    id: link,
    body: "비공개",
    published: false,
  });
  assert.equal((await guest.send("entry", thanks)).items.length, 0);
  await guest.send("like", { id: thanks.id, on: true }, 403);
  await admin.send("void", { id: link, reason: "취소" });
  assert(!(await bubbles()).some((i: any) => i.message === memberMessage));
  assert.equal(+(await member.send("mine")).total, 0);
  const other = await client();
  const guestId = uuid();
  const guestBody = {
    ...base,
    guest: true,
    id: guestId,
    mode: "named",
    guest_name: "김용범 관리자★" + uuid().slice(0, 6),
  };
  await guest.send("mine", {}, 403);
  await guest.send("reviews", {}, 403);
  await guest.send("request", { ...guestBody, consent: false }, 403);
  await guest.send("request", { ...guestBody, guest_name: "   " }, 400);
  for (const c of [guest, member]) {
    await c.send("pendingDonations", {}, 403);
    await c.send("reviews", { pendingOnly: true }, 403);
  }
  const pendingBefore = await admin.send("pendingDonations");
  await guest.send("request", guestBody);
  const pendingAfter = await owner.send("pendingDonations");
  assert.equal(pendingAfter.count, pendingBefore.count + 1);
  assert.deepEqual(Object.keys(pendingAfter).sort(), ["count", "latest"]);
  assert.deepEqual(await admin.send("pendingDonations"), pendingAfter);
  const pendingItems = (await owner.send("reviews", { pendingOnly: true }))
    .items;
  assert.equal(pendingItems[0].id, guestId);
  assert(
    pendingItems.length <= 3 &&
      pendingItems.every((i: any) => i.status === "pending"),
  );
  const guestItems = async () => (await guest.send("guestRequests")).items;
  assert.equal((await guestItems())[0].status, "pending");
  assert(!JSON.stringify(await guestItems()).includes("secret-"));
  assert.equal((await other.send("guestRequests")).items.length, 0);
  const cancel = { id: guestId, version: 1, guest: true };
  await other.send("cancel", cancel, 403);
  await member.send("cancel", { ...cancel, guest: false }, 403);
  await other.send("request", { ...guestBody, version: 1 }, 403);
  await guest.send("approve", { ...cancel, confirmed: true, ref: uuid() }, 403);
  const review = (await admin.send("reviews")).items.find(
    (r: any) => r.id === guestId,
  );
  assert.equal(review.uid, null);
  assert.equal(review.sender, base.sender);
  assert.equal(review.guest_name, guestBody.guest_name);
  assert(!("guest" in review));
  await admin.send("revise", { id: guestId, version: 1, reason: "확인" });
  assert.equal((await guestItems())[0].reason, "확인");
  assert.equal(
    (await owner.send("pendingDonations")).count,
    pendingBefore.count,
  );
  const cheer = "힘내요! 🐢";
  await guest.send("request", { ...guestBody, version: 2, map_message: cheer });
  assert.equal((await guestItems())[0].map_message, cheer);
  assert(
    Number((await admin.send("pendingDonations")).latest) >
      Number(pendingAfter.latest),
  );
  const approval = { id: guestId, version: 3, confirmed: true };
  await admin.send("approve", approval);
  await admin.send("approve", approval, 409);
  assert.equal(
    (await admin.send("pendingDonations")).count,
    pendingBefore.count,
  );
  assert.deepEqual((await bubbles())[0], {
    message: cheer,
    nickname: guestBody.guest_name,
    avatar: null,
    color: null,
    rank: podium(
      (await guest.send("support")).items.find(
        (i: any) => i.nickname === guestBody.guest_name,
      ).rank,
    ),
    amount: 70000,
  });
  assert.equal((await guestItems())[0].status, "approved");
  await other.send("request", {
    ...guestBody,
    id: uuid(),
    amount: 5000,
    map_message: cheer,
  });
  const [secondGuest] = (await other.send("guestRequests")).items;
  await admin.send("approve", {
    ...approval,
    id: secondGuest.id,
    version: 1,
    ref: uuid(),
  });
  const ranks = await other.send("support");
  assert.deepEqual(
    ranks.items
      .filter((r: any) => r.nickname === guestBody.guest_name)
      .map((r: any) => +r.total),
    [70000, 5000],
  );
  const guestBubbles = (await bubbles()).filter(
    (row: any) => row.nickname === guestBody.guest_name,
  );
  assert.deepEqual(
    guestBubbles.map((row: any) => [row.amount, row.rank]),
    ranks.items
      .filter((row: any) => row.nickname === guestBody.guest_name)
      .reverse()
      .map((row: any) => [Number(row.total), podium(row.rank)]),
  );
  assert(!JSON.stringify(ranks).includes("secret-"));
  for (const row of (await admin.send("ledger")).items)
    if ([guestId, secondGuest.id].includes(row.request))
      await admin.send("void", { id: row.id, reason: "테스트 취소" });
  assert.equal((await guestItems()).length, 0);
  const anonymous = { ...guestBody, id: uuid(), mode: "anonymous" };
  await other.send("request", anonymous);
  assert.equal((await other.send("guestRequests")).items[0].guest_name, null);
  await other.send("cancel", { ...cancel, id: anonymous.id });
  assert.equal((await other.send("guestRequests")).items.length, 0);
  const privateId = uuid();
  await other.send("request", {
    ...guestBody,
    id: privateId,
    mode: "private",
    map_message: cheer,
  });
  await admin.send("approve", { id: privateId, version: 1, confirmed: true });
  assert.deepEqual((await bubbles())[0], {
    message: cheer,
    nickname: "익명",
    amount: null,
    avatar: null,
    color: null,
    rank: null,
  });
  const record = (await admin.send("ledger")).items.find(
    (i: any) => i.request === privateId,
  );
  await admin.send("void", { id: record.id, reason: "테스트 취소" });
  await other.ctx.dispose();
  const publicRequest = uuid();
  await member.send("request", {
    ...base,
    id: publicRequest,
    mode: "named",
    amount: 999999999,
    map_message: memberMessage,
  });
  await admin.send("approve", {
    id: publicRequest,
    version: 1,
    confirmed: true,
  });
  const named = (await bubbles())[0];
  assert.equal(named.avatar, avatar);
  assert.equal(named.rank, 1);
  assert.equal(named.nickname, registered.nickname);
  const memberDeposit = (await member.send("mine")).items.find(
    (row: any) => row.id === publicRequest,
  ).deposit;
  await admin.send("void", { id: memberDeposit, reason: "테스트 취소" });
  await sql`update kyb.users set avatar=null where id=${registered.id}`;
  const [stale] =
    await sql`insert into kyb.suggestions(category,body,checked) values('기타','expired',now()-interval '31 days') returning id`;
  const clientApi = await request.newContext({ baseURL });
  assert.equal((await clientApi.get("/api/cleanup")).status(), 403);
  assert.equal(
    (
      await clientApi.get("/api/cleanup", {
        headers: { authorization: "Bearer " + process.env.CRON_SECRET },
      })
    ).status(),
    200,
  );
  assert.equal(
    (await sql`select id from kyb.suggestions where id=${stale.id}`).length,
    0,
  );
});
