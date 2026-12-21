import { chromium } from "@playwright/test";
const browser = await chromium.launch();
const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
p.on("response", (r) => {
  if (r.url().includes("sdk.js") || r.status() > 399)
    console.log("SDK", r.status());
});
p.on("requestfailed", (r) =>
  console.log(new URL(r.url()).host, r.failure()?.errorText),
);
p.on("console", (m) => {
  if (m.text().includes("Content Security Policy"))
    console.log(
      m
        .text()
        .replace(/appkey=[^& ]+/g, "[redacted]")
        .slice(0, 200),
    );
});
p.on("pageerror", (e) => console.log(e.name));
await p.goto("http://localhost:3000");
await p.waitForTimeout(4000);
console.log(
  await p.locator("body").innerText(),
  await p.locator(".map img").count(),
);
await p.screenshot({ path: "/tmp/tracker.png" });
await browser.close();
