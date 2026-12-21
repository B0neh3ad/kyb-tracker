"use client";
import { useState } from "react";
import {
  startAuthentication,
  startRegistration,
} from "@simplewebauthn/browser";
import {
  LogOut,
  MapPin,
  CircleUserRound,
  MessageCircle,
  HandHeart,
  Trophy,
  Settings,
  MessageCircleHeart,
  ImagePlus,
  ChartNoAxesColumn,
  List,
  Check,
  Camera,
  Pencil,
  ChevronRight,
  KeyRound,
} from "lucide-react";
import {
  Turtle,
  Avatar,
  Line,
  Switch,
  Top,
  Name,
  Password,
  api,
  useApp,
  useData,
  photo,
  money,
  Data,
} from "./ui";
import { colors } from "../lib/trip";
import { Feed } from "./social";
import { Mine } from "./support";
export async function verifyKey(extra = false) {
  const { register, options } = await api("passkey", { extra });
  const response = register
    ? await startRegistration({ optionsJSON: options })
    : await startAuthentication({ optionsJSON: options });
  await api("passkey", { response, extra });
}
function Login() {
  const { page, run, go, home, refresh, toast } = useApp();
  const signup = page === "회원가입",
    recover = page === "비밀번호 재설정",
    login = page === "로그인";
  const [code, set] = useState("");
  const done = async () => {
    const s = await refresh();
    home(s.challenge ? "패스키" : "트래커");
  };
  if (code)
    return (
      <div className="stack pad">
        <h2>복구 코드를 보관하세요</h2>한 번만 보여 드려요. 비밀번호와 코드를
        모두 잃으면 계정을 복구하기 어렵습니다.
        <code className="box break-all">{code}</code>
        <button
          className="soft"
          onClick={() =>
            run(async () => {
              await navigator.clipboard.writeText(code);
              toast("복사했습니다");
            })
          }
        >
          코드 복사
        </button>
        <button className="primary" onClick={() => run(done)}>
          보관했습니다
        </button>
      </div>
    );
  if (page === "패스키")
    return (
      <div className="stack pad">
        <h2>관리자 인증</h2>첫 로그인에는 패스키를 등록합니다.
        <button
          className="primary"
          onClick={() =>
            run(async () => {
              await verifyKey();
              await done();
            })
          }
        >
          <KeyRound />
          패스키로 계속
        </button>
        <button
          onClick={() =>
            run(async () => {
              await api("logout");
              await done();
            })
          }
        >
          로그아웃
        </button>
      </div>
    );
  return (
    <>
      <Top title={page} />
      <form
        className="scroll stack pad"
        onSubmit={(e) => {
          e.preventDefault();
          const data = Object.fromEntries(new FormData(e.currentTarget));
          run(async () => {
            const res = await api(
              login ? "login" : signup ? "signup" : "recover",
              data,
            );
            if (res.code) set(res.code);
            else await done();
          });
        }}
      >
        {login && (
          <div className="empty">
            <Turtle size={78} />
            <h2>김용범 트래커</h2>
          </div>
        )}
        <label>
          이름
          <input name="name" required maxLength={32} autoComplete="username" />
        </label>
        {signup && (
          <small>
            로그인에 쓰는 이름입니다. 같은 이름이 있으면 숫자를 붙여 주세요.
          </small>
        )}
        {recover && (
          <label>
            복구 코드
            <input required name="code" />
          </label>
        )}
        <Password
          name="password"
          label={login ? "비밀번호" : "비밀번호 (15~128자)"}
        />
        {!login && <Password name="confirm" label="비밀번호 확인" />}
        <button className={"primary " + (!login ? "mt-auto" : "")}>
          {signup ? "가입하기" : page}
        </button>
        {login && (
          <>
            <button type="button" onClick={() => go("회원가입")}>
              회원가입
            </button>
            <button
              className="text-xs"
              type="button"
              onClick={() => go("비밀번호 재설정")}
            >
              비밀번호 재설정
            </button>
            <button
              className="mt-auto text-xs"
              type="button"
              onClick={() => home("트래커")}
            >
              비회원으로 계속
            </button>
          </>
        )}
      </form>
    </>
  );
}
function Edit() {
  const { me, run, refresh, back, toast } = useApp();
  const [u, set] = useState<Data>({ ...me }),
    [file, choose] = useState<File>();
  return (
    <>
      <Top title="프로필 편집" />
      <form
        className="stack scroll pad"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            const avatar = file ? await photo(file, true) : u.avatar;
            await api("profile", { ...u, avatar });
            await refresh();
            back();
            toast("저장했습니다");
          });
        }}
      >
        <div className="empty">
          <Avatar size={104} u={u} />
          <div className="row">
            <label className="row cursor-pointer">
              <Camera size={16} />
              {file ? "사진 선택됨" : "사진 변경"}
              <input
                hidden
                type="file"
                accept="image/*"
                onChange={(e) => choose(e.target.files?.[0])}
              />
            </label>
            <button
              type="button"
              onClick={() => {
                set({ ...u, avatar: null });
                choose(undefined);
              }}
            >
              삭제
            </button>
          </div>
        </div>
        <label>
          닉네임
          <input
            required
            value={u.nickname}
            maxLength={20}
            onChange={(e) => set({ ...u, nickname: e.target.value })}
          />
        </label>
        <label>
          한 줄 소개
          <input
            value={u.bio}
            maxLength={60}
            onChange={(e) => set({ ...u, bio: e.target.value })}
          />
        </label>
        프로필 색상
        <div className="row justify-between">
          {colors.map((color) => (
            <button
              key={color}
              aria-label={color}
              type="button"
              className="swatch"
              style={{ background: color }}
              onClick={() => set({ ...u, color })}
            >
              {u.color === color && <Check />}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="row justify-between"
          onClick={() => set({ ...u, named: !u.named })}
        >
          순위에 닉네임 표시
          <span className={"switch " + (u.named ? "on" : "")} />
        </button>
        <button className="primary mt-auto">
          <Check />
          저장
        </button>
      </form>
    </>
  );
}
function SettingsPage() {
  const { admin, run, toast, me } = useApp();
  const [reduced, set] = useState(localStorage.reduce === "1");
  return (
    <>
      <Top title="설정" />
      <div className="pad stack scroll">
        <Switch
          label="움직임 줄이기"
          value={reduced}
          set={(v) => {
            set(v);
            localStorage.reduce = v ? "1" : "0";
            document.documentElement.classList.toggle("reduce", v);
          }}
        />
        {admin && (
          <button
            className="soft"
            onClick={() =>
              run(async () => {
                await verifyKey();
                await verifyKey(true);
                toast("등록했습니다");
              })
            }
          >
            예비 패스키 등록
          </button>
        )}
        {me && (
          <details>
            <summary>내 계정 ID</summary>
            <code>{me.id}</code>
          </details>
        )}
        <details>
          <summary>개인정보와 위치 공개 안내</summary>
          <p>
            이름은 로그인에 사용하고 게시물에는 닉네임과 사진이 표시됩니다.
            비회원 글에는 직접 입력한 이름이 표시됩니다. 방문 통계와 남용 방지를
            위해 무작위 쿠키를 사용합니다. 접속 기록은 14일간 보관합니다.
          </p>
          <p>
            김용범 본인이 동의한 위치만 약 100m 단위로 조정해 10분 뒤
            공개합니다. 여정 종료 뒤에도 경로와 글의 당시 위치가 공개됩니다.
            공개한 사진과 글은 다른 사람이 저장할 수 있습니다.
          </p>
          <p>
            입금자명과 건의는 관리자만 확인합니다. 삭제 요청은 건의사항으로 보내
            주세요.
          </p>
        </details>
      </div>
    </>
  );
}
function Member() {
  const { me, admin, owner, go, home, run, refresh, page, arg, donations } =
    useApp();
  const [tab, set] = useState(arg.tab || "응원");
  const data = useData(me && donations ? "mine" : "");
  const inbox = useData(admin && page === "메뉴" ? "inbox" : "");
  const unread = inbox.items?.filter((i: Data) => !i.checked).length;
  const profile = page === "내 프로필";
  const rank = data.ranks?.[0]?.rank;
  const total = money(data.total);
  const person = (
    <div className="row gap-3 w-full text-left">
      <Avatar u={me} size={profile ? 80 : 64} />
      <div className="min-w-0">
        <Name u={me} />
        <small>{profile ? me?.bio : admin ? "관리자" : "회원"}</small>
      </div>
    </div>
  );
  if (profile && me)
    return (
      <>
        <Top
          title="내 프로필"
          right={
            <button aria-label="설정" onClick={() => go("설정")}>
              <Settings />
            </button>
          }
        />
        <div className="scroll">
          <div className="pad stack">
            <div className="row">
              {person}
              <button className="chip" onClick={() => go("프로필 편집")}>
                <Pencil size={14} />
                편집
              </button>
            </div>
            {donations && (
              <button
                className="box peach row justify-between text-left"
                onClick={() => set("내 순위")}
              >
                <span>
                  <small>내 순위</small>
                  <b className="row">
                    <Trophy />
                    {rank ? rank + "위" : "—"}
                  </b>
                </span>
                <span className="ml-auto text-right">
                  <small>누적 후원</small>
                  <b>{total}</b>
                </span>
                <ChevronRight />
              </button>
            )}
          </div>
          <div className="segments">
            {(donations
              ? ["응원", "댓글", "후원", "내 순위"]
              : ["응원", "댓글"]
            ).map((t) => (
              <button
                key={t}
                className={tab === t ? "chosen" : ""}
                onClick={() => set(t)}
              >
                {t}
              </button>
            ))}
          </div>
          {["응원", "댓글"].includes(tab) ? (
            <Feed key={tab} kind={tab === "댓글" ? "comment" : "cheer"} mine />
          ) : (
            <Mine data={data} rank={tab === "내 순위"} />
          )}
        </div>
      </>
    );
  const line = (title: string, icon: any, dest = title, tab?: string) => (
    <Line onClick={() => go(dest, { tab })}>
      {icon}
      {title}
    </Line>
  );
  return (
    <>
      <Top title="메뉴" close />
      <div className="scroll pad">
        {me ? (
          <>
            <button className="row w-full mb-5" onClick={() => go("내 프로필")}>
              {person}
              <ChevronRight />
            </button>
            {owner && (
              <button
                className="primary mb-3"
                onClick={() => go("내 위치 보고")}
              >
                <MapPin />
                현재 위치 보고
              </button>
            )}
            {admin ? (
              <>
                {line("새 게시물", <ImagePlus />)}
                {donations && line("후원 관리", <HandHeart />)}
                {line("방문 통계", <ChartNoAxesColumn />)}
                {line("접속 기록", <List />)}
              </>
            ) : (
              <>
                {donations && (
                  <div className="box row justify-around text-center mb-3">
                    <span>
                      <small>댓글</small>
                      {data.comments || 0}개
                    </span>
                    <span>
                      <small>순위</small>
                      {rank ? rank + "위" : "—"}
                    </span>
                    <span>
                      <small>후원금</small>
                      {total}
                    </span>
                  </div>
                )}
                {line("내 프로필", <CircleUserRound />)}
                {line("댓글과 응원", <MessageCircle />, "내 프로필", "댓글")}
                {donations && (
                  <>
                    {line("내 후원", <HandHeart />, "내 프로필", "후원")}
                    {line("내 순위", <Trophy />, "내 프로필", "내 순위")}
                  </>
                )}
              </>
            )}
          </>
        ) : (
          <>
            <button className="primary" onClick={() => go("로그인")}>
              로그인
            </button>
            {line("회원가입", <CircleUserRound />)}
          </>
        )}
        {line("설정", <Settings />)}
        {admin && (
          <Line onClick={() => go("받은 건의")}>
            <MessageCircleHeart />
            받은 건의{" "}
            {!!unread && <small className="chip green">새 글 {unread}</small>}
          </Line>
        )}
        {line("건의사항", <MessageCircleHeart />)}
        {me && (
          <button
            className="row mt-7 text-sm"
            onClick={() =>
              run(async () => {
                await api("logout");
                await refresh();
                home("트래커");
              })
            }
          >
            <LogOut size={17} />
            로그아웃
          </button>
        )}
      </div>
    </>
  );
}
export function Account() {
  const { page, me } = useApp();
  if (page === "설정") return <SettingsPage />;
  if (page === "프로필 편집" && me) return <Edit />;
  if (page === "메뉴" || page === "내 프로필") return <Member />;
  return <Login />;
}
