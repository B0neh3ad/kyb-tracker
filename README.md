# 김용범 트래커

서울대에서 동해까지의 국토중장정 기록 서비스. Next.js App Router, TypeScript, Tailwind CSS, Drizzle, PostgreSQL, 카카오맵을 사용한다. 화면 기준은 [36개 시안](design/KYB-Tracker-screens.pdf)과 [인수인계](design/HANDOFF.md)다.

## 로컬 실행

Node.js 24에서 검증했다. 최초 실행 시 `npm ci`와 `npx playwright install chromium`을 실행한다. 카카오맵 SDK를 보려면 `.env.local`에 `NEXT_PUBLIC_KAKAO_MAP_KEY`를 설정하고 등록된 `http://localhost:3000`을 사용한다.

1. `npm run db`로 테스트용 PostgreSQL을 루프백 포트 55438에 띄운다. 첫 실행에서 `.local` 아래에 전용 DB와 키를 생성하고 초기 SQL을 적용한다.
2. 다른 터미널에서 `npm run local`을 실행한다. 개발 중에는 `.local/env`와 `.local` 사진 저장소를 사용한다.
3. 통합 검증은 개발 서버를 종료하고 DB를 띄운 상태에서 `npm run build && npm test`로 실행한다. 테스트 서버는 포트 3000을 사용한 뒤 종료된다. 테스트 중 로컬 계정 권한과 경로가 바뀌므로 전용 DB만 사용한다.
4. [화면 모음](.local/screens.html)은 테스트 후 같은 컴퓨터에서 열 수 있다. 사진과 가상 좌표, 금액, 사용자는 테스트용이다. 테스트 결과는 Git과 배포에서 제외한다.

시계 단위 테스트는 날짜와 무관하다. 실제 보고를 생성하는 통합 검증은 서버 시계가 2026년 12월 21~30일 KST인 경우를 전제로 한다. 보고 시각을 앞당기는 테스트는 로컬 SQL에서만 수행한다. 운영 API는 브라우저가 지정한 공개 시각을 받지 않는다.

## 코드 위치

| 파일 | 역할 |
|---|---|
| app/page.tsx, app/ui.tsx, app/style.css | 탭, 메뉴 전환, 공통 화면과 통신 |
| app/account.tsx, lib/auth.ts | 회원가입, 로그인, 일회용 복구 코드, 관리자 패스키, 프로필 |
| app/map.tsx, lib/trip.ts, lib/location.ts | KST 일정, 격자, 지연 공개, 중단, 긴급 숨김, 지도와 거리 |
| app/social.tsx, lib/content.ts, lib/media.ts | 게시물, 응원, 댓글, 당시 위치, WebP 처리 |
| app/support.tsx, lib/donation.ts | 계좌, 입금 신청, 연결 승인, 원장, 공개 순위와 이력 |
| app/operations.tsx, lib/operations.ts | 건의, 확인 처리, 탭 방문 기록과 통계 |
| app/api/route.ts, lib/db.ts | 서버 세션, CSRF, 요청 제한과 트랜잭션 |
| app/api/cleanup/route.ts | 매일 만료 자료 정리. CRON_SECRET으로 인증 |
| supabase/migrations | 비공개 kyb 스키마와 권한 설정 |

## 운영 준비

운영 배포와 유료 전환은 각각 별도 승인이 필요하다. 기존 프로젝트 `kyb`는 대상에서 제외한다.

