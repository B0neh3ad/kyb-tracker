import { createTransport } from "nodemailer";
import { writeFile } from "node:fs/promises";
import { check, local, digest } from "./db";

export function requireSender() {
  check(
    local() || (process.env.SMTP_USER && process.env.SMTP_PASS),
    "이메일 발송 설정이 필요합니다. 관리자에게 문의해 주세요.",
    503,
  );
}
export async function sendReset(to: string, code: string) {
  const dev = local();
  const base = dev ? "http://localhost:3000" : "https://kybtracker.vercel.app";
  const url = base + "/#reset=" + code;
  const msg = {
    from: {
      name: "김용범 트래커",
      address: dev
        ? "noreply@example.test"
        : process.env.SMTP_FROM || process.env.SMTP_USER!,
    },
    to,
    subject: "김용범 트래커 비밀번호 재설정",
    text: [
      "아래 링크를 열어 새 비밀번호를 설정해 주세요.",
      url,
      "링크는 15분 동안 한 번만 사용할 수 있습니다. 다시 요청하면 이전 링크는 만료됩니다.",
      "직접 요청하지 않았다면 이 메일을 무시하세요.",
    ].join("\n\n"),
  };
  if (dev) {
    const inbox = createTransport({ jsonTransport: true });
    const { message } = await inbox.sendMail(msg);
    await writeFile(".local/mail-" + digest(to) + ".json", message, {
      mode: 0o600,
    });
    return;
  }
  const port = Number(process.env.SMTP_PORT || 465);
  const transport = createTransport({
    host: process.env.SMTP_HOST || "smtp.gmail.com",
    port,
    secure: port === 465,
    requireTLS: true,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 12000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  await transport.sendMail(msg);
}
