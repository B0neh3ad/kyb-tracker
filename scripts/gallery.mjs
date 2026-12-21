import { writeFileSync, existsSync } from "node:fs";
const titles =
  "트래커|게시물|후원|응원|사진 모아보기|게시물 댓글|게시물 작성|응원 쓰기|답글|위치 팝업|댓글을 남겼을 때|공개 후원글|로그인|회원가입|프로필 편집|회원 메뉴|설정|건의사항|내 응원|내 댓글|내 후원|내 순위|후원글 쓰기|관리자 메뉴|후원 등록|검토 대기|수정 요청|후원 검토 목록|입금 확인과 승인|계좌와 후원 내역|후원 직접 추가|위치 보고|방문 통계|접속 기록|건의함|건의 상세".split(
    "|",
  );
const sections = titles.map((s, i) => {
  const file = "screen-" + (i + 1) + ".png";
  if (!existsSync(".local/" + file)) throw Error(file);
  return `<figure><figcaption>${String(i + 1).padStart(2, "0")}　${s}</figcaption><a href="${file}"><img loading="lazy" src="${file}" alt="${s}"></a></figure>`;
});
for (const [id, label] of [
  ["posts-scroll", "스크롤 중인 게시물"],
  ["portrait", "세로 사진"],
  ["forgot", "재설정 링크 요청"],
  ["reset", "새 비밀번호 설정"],
  ["profile-tab", "프로필 탭"],
  ["walk", "걷기 기록 가져오기"],
  ["walk-wide", "등록 전 전체 화면"],
  ["walk-guest", "소형 화면 방문자 지도"],
  ["walk-published", "등록 직후 공개 지도"],
  ["gpx-review", "GPX 등록 전 확인"],
  ["history", "위치 기록 관리"],
  ["timeline", "시간별 보기"],
  ["demo", "관리자 경로 테스트"],
  ["gpx-test", "비공개 GPX 테스트"],
  ["gpx-map", "GPX 지도 확인"],
  ["joined-gpx", "GPX 최신 위치"],
  ["joined-all", "GPX 전체 경로"],
  ["saved-routes", "저장한 테스트 경로"],
]) {
  const file = "screen-" + id + ".png";
  sections.push(
    `<figure><figcaption>${label}</figcaption><a href="${file}"><img loading="lazy" src="${file}" alt="${label}"></a></figure>`,
  );
}
writeFileSync(
  ".local/screens.html",
  `<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>김용범 트래커 화면 검증</title><style>body{margin:4vw;background:#e9eee9;font:16px system-ui;color:#133d34}main{display:grid;gap:28px;grid-template-columns:repeat(auto-fit,minmax(min(300px,100%),1fr))}figure{margin:0}figcaption{font-weight:bold;margin:12px 0}img{width:100%;border-radius:22px;box-shadow:0 4px 12px #133d3415}</style><h1>김용범 트래커</h1><p>모바일 Chromium 390 × 844　테스트 데이터와 가상 위치를 사용했습니다.</p><main>${sections.join("")}</main></html>`,
);
