import type { NextConfig } from "next";
const dev = process.env.NODE_ENV === "development";
const kakao =
  "https://*.kakao.com https://*.daumcdn.net https://*.kakaocdn.net" +
  (dev ? " http://*.kakaocdn.net http://*.daumcdn.net http://*.kakao.com" : "");
const policy = [
  "default-src 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "script-src 'self' 'unsafe-inline' " + (dev ? "'unsafe-eval' " : "") + kakao,
  "style-src 'self' 'unsafe-inline' " + kakao,
  "img-src 'self' data: blob: " + kakao,
  "connect-src 'self' " + kakao,
  ...(dev ? [] : ["upgrade-insecure-requests"]),
];
const config: NextConfig = {
  devIndicators: false,
  outputFileTracingIncludes: { "/*": ["./lib/supabase-ca.crt"] },
  serverExternalPackages: ["@node-rs/argon2", "sharp"],
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Permissions-Policy",
            value: "geolocation=(self), camera=(), microphone=()",
          },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Content-Security-Policy", value: policy.join("; ") },
        ],
      },
    ];
  },
};
export default config;
