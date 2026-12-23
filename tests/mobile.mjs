import { ZipWriter, Uint8ArrayWriter, TextReader } from "@zip.js/zip.js";
import { testAutoShare } from "./auto-share.mjs";
import { readLink } from "./inbox.mjs";
import { chromium } from "@playwright/test";
import postgres from "postgres";
import sharp from "sharp";
import assert from "node:assert/strict";

process.loadEnvFile(".local/env");
try {
  process.loadEnvFile(".env.local");
} catch {}
const url = process.env.POSTGRES_URL;
assert.equal(new URL(url).host, "127.0.0.1:55438");
const db = postgres(url);
const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  geolocation: { latitude: 37.4687, longitude: 126.952, accuracy: 15 },
  permissions: ["geolocation"],
});
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
await cdp.send("WebAuthn.enable");
await cdp.send("WebAuthn.addVirtualAuthenticator", {
  options: {
    protocol: "ctap2",
    transport: "internal",
    hasResidentKey: true,
    hasUserVerification: true,
    isUserVerified: true,
    automaticPresenceSimulation: true,
  },
});
const errors = [];
page.on("pageerror", (e) => errors.push(e.name));
page.on("response", (r) => {
  if (r.url().endsWith("/api") && !r.ok()) {
    const req = r.request();
    const action =
      req.headers()["content-type"] === "application/json"
        ? req.postDataJSON()?.a
        : req.method();
    console.log("API", action, r.status());
    errors.push(action + " " + r.status());
  }
});
page.setDefaultTimeout(15000);
await page.addInitScript(() => {
  window.calls = 0;
  const get = navigator.geolocation.getCurrentPosition.bind(
    navigator.geolocation,
  );
  navigator.geolocation.getCurrentPosition = (...args) => {
    window.calls++;
    get(...args);
  };
});
const btn = (name) => page.getByRole("button", { name, exact: true }).first();
async function click(name) {
  await btn(name).click();
}
const wait = (s) => page.getByText(s, { exact: true }).first().waitFor();
const input = (name, v) => page.locator("input[name=" + name + "]").fill(v);
async function checkFont(cached) {
  await page.waitForFunction(
    () =>
      getComputedStyle(document.body).fontFamily.includes("Pretendard") &&
      performance
        .getEntriesByType("resource")
        .filter((r) => r.name.endsWith(".woff2")).length >= 2,
    null,
    { timeout: 35000 },
  );
  const resources = await page.evaluate(() =>
    performance
      .getEntriesByType("resource")
      .filter(
        (r) =>
          r.name.includes("PretendardVariable") && r.name.endsWith(".woff2"),
      )
      .map((r) => ({ type: r.initiatorType, bytes: r.transferSize })),
  );
  // A cache-only probe must never transfer the font over the network.
  assert(
    resources.some((r) => r.type === "fetch" && !r.bytes),
    JSON.stringify(resources),
  );
  assert.equal(resources.filter((r) => r.bytes > 0).length, cached ? 0 : 1);
}
const snap = async (n) => {
  await page.waitForTimeout(350);
  assert(
    await page.evaluate(
      () => document.querySelector("main").scrollWidth <= innerWidth + 1,
    ),
  );
  await page.screenshot({ path: ".local/screen-" + n + ".png" });
  console.log("screen", n);
};
// Simulate Safari keeping the layout viewport tall while the keyboard is visible.
async function keyboard(target, submit) {
  await target.focus();
  await page.evaluate(() => {
    Object.defineProperties(visualViewport, {
      height: { configurable: true, value: 310 },
      offsetTop: { configurable: true, value: 48 },
    });
    visualViewport.dispatchEvent(new Event("resize"));
  });
  await page.waitForFunction(() =>
    document.documentElement.hasAttribute("data-keyboard"),
  );
  const fits = (el) => {
    const r = el.getBoundingClientRect();
    return r.top >= 48 && r.bottom <= 358;
  };
  assert(await target.evaluate(fits), "keyboard covers input for " + submit);
  await target.evaluate((el) => {
    const panel = el.closest(".scroll");
    if (panel && !el.closest(".entry-reply"))
      panel.scrollTop = panel.scrollHeight;
    visualViewport.dispatchEvent(new Event("scroll"));
  });
  await page.waitForTimeout(60);
  assert(await btn(submit).evaluate(fits), "can't reach " + submit);
  await page.evaluate(() => {
    delete visualViewport.height;
    delete visualViewport.offsetTop;
    visualViewport.dispatchEvent(new Event("resize"));
  });
  await page.waitForFunction(
    () => !document.documentElement.hasAttribute("data-keyboard"),
  );
}
const name = crypto.randomUUID().slice(0, 12),
  email = name + "@example.test",
  password = "7";
