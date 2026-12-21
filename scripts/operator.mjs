// Offline only. Run with a separate management connection after identity verification.
import fs from "node:fs";
import postgres from "postgres";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
const [operation, id, role] = process.argv.slice(2);
const project = "fpeiiybwmdaxqydxawwe";
async function storage() {
  const url = process.env.SUPABASE_URL;
  if (new URL(url).hostname !== project + ".supabase.co") throw Error();
  const s = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  }).storage;
  const name = "kyb-media";
  const { data, error } = await s.listBuckets();
  if (error) throw error;
  const current = data.find((b) => b.name === name);
  if (current?.public) throw Error();
  if (!current) {
    const { error } = await s.createBucket(name, {
      public: false,
      allowedMimeTypes: ["image/webp"],
      fileSizeLimit: 3500000,
    });
    if (error) throw error;
  }
  const result = await s.getBucket(name);
  if (result.error || result.data.public !== false) throw Error();
  console.log("사진 버킷 비공개 확인");
}
async function grant() {
  z.uuid().parse(id);
  z.enum(["owner", "admin", "member"]).parse(role);
  const url = new URL(process.env.POSTGRES_URL_NON_POOLING);
  const test = url.host === "127.0.0.1:55438" && process.env.LOCAL_TEST === "1";
  if (
    !test &&
    url.hostname !== "db." + project + ".supabase.co" &&
    !(
      url.hostname.endsWith(".pooler.supabase.com") &&
      url.username === "postgres." + project
    )
  )
    throw Error();
  url.search = "";
  const sql = postgres(url.href, {
    prepare: false,
    max: 1,
    ssl: test
      ? false
      : {
          ca: fs.readFileSync("lib/supabase-ca.crt", "utf8"),
          rejectUnauthorized: true,
        },
  });
  try {
    await sql.begin(async (tx) => {
      const [user] =
        await tx`select role from kyb.users where id=${id} for update`;
      if (!user || user.role === role) throw Error();
      await tx`delete from kyb.sessions where uid=${id}`;
      await tx`delete from kyb.passkeys where uid=${id}`;
      await tx`update kyb.users set role=${role},nickname=case when ${role}='owner' then '김용범' when role='owner' then '거북이' else nickname end where id=${id}`;
      await tx`insert into kyb.audit(action,target) values(${"operator:" + user.role + "->" + role},${id})`;
    });
    console.log("권한 변경 완료. 다시 로그인하세요.");
  } finally {
    await sql.end();
  }
}
try {
  if (operation === "storage") await storage();
  else if (operation === "role") await grant();
  else throw Error();
} catch {
  console.error(
    "관리 작업 실패. 대상 프로젝트, 계정 ID, 현재 권한과 연결을 확인하세요.",
  );
  process.exitCode = 1;
}
