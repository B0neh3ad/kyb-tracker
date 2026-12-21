import { sql } from "drizzle-orm";
import { verify } from "@node-rs/argon2";
import { z } from "zod";
import { check, db, one, digest, random, open, seal, Tx } from "./db";
import { address, emailKey, encodePassword } from "./auth";
import { sendReset } from "./mail";

export async function updateEmail(tx: Tx, id: string, b: any) {
  const email = address.parse(b.email);
  const u = await one(
    tx,
    sql`select password from kyb.users where id=${id} for update`,
  );
  check(
    u && (await verify(u.password, z.string().min(1).parse(b.password))),
    "현재 비밀번호를 확인하세요",
    401,
  );
  await tx.execute(
    sql`update kyb.users set login=${emailKey(email)},email_ciphertext=${seal(email)},reset_digest=null,reset_expires=null where id=${id}`,
  );
}

// Called after the same generic response for both matching and unknown accounts.
export async function requestLink(email: string) {
  const code = random();
  const to = await db().transaction(async (tx) => {
    const u = await one(
      tx,
      sql`select id,email_ciphertext from kyb.users where login=${emailKey(email)} for update`,
    );
    if (!u?.email_ciphertext) return;
    const registered = open(u.email_ciphertext);
    if (registered !== email) return;
    await tx.execute(
      sql`update kyb.users set reset_digest=${digest("reset:" + code)},reset_expires=now()+interval '15 minutes' where id=${u.id}`,
    );
    return registered;
  });
  if (to) await sendReset(to, code);
}
export async function resetPassword(tx: Tx, b: any) {
  const msg = "링크가 만료되었거나 이미 사용됐습니다. 다시 요청해 주세요.";
  check(
    typeof b.token === "string" && /^[A-Za-z0-9_-]{43}$/.test(b.token),
    msg,
    400,
  );
  const key = digest("reset:" + b.token);
  const u = await one(
    tx,
    sql`select id from kyb.users where reset_digest=${key} and reset_expires>clock_timestamp() for update`,
  );
  check(u, msg, 400);
  const encoded = await encodePassword(b.password, b.confirm);
  await tx.execute(
    sql`update kyb.users set password=${encoded},reset_digest=null,reset_expires=null where id=${u.id}`,
  );
  await tx.execute(sql`delete from kyb.sessions where uid=${u.id}`);
}
