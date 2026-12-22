import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 320, height: 680 },
    isMobile: true,
    hasTouch: true,
    permissions: ["clipboard-read", "clipboard-write"],
  });
  page.setDefaultTimeout(8000);
  const button = (name) =>
    page.getByRole("button", { name, exact: true }).first();
  await page.goto("http://localhost:3000");
  await button("후원").click();
  const account = button("계좌 복사");
  await account.waitFor();
  assert.equal(await account.innerText(), "신한 123-456-789012");
  await page.getByText("예금주명 : 테스트", { exact: true }).waitFor();
  assert(
    await account
      .locator("span")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  );
  await account.click();
  assert.equal(
    await page.evaluate(() => navigator.clipboard.readText()),
    "123-456-789012",
  );
  const add = button("후원 등록하기");
  const box = await add.boundingBox();
  assert.equal(box.width, box.height);
  assert(
    box.x > 220 &&
      box.y + box.height < (await page.locator("nav").boundingBox()).y,
  );
  await page.screenshot({ path: ".local/screen-guest-support.png" });
  await page
    .locator(".scroll")
    .first()
    .evaluate((el) => (el.scrollTop = 240));
  assert.deepEqual(await add.boundingBox(), box);
  await add.click();
  await page.locator('input[name="sender"]').fill("비회원테스트");
  await page.locator('input[name="amount"]').fill("35700");
  const mode = page.locator("select");
  assert.equal(await mode.inputValue(), "anonymous");
  await mode.selectOption("named");
  await page.locator('input[name="guest_name"]').fill("테스트닉네임");
  await page.locator('input[name="map_message"]').fill("비회원도 응원해요!");
  await page.getByRole("checkbox").check();
  await button("후원 등록").click();
  await page.getByText("검토 대기", { exact: true }).waitFor();
  await page.reload();
  await button("후원").click();
  await button("내 후원").click();
  await page.getByText("35,700원", { exact: true }).waitFor();
  await page.getByText("비회원도 응원해요!", { exact: true }).waitFor();
  await button("수정 또는 신청 취소").click();
  page.once("dialog", (dialog) => dialog.accept());
  await button("신청 취소").click();
  await page.getByText("아직 신청한 후원이 없어요").waitFor();
  console.log(
    "Guest donation, account copy, floating button, status and cancellation verified",
  );
} finally {
  await browser.close();
}
