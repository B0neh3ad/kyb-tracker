import "pretendard/dist/web/variable/pretendardvariable.css";
import "./style.css";
export const metadata = {
  title: "김용범 트래커",
  description: "서울대 → 동해 국토중장정",
  icons: { icon: "/turtle.svg" },
};
export const viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
