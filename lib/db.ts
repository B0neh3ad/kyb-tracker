import { readFileSync } from "node:fs";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { sql, SQL } from "drizzle-orm";
import {
  createHmac,
  randomBytes,
  createCipheriv,
  createDecipheriv,
} from "node:crypto";
let database: ReturnType<typeof connect> | undefined;
function connect() {
  const url = process.env.POSTGRES_URL;
  if (!url || !process.env.APP_SECRET || process.env.APP_SECRET.length < 32)
    throw Error("configuration");
  const endpoint = new URL(url);
  endpoint.search = "";
  const ssl = local()
    ? false
    : {
        ca: readFileSync(process.cwd() + "/lib/supabase-ca.crt", "utf8"),
        rejectUnauthorized: true,
      };
  return drizzle(
    postgres(endpoint.href, {
      max: 3,
      prepare: false,
      idle_timeout: 15,
      connect_timeout: 6,
      ssl,
      onnotice: () => {},
    }),
  );
}
export function local() {
  return (
    !process.env.VERCEL &&
    process.env.LOCAL_TEST === "1" &&
    new URL(process.env.POSTGRES_URL!).hostname === "127.0.0.1"
  );
}
export function db() {
  return (database ??= connect());
}
export type Tx = Pick<ReturnType<typeof db>, "execute">;
export const rows = async (tx: Tx, q: SQL) => {
  const list = (await tx.execute(q)) as Record<string, any>[];
  // Drizzle raw results can contain PostgreSQL timestamps with a space and a short UTC offset.
  for (const r of list)
    for (const key of [
      "at",
      "updated",
      "observed",
      "visible",
      "finish",
      "verified",
      "checked",
    ]) {
      if (typeof r[key] === "string" && /^\d{4}-/.test(r[key]))
        r[key] = new Date(r[key]).toISOString();
    }
  return list;
};
export const one = async (tx: Tx, q: SQL) => (await rows(tx, q))[0];
export const random = () => randomBytes(32).toString("base64url");
export const digest = (s: string) =>
  createHmac("sha256", process.env.APP_SECRET!).update(s).digest("hex");
export function seal(s: string) {
  const iv = randomBytes(12),
    c = createCipheriv("aes-256-gcm", Buffer.from(digest("vault"), "hex"), iv);
  return Buffer.concat([iv, c.update(s), c.final(), c.getAuthTag()]).toString(
    "base64",
  );
}
export function open(s: string | null) {
  if (!s) return "";
  const b = Buffer.from(s, "base64"),
    c = createDecipheriv(
      "aes-256-gcm",
      Buffer.from(digest("vault"), "hex"),
      b.subarray(0, 12),
    );
  c.setAuthTag(b.subarray(-16));
  return Buffer.concat([c.update(b.subarray(12, -16)), c.final()]).toString();
}
export class Problem extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export function check(
  ok: unknown,
  msg = "권한이 없습니다",
  status = 403,
): asserts ok {
  if (!ok) throw new Problem(msg, status);
}
export type Context = {
  tx: Tx;
  me: Record<string, any> | undefined;
  admin: boolean;
  owner: boolean;
  actor: string;
  token: string;
  origin: string;
};
export async function audit(
  { tx, me }: Context,
  action: string,
  target: string | null = null,
) {
  await tx.execute(
    sql`insert into kyb.audit(uid,action,target) values(${me?.id ?? null},${action},${target})`,
  );
}
