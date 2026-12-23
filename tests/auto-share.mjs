import assert from "node:assert/strict";

// Called by the isolated mobile suite after its owner has signed in.
export async function testAutoShare(page, ctx, db) {
  const button = (name) =>
    page.getByRole("button", { name, exact: true }).first();
  const reports = [];
  const collect = (req) => {
    if (req.method() !== "POST" || !req.url().endsWith("/api")) return;
    const body = req.postDataJSON();
    if (body.a === "report") reports.push(body);
  };
  page.on("request", collect);
  const auto = page.getByText("자동 공유 중", { exact: true });
  const start = button("위치 공유");
  const stop = button("자동 위치 공유 중지");
  const count = async () =>
    Number((await db`select count(*) n from kyb.points where not hidden`)[0].n);
  const enable = async () => {
    await start.click();
    await auto.waitFor();
  };
  const visibility = (hidden) =>
    page.evaluate((h) => {
      Object.defineProperty(document, "hidden", {
        configurable: true,
        value: h,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
  // Only synthetic coordinates from this test context can reach the local DB.
  await db`update kyb.points set hidden=true`;
  // Simulate a new browser visit with the authenticated local test session.
  await ctx.clearCookies({ name: "visitor" });
  await page.evaluate(() => sessionStorage.clear());
  await page.reload({ waitUntil: "domcontentloaded" });
  await start.waitFor();
  await page.waitForFunction(() => window.calls === 1);
  assert.equal(reports.length, 0);
  assert.equal(await count(), 0);
  await ctx.setGeolocation({
    latitude: 37.468712,
    longitude: 126.95236,
    accuracy: 170,
  });
  await start.click();
  await page.getByText(/정확도가 낮습니다/).waitFor();
  await page.setViewportSize({ width: 320, height: 680 });
  await page.screenshot({ path: ".local/screen-sharing-retry.png" });
  assert.equal(reports.length, 0);
  await ctx.setGeolocation({
    latitude: 37.468712,
    longitude: 126.95236,
    accuracy: 10,
  });
  await start.click();
  await auto.waitFor();
  await page.locator(".journey-summary").waitFor();
  assert.equal(reports.length, 1);
  assert.equal(reports[0].consent, "automatic-immediate");
  assert.notEqual(reports[0].lat, 37.468712);
  assert.equal(await count(), 1);
  await page.reload({ waitUntil: "domcontentloaded" });
  await auto.waitFor();
  assert.equal(reports.length, 2);
  assert.equal(await count(), 1);
  await page.screenshot({ path: ".local/screen-sharing-live.png" });
  await visibility(true);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await page.waitForTimeout(150);
  assert.equal(reports.length, 2);
  await db`update kyb.points set at=at-interval '2 min',visible=visible-interval '2 min',observed=observed-interval '2 min' where not hidden`;
  const secondFix = { latitude: 37.4701, longitude: 126.95236, accuracy: 10 };
  await ctx.setGeolocation(secondFix);
  const sent = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api") &&
      r.request().method() === "POST" &&
      r.request().postDataJSON().a === "report",
  );
  await visibility(false);
  assert.equal((await sent).status(), 200);
  assert.equal(await count(), 2);
  if (process.env.NEXT_PUBLIC_KAKAO_MAP_KEY) {
    await page.locator(".map .marker").waitFor();
    assert.equal(await page.locator(".map .report-dot").count(), 0);
    await page.screenshot({ path: ".local/screen-sharing-dots.png" });
  }
  await button("한마디").click();
  await page.getByLabel("한마디 내용").fill("잠깐 쉬었다 가요!");
  await button("한마디 보내기").click();
  if (process.env.NEXT_PUBLIC_KAKAO_MAP_KEY) {
    await page
      .locator(".current-note")
      .getByText("잠깐 쉬었다 가요!")
      .waitFor();
    assert.equal(await count(), 2);
    await page.screenshot({ path: ".local/screen-point-note.png" });
    await page.locator(".current-note").click();
    page.once("dialog", (d) => d.accept());
    await button("한마디 삭제").click();
    await page.locator(".note-pin").waitFor({ state: "detached" });
    assert.equal(await count(), 2);
  }
  const stopped = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api") &&
      r.request().method() === "POST" &&
      r.request().postDataJSON().a === "stop",
  );
  await stop.click();
  await stopped;
  assert.equal((await db`select active from kyb.sharing`)[0].active, true);
  await page.reload({ waitUntil: "domcontentloaded" });
  await start.waitFor();
  assert.equal(await page.evaluate(() => window.calls), 0);
  // Chromium reuses the timestamp of an emulated fix until it is set again.
  // A new sharing version needs a fresh reading even at the same location.
  await ctx.setGeolocation(secondFix);
  await enable();
  // A stop and later resume elsewhere never restores this browser's stale consent.
  await db`update kyb.sharing set version=version+2`;
  await page.reload({ waitUntil: "domcontentloaded" });
  await start.waitFor();
  await page.waitForTimeout(250);
  assert.equal(await page.evaluate(() => window.calls), 0);
  assert.equal(await stop.count(), 0);
  page.off("request", collect);
  console.log(
    "Owner consent, location fallback, re-entry, visibility, deduplication and stop verified",
  );
}
