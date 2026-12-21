import sharp from "sharp";
import { createClient } from "@supabase/supabase-js";
import { sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import { Context, check, local } from "./db";
function bucket() {
  return createClient(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } },
  ).storage.from("kyb-media");
}
async function save(key: string, data: Buffer) {
  if (local()) return fs.writeFile(".local/" + key, data);
  const { error } = await bucket().upload(key, data, {
    contentType: "image/webp",
    upsert: false,
  });
  if (error) throw error;
}
export async function load(key: string) {
  if (local()) return fs.readFile(".local/" + key);
  const { data, error } = await bucket().download(key);
  if (error) throw error;
  return Buffer.from(await data.arrayBuffer());
}
export async function upload({ tx, me, admin }: Context, b: any) {
  check(me && (admin || b.avatar));
  const id = randomUUID(),
    img = sharp(Buffer.from(b.raw), { limitInputPixels: 12000000 }).rotate();
  check(
    (await img.metadata()).format === "jpeg",
    "JPEG 파일을 선택하세요",
    400,
  );
  for (const size of b.avatar ? [256] : [1280, 360]) {
    const bytes = await img
      .clone()
      .resize(size, size, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: size === 360 ? 68 : 78 })
      .toBuffer();
    await save(id + (size === 360 ? "-thumb" : "") + ".webp", bytes);
  }
  await tx.execute(
    sql`insert into kyb.media(id,uid,avatar) values(${id},${me.id},${b.avatar})`,
  );
  return { id };
}