- Vercel 계정 `jm020827`, 팀 `jm020827s-projects`, 프로젝트 `kyb-tracker`, Hobby, Next.js, 서울 icn1을 사용한다. GitHub 저장소는 `jm020827/kyb-tracker`의 main이다. Git 연결은 배포가 시작될 수 있어 승인 뒤에 한다.
- 기존 `supabase-beige-globe`의 운영 환경 연결만 사용한다. DB, Storage, 앱 비밀 키는 미리보기나 브라우저에 넣지 않는다. 서버의 `POSTGRES_URL`은 트랜잭션 풀러 6543을 사용하며 준비된 문을 끄고 Supabase의 [공개 CA](https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt)로 TLS를 검증한다.
- 운영 승인 후 Supabase 관리 연결로 `supabase/migrations/20261221055839_tracker.sql`을 트랜잭션 하나로 적용한다. 기존 데이터 이력과 중복 여부를 먼저 확인한다. `anon`과 `authenticated`가 kyb 스키마와 테이블에 접근할 수 없는지 확인한다. Supabase Auth의 별도 신규 가입은 비활성화한다.
- `SUPABASE_URL`과 `SUPABASE_SERVICE_ROLE_KEY`를 안전하게 주입한 관리 환경에서 `node scripts/operator.mjs storage`로 비공개 kyb-media 버킷을 준비한다. 익명 조회와 쓰기 거부를 확인한다. 서버는 축소된 JPEG를 받아 Sharp로 다시 인코딩하며 원본을 보관하지 않는다.
- `APP_SECRET`은 세션과 복구 코드 해시, 계좌와 입금자명 암호화에 쓰인다. 별도 암호화 키 이관 없이 바꾸면 기존 암호문을 복원할 수 없다. 실제 계좌 공개 전 복구 가능한 키 관리와 백업 체계를 준비한다. `CRON_SECRET`은 매일 실행되는 정리 작업에 사용한다.
- 회원이 직접 가입한 다음 설정의 ‘내 계정 ID’를 본인 확인된 경로로 받는다. 이름이나 가입 순서로 권한을 주지 않는다. 별도 관리 연결 `POSTGRES_URL_NON_POOLING`을 사용해 `node scripts/operator.mjs role <UUID> owner` 또는 `node scripts/operator.mjs role <UUID> admin`을 실행한다. 기존 세션과 패스키가 폐기된다. 재로그인과 패스키 등록을 본인 기기에서 확인한다. `member`로 변경하면 관리 권한이 해제된다.
- 운영 URL의 카카오 도메인과 지도 로딩, 실기기 위치 권한 거부 및 허용, 동의와 공개 지연, 공유 중단, 긴급 숨김을 검증한 뒤 링크를 공유한다. 초기에 운영 계좌와 후원 기능은 닫혀 있다. 예금주 동의와 Hobby 이용 범위 검토 후 `DONATIONS=1`로 활성화한다.
- `STOP_REPORTS=1`은 신규 보고를 차단한다. 공유 중단은 대기분까지 취소하고 긴급 숨김은 이미 공개된 경로와 핀도 숨긴다. `STOP_DONATIONS=1`로 원장 변경을 중지할 수 있다. 환경 변수 변경 시 배포 반영 여부를 확인한다.

## 검증 범위와 남은 점

2026년 12월 21일 로컬 PostgreSQL과 모바일 Chromium에서 회원가입, 복구 코드 재사용 거부, 가상 패스키 등록, 권한 분리, 위치 거부와 재시도, 대기분 취소, 경로 구간 분리, 당시 핀 유지와 철회, 사진 업로드, 응원, 답글, 중복 승인 방지, 비공개 후원글, 운영 화면과 만료 처리를 검증했다. 390×844에서 36개 화면을 캡처하고 320×680에서 네 탭을 확인했다. 운영 Supabase는 TLS 읽기 연결만 확인했다.

첫 공개 범위는 1회 보고다. 화면 잠금과 복귀를 실제 기기에서 검증하기 전까지 연속 기록을 제공하지 않는다. 종료 시각 이후에도 DB에 공개된 지점은 유지한다. DB 중단 시 독립적으로 표시할 보관본, 실제 iOS Safari와 Android Chrome 검증, 운영 백업 복원 훈련은 남아 있다. 지도에는 60초마다 새 공개 지점이 있는지 확인하며 실패하면 기존 경로를 지운다. 위치명은 카카오 SDK로 조회하고 영구 저장하지 않는다.