const back = () => click("뒤로");
async function menu() {
  await click("메뉴");
}
try {
  await page.goto("http://localhost:3000", {
    waitUntil: "domcontentloaded",
    timeout: 30000,
  });
  await btn("트래커").waitFor();
  await wait("공개 위치 없음");
  await checkFont(false);
  assert.equal(await btn("위치 공유").count(), 0);
  assert.equal(await page.locator(".mapcard").count(), 0);
  assert.equal(await btn("김용범 위치").count(), 0);
  assert.doesNotMatch(
    await page.locator("main").innerText(),
    /첫 위치|기다리고/,
  );
  await snap(1);
  assert.equal(await btn("프로필").count(), 0);
  await click("응원");
  await snap(4);
  const order = page.getByLabel("응원 정렬");
  assert.equal(await order.inputValue(), "latest");
  await order.selectOption("popular");
  assert.equal(await order.inputValue(), "popular");
  await order.selectOption("latest");
  await page.getByPlaceholder("응원 한마디 남기기").click();
  await page.getByPlaceholder("이름").fill("손님");
  await page.locator("textarea").fill("힘내세요");
  await snap(8);
  await keyboard(
    page.locator(".inline-composer textarea"),
    "응원 한마디 보내기",
  );
  await click("응원 한마디 보내기");
  const firstCheer = page.locator(".cheer-entry").first();
  await firstCheer.getByText("힘내세요", { exact: true }).waitFor();
  await page.getByPlaceholder("응원 한마디 남기기").fill("작성 중인 응원");
  const answerCheer = firstCheer
    .getByRole("button", { name: "댓글 달기" })
    .first();
  await answerCheer.click();
  const replyField = firstCheer.getByPlaceholder("답글 남기기");
  assert.equal(await page.locator(".inline-composer").count(), 1);
  assert(await replyField.evaluate((el) => document.activeElement === el));
  assert.equal(await firstCheer.getByPlaceholder("이름").inputValue(), "손님");
  await replyField.fill("응원합니다");
  await keyboard(page.locator(".inline-composer textarea"), "답글 보내기");
  await snap(9);
  await click("답글 취소");
  assert.equal(
    await page.getByPlaceholder("응원 한마디 남기기").inputValue(),
    "작성 중인 응원",
  );
  await answerCheer.click();
  assert.equal(await replyField.inputValue(), "응원합니다");
  await click("답글 취소");
  assert.equal(await page.locator(".shade, .sheet").count(), 0);
  // The keyboard can scroll the chosen row into view and hide the header.
  await page
    .locator(".scroll")
    .first()
    .evaluate((el) => (el.scrollTop = 0));
  await page.waitForFunction(
    () =>
      document.querySelector("main > header")?.getBoundingClientRect().top >= 0,
  );
  await menu();
  await click("건의사항");
  await page.locator("textarea").fill("테스트입니다");
  await snap(18);
  await keyboard(page.locator("textarea"), "보내기");
  await click("보내기");
  await click("로그인");
  await snap(13);
  assert.doesNotMatch(await page.locator("form").innerText(), /14일|기존 회원/);
  for (const width of [320, 360, 375, 390, 430, 460]) {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
    const signup = await btn("회원가입").boundingBox();
    const guest = await btn("비회원으로 계속").boundingBox();
    assert.equal(signup.y, guest.y);
    assert.equal(signup.width, guest.width);
    assert(guest.x > signup.x + signup.width);
    assert(guest.y + guest.height <= page.viewportSize().height);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await keyboard(page.locator('input[name="password"]'), "로그인");
  await click("회원가입");
  await input("nickname", name);
  await input("email", email);
  await input("password", "1");
  await input("confirm", "1");
  await snap(14);
  await keyboard(page.locator('input[name="confirm"]'), "가입하기");
  await click("가입하기");
  await btn("트래커").waitFor();
  await menu();
  await snap(16);
  assert.doesNotMatch(
    await page.locator("main").innerText(),
    /댓글과 응원|내 후원|내 순위|후원금/,
  );
  await back();
  await click("프로필");
  const bar = page.locator("nav");
  assert.equal((await bar.innerText()).trim(), "");
  assert.equal((await bar.boundingBox()).height, 48);
  assert.deepEqual(
    await bar
      .locator("button")
      .evaluateAll((buttons) =>
        buttons.map((b) => b.getAttribute("aria-label")),
      ),
    ["트래커", "게시물", "후원", "응원", "프로필"],
  );
  for (const [idx, icon] of [
    "map",
    "images",
    "won",
    "message-circle",
    "circle-user-round",
  ].entries())
    assert.equal(
      await bar
        .locator("button")
        .nth(idx)
        .locator(".lucide-" + icon)
        .count(),
      1,
    );
  assert.equal(await btn("프로필").getAttribute("aria-current"), "page");
  await snap("profile-tab");
  await click("트래커");
  await menu();
  // Simulate a member who joined before email registration.
  const stored = await ctx.storageState();
  const restored = await browser.newContext({ storageState: stored });
  const saved = (
    await (await restored.request.get("http://localhost:3000/api")).json()
  ).me;
  assert.equal(saved.email, email);
  assert.equal(saved.nickname, name);
  await restored.close();
  await db`update kyb.users set email_ciphertext=null,login=${name} where id=${saved.id}`;
  await page.reload();
  await menu();
  await checkFont(true);
  await click("로그인 이메일 등록");
  await input("email", email);
  await input("password", "1");
  await click("저장");
  await btn("내 프로필").waitFor();
  await click("설정");
  await snap(17);
  await page.getByText("로그인 이메일", { exact: true }).click();
  await input("password", "1");
  await click("저장");
  await wait("움직임 줄이기");
  await back();
  await click("내 프로필");
  await snap(19);
  await click("편집");
  await snap(15);
  await keyboard(page.locator('input[maxlength="60"]'), "저장");
  await click("저장");
  await click("댓글");
  await snap(20);
  await click("후원");
  await snap(21);
  await click("후원 등록");
  await page.locator('input[name="sender"]').waitFor();
  assert(await btn("후원 등록").isEnabled());
  await back();
  await click("내 순위");
  await snap(22);
  await back();
  await click("로그아웃");
  await menu();
  await click("로그인");
  await click("비밀번호 재설정");
  await input("email", email);
  await snap("forgot");
  await click("재설정 링크 받기");
  await wait("메일함을 확인해 주세요");
  const link = await readLink(email);
  await page.goto("about:blank");
  await page.goto(link);
  await wait("새 비밀번호 설정");
  assert.equal(new URL(page.url()).hash, "");
  await input("password", password);
  await input("confirm", password);
  await snap("reset");
  await click("비밀번호 변경");
  await wait("비밀번호 재설정");
  await click("비회원으로 계속");
  assert.equal(await page.evaluate(() => window.calls), 0);
  await db.begin(async (s) => {
    await s`delete from kyb.sessions where uid in(select id from kyb.users where role='owner')`;
    await s`update kyb.users set role='member' where role='owner'`;
    await s`update kyb.users set role='owner',nickname='김용범' where id=${saved.id}`;
    await s`update kyb.sharing set active=true,version=version+1`;
    await s`update kyb.points set hidden=true`;
  });
  await menu();
  await click("로그인");
  await input("email", email);
  await input("password", password);
  await click("로그인");
  await click("패스키로 계속");
  await menu();
  await snap(24);
  await click("걷기 기록 가져오기");
  const zip = new ZipWriter(new Uint8ArrayWriter(), { useWebWorkers: false });
  const gpx =
    '<gpx xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg>' +
    [0, 1, 2, 3]
      .map(
        (i) =>
          '<trkpt lat="' +
          (37.46 + i * 0.001) +
          '" lon="126.9521"><time>' +
          new Date(Date.now() - (30 - i) * 60000).toISOString() +
          "</time></trkpt>",
      )
      .join("") +
    "</trkseg></trk></gpx>";
  const older = gpx
    .replace(
      /<time>([^<]+)<\/time>/g,
      (_, time) =>
        "<time>" +
        new Date(Date.parse(time) - 1200000).toISOString() +
        "</time>",
    )
    .replace(
      /lat="([0-9.]+)"/g,
      (_, lat) => 'lat="' + (Number(lat) - 0.016) + '"',
    );
  await zip.add(
    "apple_health_export/workout-routes/morning.gpx",
    new TextReader(older),
  );
  await zip.add(
    "apple_health_export/export.xml",
    new TextReader("PRIVATE_DATA"),
  );
  await zip.add(
    "apple_health_export/workout-routes/route_2026-12-21.gpx",
    new TextReader(gpx),
  );
  await zip.add(
    "apple_health_export/workout-routes/other.gpx",
    new TextReader("<gpx/>"),
  );
  const zipBytes = Buffer.from(await zip.close());
  const outgoing = [];
  const collect = (r) => {
    if (r.method() === "POST") outgoing.push(r.postData() || "");
  };
  page.on("request", collect);
  const ownerPicker = page.locator("input[type=file]");
  await ownerPicker.setInputFiles(
    [gpx, older].map((xml, i) => ({
      name: i + ".gpx",
      mimeType: "application/gpx+xml",
      buffer: Buffer.from(xml),
    })),
  );
  await wait("선택한 걷기 기록 2개");
  await click("지도 전체 화면");
  await page.waitForFunction(
    () => document.querySelector(".map")?.clientHeight === innerHeight,
  );
  await snap("walk-wide");
  await click("전체 화면 닫기");
  await click("취소");
  await ownerPicker.setInputFiles({
    name: "export.zip",
    mimeType: "application/zip",
    buffer: zipBytes,
  });
  const routes = page.locator("select");
  await routes.selectOption({ label: "other.gpx" });
  await page.locator("main").getByRole("alert").waitFor();
  await routes.selectOption({ label: "route_2026-12-21.gpx" });
  await btn("경로 등록").waitFor();
  await wait("등록 전 확인");
  if (process.env.NEXT_PUBLIC_KAKAO_MAP_KEY)
    await page.locator(".preview .marker").waitFor();
  await page.getByRole("checkbox").check();
  await routes.selectOption({ label: "route_2026-12-21.gpx" });
  await page.getByText(/시간이 겹치는 기록/).waitFor();
  assert(await btn("경로 등록").isDisabled());
  await click("제외");
  await routes.selectOption({ label: "morning.gpx" });
  await wait("선택한 걷기 기록 2개");
  await snap("walk");
  const submitBox = await btn("경로 등록").boundingBox();
  assert(submitBox.y + submitBox.height <= 844);
  assert((await page.locator(".preview").boundingBox()).height >= 405);
  assert(await btn("경로 등록").isDisabled());
  assert(!outgoing.join("").includes("importWalk"));
  await page.getByRole("checkbox").check();
  await click("경로 등록");
  await btn("시간별 보기").waitFor();
  await page.getByText("추정 구간", { exact: true }).waitFor();
  await page.getByRole("status").waitFor({ state: "detached" });
  await snap("walk-published");
  const guest = await browser.newPage({
    viewport: { width: 320, height: 568 },
    isMobile: true,
    hasTouch: true,
  });
  await guest.goto("http://localhost:3000");
  await guest
    .getByText("추정 구간", { exact: true })
    .waitFor({ timeout: 8500 });
  assert.doesNotMatch(
    await guest.locator("main").innerText(),
    /GPX|ZIP|등록|파일|운동 기록|개 이어 보기/,
  );
  assert((await guest.locator(".map").boundingBox()).height >= 450);
  assert((await guest.locator(".journey-summary").boundingBox()).height < 85);
  assert.doesNotMatch(
    await guest.locator(".map").innerText(),
    /서울대 → 강릉|응원하기/,
  );
  assert((await guest.locator(".journey-summary").boundingBox()).y < 90);
  await guest.screenshot({ path: ".local/screen-walk-guest.png" });
  await guest.getByRole("button", { name: "지도 전체 화면" }).click();
  assert.equal((await guest.locator(".map").boundingBox()).height, 568);
  await guest.keyboard.press("Escape");
  await guest.locator(".journey-summary").waitFor();
  await guest.close();
  if (process.env.NEXT_PUBLIC_KAKAO_MAP_KEY) {
    await click("전체 경로");
    await click("김용범 위치");
  }
  await menu();
  await click("위치 기록 관리");
  const del = page.getByRole("button", { name: /걷기 기록 삭제/ });
  await del.nth(1).waitFor();
  await wait("공개");
  page.off("request", collect);
  assert.doesNotMatch(
    outgoing.join(""),
    /PRIVATE_DATA|<trkpt|export.zip|route_2026/,
  );
  const sent = JSON.parse(outgoing.find((v) => v.includes("importWalk")));
  assert.deepEqual(
    sent.walks.map((w) => w.length),
    [4, 4],
  );
  assert.notEqual(sent.walks[0][0][2], 126.9521);
  page.once("dialog", (d) => d.accept());
  await del.first().click();
  await del.nth(1).waitFor({ state: "detached" });
  page.once("dialog", (d) => d.accept());
  await del.click();
  await del.waitFor({ state: "detached" });
  await back();
  await click("현재 위치 보고");
  await cdp.send("Browser.setPermission", {
    permission: { name: "geolocation" },
    setting: "denied",
    origin: "http://localhost:3000",
    browserContextId: (await cdp.send("Target.getTargetInfo")).targetInfo
      .browserContextId,
  });
  await click("내 위치 확인");
  await page.getByText(/위치 권한을 확인/).waitFor();
  await ctx.grantPermissions(["geolocation"], {
    origin: "http://localhost:3000",
  });
  await click("내 위치 확인");
  await wait("다시 확인");
  if (process.env.NEXT_PUBLIC_KAKAO_MAP_KEY)
    await page.locator(".preview .marker").waitFor();
  await snap(32);
  await page.getByRole("checkbox").check();
  await click("위치 보고");
  await btn("트래커").waitFor();
  await click("응원");
  await page.getByPlaceholder("응원 한마디 남기기").click();
  await page.locator("textarea").fill("당시 위치 확인");
  await click("응원 한마디 보내기");
  await click("당시 위치");
  await page.locator(".pinpop").waitFor();
  await snap(10);
  await page.locator(".pinpop").click();
  await wait("현재 위치로");
  await page.waitForTimeout(900);
  if (process.env.NEXT_PUBLIC_KAKAO_MAP_KEY)
    await page.locator(".map .past").waitFor();
  await snap(11);
  await click("현재 위치로");
  await menu();
  for (const [s, n] of [
    ["방문 통계", 33],
    ["접속 기록", 34],
    ["받은 건의", 35],
  ]) {
    await click(s);
    await snap(n);
    if (n === 35) {
      await page.getByText("테스트입니다", { exact: true }).first().click();
      await snap(36);
      await click("확인 완료");
    }
    await back();
  }
  await click("새 게시물");
  const shapes = [
    [640, 360],
    [360, 480],
    [360, 640],
    [640, 480],
    [900, 300],
    [300, 900],
  ];
  const ratios = [16 / 9, 3 / 4, 9 / 16, 4 / 3, 16 / 9, 9 / 16];
  const fixtures = await Promise.all(
    shapes.map(async ([width, height], i) => ({
      name: "shape-" + i + ".png",
      mimeType: "image/png",
      buffer: await sharp({
        create: {
          width,
          height,
          channels: 3,
          background: [
            "#338574",
            "#458daf",
            "#7f83bf",
            "#b47e53",
            "#877859",
            "#32567e",
          ][i],
        },
      })
        .png()
        .toBuffer(),
    })),
  );
  await page.locator("input[type=file]").setInputFiles(fixtures);
  await page.locator("textarea").fill("여정 기록");
  const checkFrame = async (frame, ratio) => {
    const box = await frame.boundingBox();
    assert(
      box &&
        box.width > 10 &&
        box.height > 10 &&
        Math.abs(box.width / box.height - ratio) < 0.012,
      "expected " + ratio + ", measured " + JSON.stringify(box),
    );
  };
  await page.locator(".pick img").last().waitFor();
  await page.waitForFunction(() =>
    [...document.querySelectorAll(".pick img")].every(
      (img) => img.naturalWidth,
    ),
  );
  for (let i = 0; i < ratios.length; i++)
    await checkFrame(page.locator(".pick").nth(i), ratios[i]);
  await snap(7);
  await keyboard(page.locator("textarea"), "게시하기");
  await page.evaluate(() => performance.clearResourceTimings());
  await click("게시하기");
  await wait("여정 기록");
  const strip = page.locator(".photos").first();
  await strip.waitFor();
  // In an untouched carousel each original should finish before its neighbor
  // starts. Thumbnail previews have separate URLs.
  await strip.locator("img[src]").nth(5).waitFor();
  await strip
    .locator("img")
    .last()
    .evaluate((img) => img.decode());
  const timings = await strip.locator("img").evaluateAll((images) =>
    images.map((img) => {
      const { startTime, responseEnd } = performance.getEntriesByName(
        img.src,
      )[0];
      return { startTime, responseEnd };
    }),
  );
  for (let i = 1; i < timings.length; i++)
    assert(timings[i].startTime >= timings[i - 1].responseEnd);
  for (const i of [0, 1, 2, 3, 4, 5, 0]) {
    await strip.evaluate((el, n) => {
      el.scrollLeft = n * el.clientWidth;
    }, i);
    await page.waitForFunction(
      (label) => document.querySelector(".count")?.innerText.trim() === label,
      i + 1 + " / 6",
    );
    const img = strip.locator("img").nth(i);
    await img.evaluate((el) => el.decode());
    await page.waitForTimeout(100);
    await checkFrame(strip, ratios[i]);
    await checkFrame(img, ratios[i]);
    const size = await img.evaluate((el) => [
      el.naturalWidth,
      el.naturalHeight,
    ]);
    assert.deepEqual(size, shapes[i]);
    if (i === 2) await snap("portrait");
  }
  console.log(
    "Original and capped photo ratios verified in preview and carousel",
  );
  await snap(2);
  // Horizontal photo scrolling never hides the header.
  assert.equal(await page.locator("main[data-header-hidden]").count(), 0);
  const panel = page.locator("main > .screen .scroll").first();
  await panel.evaluate((el) => (el.scrollTop = 220));
  await page.waitForFunction(
    () =>
      document.querySelector("main>header").getBoundingClientRect().bottom <= 0,
  );
  assert.equal((await bar.boundingBox()).height, 48);
  await snap("posts-scroll");
  await panel.evaluate((el) => (el.scrollTop -= 28));
  await page.waitForFunction(
    () =>
      document.querySelector("main>header").getBoundingClientRect().top >= 0,
  );
  assert((await panel.evaluate((el) => el.scrollTop)) > 60);
  await panel.evaluate((el) => (el.scrollTop = 0));
  await click("격자");
  await page
    .locator(".gallery img")
    .first()
    .evaluate((el) => el.decode());
  await snap(5);
  await checkFrame(page.locator(".gallery button").first(), 16 / 9);
  await page.locator(".gallery button").first().click();
  // A separate visitor leaves the comment. The post author answers below.
  const reader = await browser.newPage({
    viewport: { width: 320, height: 680 },
    isMobile: true,
    hasTouch: true,
  });
  reader.setDefaultTimeout(15000);
  await reader.goto("http://localhost:3000");
  await reader.getByRole("button", { name: "게시물", exact: true }).click();
  const firstPost = reader.locator(".post").first();
  const openComments = firstPost.getByRole("button", { name: "댓글 0개 보기" });
  await openComments.waitFor();
  assert.doesNotMatch(await firstPost.innerText(), /모두 보기/);
  assert.equal(await openComments.locator(".lucide-message-circle").count(), 1);
  await openComments.click();
  await reader.getByPlaceholder("이름").fill("방문객");
  await reader.getByPlaceholder("댓글 남기기").fill("게시글에 댓글");
  await reader.getByRole("button", { name: "댓글 보내기" }).click();
  await reader.getByText("게시글에 댓글", { exact: true }).waitFor();
  assert.equal(
    await reader.locator(".post,.behind,.source,.sheet,.shade").count(),
    0,
  );
  const commentRow = reader.locator(".entry").first();
  const replyButton = commentRow.getByRole("button", { name: "답글 달기" });
  const replyBox = await replyButton.boundingBox();
  const likeBox = await commentRow
    .getByRole("button", { name: "좋아요" })
    .boundingBox();
  assert(
    replyBox.x > 180 && replyBox.x < likeBox.x && replyBox.y === likeBox.y,
  );
  assert.equal(await replyButton.innerText(), "");
  assert((await commentRow.boundingBox()).height < 90);
  await reader.getByRole("button", { name: "뒤로", exact: true }).click();
  await reader.getByRole("button", { name: "응원", exact: true }).click();
  const cheer = reader.locator(".cheer-entry").first();
  const source = cheer.getByRole("button", {
    name: "원본 게시글 보기 여정 기록",
  });
  await source.waitFor();
  await source.locator("img").evaluate((el) => el.decode());
  assert(
    await source.evaluate((el) => {
      const time = el.previousElementSibling;
      return (
        time.tagName === "SMALL" &&
        time.getBoundingClientRect().right < el.getBoundingClientRect().left &&
        el.getBoundingClientRect().right <= innerWidth
      );
    }),
  );
  const bubble = await cheer
    .getByRole("button", { name: "답글 달기" })
    .boundingBox();
  const like = cheer.getByRole("button", { name: "좋아요" });
  const heart = await like.boundingBox();
  assert(bubble.x > 180 && bubble.x < heart.x && bubble.y === heart.y);
  assert((await cheer.boundingBox()).height < 90);
  await like.click();
  await cheer.locator('[aria-pressed="true"]').waitFor();
  await reader.screenshot({ path: ".local/screen-compact-cheer.png" });
  await source.click();
  await reader
    .locator(".post-body p")
    .filter({ hasText: "여정 기록" })
    .first()
    .waitFor();
  await reader.close();
  await back();
  await page.locator(".gallery button").first().click();
  assert.doesNotMatch(
    await page.locator(".post").first().innerText(),
    /모두 보기/,
  );
  await click("댓글 1개 보기");
  await wait("게시글에 댓글");
  assert.equal(await page.locator(".source").count(), 0);
  await click("답글 달기");
  await wait("방문객 님에게 답글");
  assert.equal(await page.locator(".entry .entry-reply").count(), 1);
  assert.equal(await page.getByPlaceholder("댓글 남기기").count(), 0);
  await page.getByPlaceholder("답글 남기기").fill("댓글에 답글");
  await keyboard(page.locator(".inline-composer textarea"), "답글 보내기");
  await click("답글 보내기");
  await wait("댓글에 답글");
  assert.equal(await page.locator(".sheet,.shade,.source").count(), 0);
  assert.equal(await page.getByPlaceholder("댓글 남기기").inputValue(), "");
  await page
    .locator(".nested-replies")
    .getByRole("button", { name: "답글 달기" })
    .click();
  const nestedField = page.locator(".nested-replies .entry-reply textarea");
  await nestedField.fill("두 번째 답글 초안");
  await page
    .locator(".entry")
    .first()
    .getByRole("button", { name: "답글 달기" })
    .first()
    .click();
  assert.equal(await page.getByPlaceholder("답글 남기기").inputValue(), "");
  assert.equal(await page.locator(".entry-reply").count(), 1);
  await page
    .locator(".nested-replies")
    .getByRole("button", { name: "답글 달기" })
    .click();
  assert.equal(await nestedField.inputValue(), "두 번째 답글 초안");
  await click("답글 취소");
  await page.getByRole("status").waitFor({ state: "detached" });
  await snap(6);
  await back();
  await back();
  await click("후원");
  await snap(3);
  await click("후원글");
  await snap(12);
  await menu();
  await click("후원 관리");
  await snap(28);
  await click("계좌와 후원 내역");
  await snap(30);
  await click("직접 추가");
  await snap(31);
  await keyboard(page.locator('input[name="amount"]'), "입금 기록");
  await back();
  await back();
  await back();
  await back();
  if (await btn("순위").count()) await click("순위");
  await click("후원 등록하기");
  await input("sender", "테스트 후원자");
  await input("amount", "30000");
  await input("map_message", "한 걸음씩 강릉까지! 🐢");
  await page.getByRole("checkbox").check();
  await snap(25);
  await keyboard(page.locator('input[name="sender"]'), "후원 등록");
  await click("후원 등록");
  await wait("검토 대기");
  await snap(26);
  await page.locator("nav .pending-badge").waitFor();
  await click("트래커");
  await page.locator(".pending-banner button").first().click();
  await page
    .locator(".pending-list")
    .getByText("테스트 후원자", { exact: true })
    .click();
  await snap(29);
  page.once("dialog", (d) => d.accept("입금자명 확인"));
  await click("수정 요청");
  await page
    .locator(".pending-list")
    .getByText("테스트 후원자", { exact: true })
    .waitFor({ state: "detached" });
  await click("내 후원");
  await page.getByText("입금자명 확인").click();
  await snap(27);
  await click("수정 후 다시 요청");
  await input("sender", "테스트");
  await page.getByRole("checkbox").check();
  await click("후원 등록");
  await wait("검토 대기");
  await back();
  await menu();
  await click("후원 관리");
  await page.locator("button.line").first().click();
  await wait("한 걸음씩 강릉까지! 🐢");
  assert.equal(await page.locator('input[name="ref"]').count(), 0);
  await click("승인");
  await back();
  await back();
  await click("내 후원");
  await click("후원글 쓰기");
  await snap(23);
  await page.locator("textarea").fill("강릉까지 힘내세요");
  await page.getByRole("switch").click();
  await click("저장");
  await wait("저장했습니다");
  await page.setViewportSize({ width: 320, height: 680 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await back();
  for (const t of ["응원", "후원", "게시물", "트래커"]) {
    await click(t);
    if (t === "트래커") {
      await page
        .locator(".donation-bubble")
        .first()
        .getByText("한 걸음씩 강릉까지! 🐢")
        .waitFor();
      await page.locator(".recent-donor .avatar").waitFor();
      assert.equal(await page.locator(".donation-bubble").count(), 1);
      assert.equal(await page.locator(".donation-bubble button").count(), 0);
      assert.equal(
        await page.getByText("최근 후원", { exact: true }).count(),
        0,
      );
      assert.equal(await page.locator(".marker .donation-bubble").count(), 0);
      const canvas = page.locator(".map-canvas");
      const beforeToggle = await canvas.boundingBox();
      await click("후원 응원 접기");
      assert.equal(await page.locator(".recent-donor").count(), 0);
      assert.deepEqual(await canvas.boundingBox(), beforeToggle);
      await click("후원 응원 펼치기");
      assert.deepEqual(await canvas.boundingBox(), beforeToggle);
    }
    await snap("small-" + t);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await menu();
  await click("경로 테스트");
  await click("테스트 위치 추가");
  await page.getByLabel("위도").fill("37.48");
  await click("테스트 위치 추가");
  await wait("연결");
  await page.getByLabel("위도").fill("37.464");
  await click("테스트 위치 추가");
  await snap("demo");
  await page
    .getByRole("button", { name: /위치 삭제/ })
    .nth(1)
    .click();
  await wait("연결");
  await page.getByLabel("이전 지점과의 간격").selectOption("120");
  await page.getByLabel("위도").fill("37.54");
  await page.getByText(/이전 지점과 연결됩니다/).waitFor();
  await click("테스트 위치 추가");
  assert.equal(await page.getByText("연결", { exact: true }).count(), 2);
  await click("저장한 경로");
  page.once("dialog", (d) => d.accept("두 시간 걷기"));
  await page.getByRole("button", { name: /직접 입력 .*이름 변경/ }).click();
  await click("두 시간 걷기 열기");
  await click("새 경로");
  assert.equal(
    await page.getByRole("button", { name: /위치 삭제/ }).count(),
    0,
  );
  await click("테스트 위치 추가");
  await back();
  await click("위치 기록 관리");
  await wait("공개");
  assert.equal(
    await page.getByRole("button", { name: /위치 삭제/ }).count(),
    1,
  );
  await snap("history");
  await db`insert into kyb.points(id,uid,consent,segment,observed,at,visible,lat,lng,meters)
   select gen_random_uuid(),uid,consent,segment,observed-interval '5 minutes',at-interval '5 minutes',visible-interval '5 minutes',lat+0.003,lng,0 from kyb.points where not hidden`;
  await page.reload();
  await click("시간별 보기");
  await page.getByRole("slider").press("Home");
  await page.getByRole("slider").press("ArrowRight");
  await page.getByText(/추정 위치/).waitFor();
  await snap("timeline");
  await click("최근 위치로");
  await menu();
  await click("위치 기록 관리");
  page.once("dialog", (d) => d.accept());
  await page
    .getByRole("button", { name: /위치 삭제/ })
    .first()
    .click();
  await wait("위치를 삭제하고 경로를 갱신했습니다");
  assert.equal(
    await page.getByRole("button", { name: /위치 삭제/ }).count(),
    1,
  );
  // Exercise the real admin UI without owner privileges.
  await db`update kyb.users set role='admin' where id=${saved.id}`;
  await page.reload();
  await menu();
  assert.equal(await btn("걷기 기록 가져오기").count(), 0);
  await click("경로 테스트");
  await click("저장한 경로");
  await click("두 시간 걷기 열기");
  assert.equal(await page.getByLabel("이전 지점과의 간격").inputValue(), "120");
  assert.equal(
    await page.getByRole("button", { name: /위치 삭제/ }).count(),
    3,
  );
  outgoing.length = 0;
  page.on("request", collect);
  await click("GPX 테스트");
  const savedGPXs = () =>
    page.evaluate(
      () =>
        Object.keys(localStorage).filter(
          (k) =>
            k.startsWith("kyb:route-test:") &&
            JSON.parse(localStorage.getItem(k)).kind === "GPX 테스트",
        ).length,
    );
  await click("예제 GPX 열기");
  await wait("등록 전 확인");
  assert.equal(await savedGPXs(), 0);
  await click("취소");
  assert.equal(await savedGPXs(), 0);
  await click("예제 GPX 열기");
  await click("경로 등록");
  await wait("등록한 경로");
  assert.equal(await savedGPXs(), 1);
  await page.getByText(/위치 6개/).waitFor();
  const preview = page.locator(".gpx-view .preview");
  await preview.waitFor();
  await snap("gpx-test");
  await click("전체 경로");
  await snap("gpx-map");
  await click("최신 위치");
  const pick = page.locator("input[type=file]");
  const file = async (xml) =>
    pick.setInputFiles({
      name: "android.gpx",
      mimeType: "application/octet-stream",
      buffer: Buffer.from(xml),
    });
  await file(gpx.replace(/<time>.*?<\/time>/g, ""));
  await page.locator("main").getByRole("alert").waitFor();
  await file(gpx.replace(/Z<\/time>/g, "+0000</time>"));
  await click("경로 등록");
  await wait("등록한 경로");
  await page.getByText(/위치 4개/).waitFor();
  await pick.setInputFiles({
    name: "workout.zip",
    mimeType: "application/zip",
    buffer: zipBytes,
  });
  await page.locator("select").selectOption({ label: "route_2026-12-21.gpx" });
  await click("경로 등록");
  await wait("등록한 경로");
  await preview.waitFor();
  assert.equal(await btn("경로 등록").count(), 0);
  assert.equal(await page.getByRole("checkbox").count(), 0);
  page.off("request", collect);
  assert.deepEqual(outgoing, []);
  await click("직접 입력");
  await click("GPX 테스트");
  await page.getByText(/위치 4개/).waitFor();
  await click("저장한 경로");
  // The same track imported from a standalone GPX and an Apple ZIP is one test.
  assert.equal(
    await page.getByRole("button", { name: /GPX .*열기/ }).count(),
    2,
  );
  page.once("dialog", (d) => d.accept("안드로이드 산책"));
  await page
    .getByRole("button", { name: /GPX .*이름 변경/ })
    .first()
    .click();
  await snap("saved-routes");
  const storage = await page.evaluate(() =>
    Object.keys(localStorage)
      .filter((k) => k.startsWith("kyb:route-test:"))
      .map((k) => localStorage.getItem(k))
      .join(""),
  );
  assert.doesNotMatch(storage, /PRIVATE_DATA|<trkpt|android.gpx|route_2026/);
  await back();
  await click("경로 테스트");
  await click("저장한 경로");
  await click("안드로이드 산책 열기");
  await preview.waitFor();
  await page.getByText(/위치 4개/).waitFor();
  await click("저장한 경로");
  page.once("dialog", (d) => d.accept());
  await click("안드로이드 산책 삭제");
  await back();
  await click("경로 테스트");
  await click("저장한 경로");
  assert.equal(await btn("안드로이드 산책 열기").count(), 0);
  await click("GPX 테스트");
  // Import two files in reverse order, covering a gap of about 25 minutes.
  const workout = (ago, lat) => ({
    name: "test-" + ago + ".gpx",
    mimeType: "application/gpx+xml",
    buffer: Buffer.from(
      "<gpx><trk><trkseg>" +
        [0, 1, 2]
          .map(
            (i) =>
              '<trkpt lat="' +
              (lat + i * 0.001) +
              '" lon="126.9521"><time>' +
              new Date(Date.now() - (ago - i) * 60000).toISOString() +
              "</time></trkpt>",
          )
          .join("") +
        "</trkseg></trk></gpx>",
    ),
  });
  await page.evaluate(() => {
    const maps = window.kakao?.maps;
    if (!maps?.Map) return;
    maps.Map = new Proxy(maps.Map, {
      construct(target, args) {
        window.testMap = new target(...args);
        return window.testMap;
      },
    });
  });
  await pick.setInputFiles([workout(10, 37.48), workout(37, 37.46)]);
  await wait("등록 전 확인");
  await snap("gpx-review");
  assert.equal(await savedGPXs(), 1);
  if (await page.evaluate(() => window.testMap?.getLevel()))
    assert(await page.evaluate(() => window.testMap.getLevel() > 4));
  await click("경로 등록");
  await wait("GPX 2개 이어 보기");
  assert.equal(await savedGPXs(), 3);
  await page.getByText(/주황색 점선/).waitFor();
  await wait("위치 6개");
  const zoom = () => page.evaluate(() => window.testMap?.getLevel());
  const center = () =>
    page.evaluate(() => window.testMap?.getCenter().getLat());
  await snap("joined-gpx");
  if (await zoom()) {
    assert.equal(await zoom(), 4);
    assert(Math.abs((await center()) - 37.482) < 0.0006);
    await click("전체 경로");
    await page.waitForFunction(() => window.testMap.getLevel() > 4);
    await snap("joined-all");
    await click("최신 위치");
    await page.waitForFunction(() => window.testMap.getLevel() === 4);
    assert(Math.abs((await center()) - 37.482) < 0.0006);
    console.log("Kakao map zoom and latest GPX center verified");
  }
  await click("저장한 경로");
  assert.equal(await page.getByRole("checkbox", { checked: true }).count(), 2);
  await click("GPX 2개 이어 보기");
  await page.getByText(/주황색 점선/).waitFor();
  await db`update kyb.users set role='owner' where id=${saved.id}`;
  await testAutoShare(page, ctx, db);
  assert.deepEqual(errors, []);
  console.log("OK");
} catch (e) {
  console.error(e.message.slice(0, 450), errors);
  console.log(
    (await page.locator("main").innerText())
      .replaceAll(password, "")
      .slice(0, 300),
  );
  process.exitCode = 1;
} finally {
  await db.end();
  await browser.close();
}
