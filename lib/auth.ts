import { sql } from "drizzle-orm";
import { hash, verify } from "@node-rs/argon2";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import { z } from "zod";
import { one, rows, digest, random, seal, check, Context, Tx } from "./db";
import { colors } from "./trip";
export const normalize = (s: string) =>
  z
    .string()
    .trim()
    .min(1)
    .max(32)
    .parse(s.normalize("NFKC").replace(/\s+/g, " ").toLowerCase());
export const address = z
  .string()
  .trim()
  .max(254)
  .email()
  .transform((s) => s.toLowerCase());
// Longer than any legacy login. The unique login constraint also protects concurrent signup.
export const emailKey = (email: string) => digest("login:" + email);
export const sessionSeconds = 14 * 86400;
export function loginKey(action: string, b: any) {
  return action === "legacy"
    ? normalize(z.string().parse(b.name))
    : emailKey(address.parse(b.email));
}
export function alias(s: string, owner = false) {
  const name = z
    .string()
    .trim()
    .min(1)
    .max(20)
    .regex(/^[가-힣a-zA-Z0-9 _-]+$/)
    .parse(s.normalize("NFKC"));
  check(
    owner || !/김용범|관리자|admin|owner/i.test(name.replace(/[ _-]/g, "")),
    "다른 이름을 사용해 주세요",
    400,
  );
  return name;
}
export async function session(tx: Tx, token: string) {
  return one(
    tx,
    sql`select u.id,email_ciphertext,nickname,role,avatar,bio,color,named,verified,challenge from kyb.users u join kyb.sessions s on u.id=s.uid where token=${token} and expires>now()`,
  );
}
export function encodePassword(value: unknown, confirm: unknown) {
  const pw = z.string().min(1).parse(value);
  check(pw === confirm, "비밀번호 확인이 일치하지 않습니다", 400);
  return hash(pw, { memoryCost: 19456, timeCost: 2, parallelism: 1 });
}
export async function authenticate(tx: Tx, a: string, b: any, token: string) {
  const key = loginKey(a, b);
  const pw = z.string().min(1).parse(b.password);
  let user = await one(
    tx,
    sql`select id,password,role from kyb.users where login=${key} and (email_ciphertext is null)=${a === "legacy"} for update`,
  );
  if (a === "signup") {
    check(!user, "이미 가입한 이메일입니다", 409);
    const email = address.parse(b.email);
    const nickname = alias(b.nickname);
    const encoded = await encodePassword(pw, b.confirm);
    user = await one(
      tx,
      sql`insert into kyb.users(login,password,email_ciphertext,nickname) values(${key},${encoded},${seal(email)},${nickname}) returning id,role`,
    );
  } else {
    const ok = user
      ? await verify(user.password, pw)
      : await hash(pw, { memoryCost: 19456, timeCost: 2, parallelism: 1 }).then(
          () => false,
        );
    check(
      ok,
      a === "legacy"
        ? "기존 이름과 비밀번호를 확인하세요"
        : "이메일과 비밀번호를 확인하세요",
      401,
    );
  }
  await tx.execute(sql`delete from kyb.sessions where token=${token}`);
  const raw = random(),
    member = user.role === "member";
  await tx.execute(
    sql`insert into kyb.sessions(token,uid,expires,verified) values(${digest(raw)},${user.id},now()+${sessionSeconds}*interval '1 second',case when ${member} then now() end)`,
  );
  return raw;
}
export async function passkey({ me, tx, origin, token }: Context, b: any) {
  check(me && me.role !== "member");
  const rpID = new URL(origin).hostname;
  const keys = await rows(
    tx,
    sql`select * from kyb.passkeys where uid=${me.id}`,
  );
  const register = !keys.length || b.extra === true;
  check(
    !keys.length ||
      !register ||
      (me.verified && Date.now() - +new Date(me.verified) < 300000),
  );
  if (!b.response) {
    const list = keys.map((k) => ({ id: k.id }));
    const options = register
      ? await generateRegistrationOptions({
          rpID,
          rpName: "김용범 트래커",
          userName: me.id,
          excludeCredentials: list,
          authenticatorSelection: { userVerification: "required" },
        })
      : await generateAuthenticationOptions({
          rpID,
          allowCredentials: list,
          userVerification: "required",
        });
    await tx.execute(
      sql`update kyb.sessions set challenge=${options.challenge} where token=${token}`,
    );
    return { register, options };
  }
  check(me.challenge);
  const common = {
    response: b.response,
    expectedChallenge: me.challenge,
    expectedOrigin: origin,
    expectedRPID: rpID,
    requireUserVerification: true,
  };
  if (register) {
    const result = await verifyRegistrationResponse(common);
    check(result.verified && result.registrationInfo);
    const k = result.registrationInfo.credential;
    await tx.execute(
      sql`insert into kyb.passkeys values(${k.id},${me.id},${Buffer.from(k.publicKey).toString("base64")},${k.counter})`,
    );
  } else {
    const k = keys.find((k) => k.id === b.response.id);
    check(k);
    const result = await verifyAuthenticationResponse({
      ...common,
      credential: {
        id: k.id,
        publicKey: Uint8Array.from(Buffer.from(k.key, "base64")),
        counter: Number(k.counter),
      },
    });
    check(result.verified);
    await tx.execute(
      sql`update kyb.passkeys set counter=${result.authenticationInfo.newCounter} where id=${k.id}`,
    );
  }
  check(
    await one(
      tx,
      sql`update kyb.sessions set verified=now(),challenge=null where token=${token} and challenge=${me.challenge} returning uid`,
    ),
  );
}
export async function profile({ me, tx, owner }: Context, b: any) {
  check(me);
  const avatar = z.uuid().nullable().parse(b.avatar);
  if (avatar)
    check(
      await one(
        tx,
        sql`select id from kyb.media where id=${avatar} and uid=${me.id} and avatar`,
      ),
    );
  await tx.execute(
    sql`update kyb.users set nickname=${alias(b.nickname, owner)},bio=${z.string().max(60).parse(b.bio)},color=${z.enum(colors).parse(b.color)},named=${z.boolean().parse(b.named)},avatar=${avatar} where id=${me.id}`,
  );
}
