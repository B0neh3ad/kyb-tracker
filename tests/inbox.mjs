import fs from "node:fs/promises";
import { createHmac } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";

export async function readLink(to, previous = "") {
  const key = createHmac("sha256", process.env.APP_SECRET)
    .update(to)
    .digest("hex");
  const file = ".local/mail-" + key + ".json";
  for (let i = 0; i < 80; i++) {
    const payload = await fs.readFile(file, "utf8").catch(() => "");
    if (payload) {
      const message = JSON.parse(payload);
      const link = message.text.match(
        /http:\/\/localhost:3000\/#reset=[a-zA-Z0-9_-]{43}/,
      )?.[0];
      if (message.to[0].address === to && link && link !== previous)
        return link;
    }
    await delay(100);
  }
  throw Error("테스트 수신함에 새 링크가 없습니다");
}
