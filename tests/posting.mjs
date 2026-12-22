import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import postgres from "postgres";
import sharp from "sharp";

process.loadEnvFile(".local/env");
const url = process.env.POSTGRES_URL;
assert.equal(new URL(url).host, "127.0.0.1:55438");
const db = postgres(url);
const browser = await chromium.launch();
try {
  const origin = "http://localhost:3000";
  const ctx = await browser.newContext({
    baseURL: origin,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const { csrf } = await (await ctx.request.get("/api")).json();
  const name = crypto.randomUUID().slice(0, 12);
  const signup = await ctx.request.post("/api", {
    headers: { origin, "x-csrf": csrf },
    data: {
      a: "signup",
      nickname: name,
      email: name + "@example.test",
      password: "1",
      confirm: "1",
    },
  });
  assert.equal(signup.status(), 200);
  const { me: saved } = await (await ctx.request.get("/api")).json();
  await db`update kyb.users set role='admin' where id=${saved.id}`;
  const page = await ctx.newPage();
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).first().click();
  await page.goto("/");
  await click("게시물");
  await click("새 게시물");
  const photos = await Promise.all(
    Array.from({ length: 6 }, async (_, i) => ({
      name: i + ".jpg",
      mimeType: "image/jpeg",
      buffer: await sharp({
        create: {
          width: 1800,
          height: 900 + i * 90,
          channels: 3,
          background: "#337755",
        },
      })
        .jpeg()
        .toBuffer(),
    })),
  );
  await page.locator("input[type=file]").setInputFiles(photos);
  await page.locator("textarea").fill("여정 기록");
  // Drop photo 3, then lose the acknowledgement after the server commits.
  // The final attempt must send just the original write, in the same order.
  let uploads = 0;
  const writes = [];
  const interrupt = async (route) => {
    const req = route.request();
    if (req.headers()["content-type"] === "image/jpeg") {
      if (++uploads === 3) return route.abort("internetdisconnected");
    } else if (req.method() === "POST" && req.postDataJSON()?.a === "write") {
      writes.push(req.postDataJSON());
      if (writes.length === 1) {
        const res = await route.fetch();
        assert.equal(res.status(), 200);
        return route.abort("connectionreset");
      }
    }
    return route.continue();
  };
  await page.route("**/api", interrupt);
  await click("게시하기");
  await waitForRetry(2);
  assert.equal(uploads, 3);
  await click("다시 게시하기");
  await waitForRetry(6);
  assert.equal(uploads, 7);
  await click("다시 게시하기");
  await page
    .locator(".post-body")
    .filter({ hasText: "여정 기록" })
    .first()
    .waitFor();
  await page.unroute("**/api", interrupt);
  assert.equal(uploads, 7);
  assert.equal(writes.length, 2);
  assert(writes[0].postId);
  assert.deepEqual(writes[0], writes[1]);
  const posted =
    await db`select id,photos from kyb.entries where uid=${saved.id} and body='여정 기록'`;
  assert.equal(posted.length, 1);
  assert.equal(posted[0].id, writes[0].postId);
  assert.deepEqual(posted[0].photos, writes[0].photos);
  for (const [i, id] of posted[0].photos.entries()) {
    const meta = await sharp(".local/" + id + ".webp").metadata();
    assert.equal(meta.width, 1280);
    assert.equal(meta.height, 640 + i * 64);
  }
  console.log(
    "Interrupted uploads, photo order and lost post acknowledgement verified",
  );
  async function waitForRetry(count) {
    await page
      .getByRole("alert")
      .filter({ hasText: "완료한 사진 " + count + "장" })
      .waitFor();
    assert.equal(await page.locator("textarea").inputValue(), "여정 기록");
    assert.equal(await page.locator(".pick img").count(), 6);
  }
} finally {
  await db.end();
  await browser.close();
}
