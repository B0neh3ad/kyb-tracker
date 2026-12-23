"use client";
import { useState } from "react";
import {
  startAuthentication,
  startRegistration,
} from "@simplewebauthn/browser";
import {
  LogOut,
  MailPlus,
  Footprints,
  MapPin,
  CircleUserRound,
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
  useDeviceReducedMotion,
  useData,
  avatarPhoto,
  money,
  Data,
} from "./ui";
import { colors } from "../lib/trip";
import { forgetSharing } from "./auto-share";
import { Feed, useDiscussion } from "./social";
import { Mine } from "./support";
export async function verifyKey(extra = false) {
  const { register, options } = await api("passkey", { extra });
  const response = register
    ? await startRegistration({ optionsJSON: options })
    : await startAuthentication({ optionsJSON: options });
  await api("passkey", { response, extra });
}
function EmailInput({ value = "" }: { value?: string }) {
  return (
    <label>
      이메일
      <input
        type="email"
        name="email"
        required
        maxLength={254}
        autoComplete="email"
        defaultValue={value}
      />
    </label>
  );
}
function ChangeEmail() {
  const { me, run, refresh, back, toast } = useApp();
  return (
    <>
      <Top title="로그인 이메일" />
      <form
        className="stack pad scroll"
        onSubmit={(e) => {
          e.preventDefault();
          const data = Object.fromEntries(new FormData(e.currentTarget));
          run(async () => {
            await api("email", data);
            await refresh();
            back();
            toast("이메일을 저장했습니다");
          });
        }}
      >
        <EmailInput value={me?.email} />
        <small>
          이 주소로 로그인하고 비밀번호 재설정 메일을 받습니다. 이메일을 바꾸면
          이전 재설정 링크는 만료됩니다.
        </small>
        <Password name="password" label="현재 비밀번호" />
        <button className="primary mt-auto">저장</button>
      </form>
    </>
  );
}
function Login() {
  const { page, arg, run, go, home, refresh, toast } = useApp();
  const signup = page === "회원가입",
    legacy = page === "기존 회원 이메일 등록",
    forgot = page === "비밀번호 재설정",
    reset = page === "새 비밀번호 설정",
    login = page === "로그인";
  const [sent, setSent] = useState(false);
  const done = async () => {
    const s = await refresh();
    home(
      s.challenge ? "패스키" : s.me && !s.me.email ? "이메일 설정" : "트래커",
    );
  };
  if (sent)
    return (
      <>
        <Top title="비밀번호 재설정" />
        <div className="stack pad scroll">
          <div className="empty">
            <Turtle size={68} />
            <h2>메일함을 확인해 주세요</h2>
          </div>
          <p>
            가입한 이메일이면 해당 주소로 링크를 보내 드립니다. 15분 안에 가장
            최근에 받은 링크를 열어 주세요.
          </p>
          <small>
            메일이 오지 않으면 스팸함과 입력한 주소를 확인해 주세요.
          </small>
          <button className="soft" onClick={() => setSent(false)}>
            다시 요청하기
          </button>
          <button className="primary mt-auto" onClick={() => home("로그인")}>
            로그인으로 돌아가기
          </button>
        </div>
      </>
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
        className={login ? "scroll stack pad login-form" : "scroll stack pad"}
        onSubmit={(e) => {
          e.preventDefault();
          const data = Object.fromEntries(new FormData(e.currentTarget));
          run(async () => {
            if (forgot) {
              await api("forgot", data);
              setSent(true);
              return;
            }
            if (reset) {
              await api("reset", { ...data, token: arg.token });
              await refresh();
              home("로그인");
              toast("비밀번호를 변경했습니다. 다시 로그인해 주세요.");
              return;
            }
            await api(legacy ? "legacy" : login ? "login" : "signup", data);
            await done();
          });
        }}
      >
        {login && (
          <div className="empty">
            <Turtle size={78} />
            <h2>김용범 트래커</h2>
          </div>
        )}
        {forgot && <p>가입한 이메일로 비밀번호 재설정 링크를 보내 드립니다.</p>}
        {legacy && (
          <>
            <p>
              이메일을 등록하지 않은 기존 회원만 가입 당시 이름과 비밀번호를
              입력해 주세요.
            </p>
            <label>
              기존 이름
              <input
                name="name"
                required
                maxLength={32}
                autoComplete="username"
              />
            </label>
          </>
        )}
        {!reset && !legacy && <EmailInput />}
        {signup && (
          <>
            <label>
              닉네임
              <input
                name="nickname"
                autoComplete="nickname"
                maxLength={100}
                required
              />
            </label>
            <small>
              프로필에서 언제든 바꿀 수 있어요. 이전 게시물과 댓글에도 새
              닉네임이 표시됩니다.
            </small>
          </>
        )}
        {!forgot && (
          <Password
            name="password"
            label={reset ? "새 비밀번호" : "비밀번호"}
            fresh={signup || reset}
            onReset={login ? () => go("비밀번호 재설정") : undefined}
          />
        )}
        {(signup || reset) && (
          <Password
            name="confirm"
            label={reset ? "새 비밀번호 확인" : "비밀번호 확인"}
            fresh
          />
        )}
        <button className={"primary " + (!login ? "mt-auto" : "")}>
          {legacy
            ? "기존 계정 확인"
            : signup
              ? "가입하기"
              : forgot
                ? "재설정 링크 받기"
                : reset
                  ? "비밀번호 변경"
                  : page}
        </button>
        {reset && (
          <button type="button" onClick={() => home("비밀번호 재설정")}>
            링크 다시 받기
          </button>
        )}
        {login && (
          <div className="login-options">
            <button type="button" onClick={() => go("회원가입")}>
              회원가입
            </button>
            <button type="button" onClick={() => home("트래커")}>
              비회원으로 계속
            </button>
          </div>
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
            const avatar = file ? await avatarPhoto(file) : u.avatar;
            await api("profile", { ...u, avatar });
            await refresh();
            back();
            toast("저장했습니다");
          });
        }}
      >
        <div className="empty edit-avatar">
          <Avatar size={104} u={u} />
          <div className="row">
            <label className="row cursor-pointer min-h-10">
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
              className="danger min-h-10 px-3"
              disabled={!u.avatar && !file}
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
            maxLength={100}
            onChange={(e) => set({ ...u, nickname: e.target.value })}
          />
        </label>
        <small>수정한 닉네임은 이전 게시물, 댓글과 답글에도 표시됩니다.</small>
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
        <Switch
          label="순위에 닉네임 표시"
          value={u.named}
          set={(named) => set({ ...u, named })}
        />
        <button className="primary mt-auto">
          <Check />
          저장
        </button>
      </form>
    </>
  );
}
function SettingsPage() {
  const { admin, run, toast, me, go } = useApp();
  const [reduced, set] = useState(localStorage.reduce === "1");
  const deviceReduced = useDeviceReducedMotion();
  const blocked = reduced || deviceReduced;
  const reason = blocked ? "motion-restriction" : undefined;
  const [forecast, setForecast] = useState(localStorage.kybForecast === "1");
  const [walking, setWalking] = useState(localStorage.kybWalk === "1");
  const [daily, setDaily] = useState(localStorage.kybDaily !== "0");
  const [speed, setSpeed] = useState(localStorage.kybSpeed !== "0");
  const [allWaypoints, setAllWaypoints] = useState(
    localStorage.kybAllWaypoints === "1",
  );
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
        <Switch
          label="캐릭터 걷기"
          disabled={blocked}
          describedBy={reason}
          value={!blocked && walking}
          set={(v) => {
            setWalking(v);
            localStorage.kybWalk = v ? "1" : "0";
          }}
        />
        <Switch
          label="예상 진행 경로 표시"
          disabled={blocked}
          describedBy={reason}
          value={!blocked && forecast}
          set={(v) => {
            setForecast(v);
            localStorage.kybForecast = v ? "1" : "0";
          }}
        />
        {blocked && (
          <small id={reason} role="status">
            {reduced && deviceReduced
              ? "앱의 ‘움직임 줄이기’와 기기의 ‘동작 줄이기’가 모두 켜져 있어요. 둘 다 끄면"
              : reduced
                ? "위의 ‘움직임 줄이기’를 끄면"
                : "기기 설정에서 ‘동작 줄이기’를 끄면"}{" "}
            캐릭터 걷기와 예상 진행 경로 표시가 이전 설정으로 돌아와요.
          </small>
        )}
        {!blocked && forecast && (
          <small>
            마지막 기록부터 최대 24시간 동안 예상 이동을 주황색 점선으로
            표시해요. 밤에는 이동 거리를 더하지 않아요. 기록이 오래될수록 실제
            위치와 차이가 커질 수 있어요. 캐릭터 걷기도 켜면 거북이가 점선을
            따라가요.
          </small>
        )}
        {!blocked && (walking || forecast) && (
          <small>
            밤 11시부터 오전 10시까지(한국 시간)는 걷기와 예상 경로 표시가
            멈춰요.
          </small>
        )}
        <Switch
          label="오늘 진행률 표시"
          value={daily}
          set={(v) => {
            setDaily(v);
            localStorage.kybDaily = v ? "1" : "0";
          }}
        />
        <Switch
          label="현재 예상 속도 표시"
          value={speed}
          set={(v) => {
            setSpeed(v);
            localStorage.kybSpeed = v ? "1" : "0";
          }}
        />
        <Switch
          label="전체 위치 점 표시"
          value={allWaypoints}
          set={(value) => {
            setAllWaypoints(value);
            localStorage.kybAllWaypoints = value ? "1" : "0";
          }}
        />
        {me?.role === "admin" && (
          <Line onClick={() => go("테스트 지도")}>
            <MapPin size={20} />
            <div className="text-left">
              <b>테스트 지도</b>
              <small>관리자 전용 · 위치 공유, 한마디, 경로 테스트</small>
            </div>
          </Line>
        )}
        {me && (
          <Line onClick={() => go("이메일 설정")}>
            <div className="text-left min-w-0">
              <b>로그인 이메일</b>
              <small className="truncate">
                {me.email || "이메일 등록하기"}
              </small>
            </div>
          </Line>
        )}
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
            이메일은 로그인과 비밀번호 재설정에만 사용하며 공개하지 않습니다.
            게시물에는 닉네임과 사진이 표시됩니다. 비회원 글에는 직접 입력한
            이름이 표시됩니다. 방문 통계와 남용 방지를 위해 무작위 쿠키를
            사용합니다. 접속 기록은 14일간 보관합니다.
          </p>
          <p>
            김용범 본인이 동의한 위치만 약 100m 단위로 조정해 즉시 공개합니다.
            여정 종료 뒤에도 경로와 글의 당시 위치가 공개됩니다. 공개한 사진과
            글은 다른 사람이 저장할 수 있습니다.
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
  const discussion = useDiscussion();
  const data = useData(page === "내 프로필" && me && donations ? "mine" : "");
  const inbox = useData(admin && page === "메뉴" ? "inbox" : "");
  const unread = inbox.items?.filter((i: Data) => !i.checked).length;
  const profile = page === "내 프로필";
  const rank = data.ranks?.[0]?.rank;
  const total = money(data.total);
  const person = (
    <div className="row gap-3 min-w-0 grow text-left">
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
            <Feed
              key={tab}
              kind={tab === "댓글" ? "comment" : "cheer"}
              mine
              reply={discussion}
            />
          ) : (
            <Mine data={data} rank={tab === "내 순위"} />
          )}
        </div>
      </>
    );
  const line = (title: string, icon: any) => (
    <Line onClick={() => go(title)}>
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
            <button
              aria-label="내 프로필"
              className="row w-full mb-4"
              onClick={() => go("내 프로필")}
            >
              {person}
              <ChevronRight />
            </button>
            {!me.email && (
              <button className="soft mb-3" onClick={() => go("이메일 설정")}>
                로그인 이메일 등록
              </button>
            )}
            {owner && (
              <button
                className="primary mb-3"
                onClick={() => go("내 위치 보고")}
              >
                <MapPin />
                현재 위치 보고
              </button>
            )}
            {admin && (
              <>
                {owner && line("걷기 기록 가져오기", <Footprints />)}
                {owner && line("위치 기록 관리", <MapPin />)}
                {line("경로 테스트", <MapPin />)}
                {line("새 게시물", <ImagePlus />)}
                {donations && line("후원 관리", <HandHeart />)}
                {line("방문 통계", <ChartNoAxesColumn />)}
                {line("접속 기록", <List />)}
              </>
            )}
          </>
        ) : (
          <>
            <button className="primary" onClick={() => go("로그인")}>
              로그인
            </button>
            {line("회원가입", <CircleUserRound />)}
            {line("기존 회원 이메일 등록", <MailPlus />)}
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
            className="row mx-auto mt-5 min-h-11 text-sm"
            onClick={() =>
              run(async () => {
                if (owner) forgetSharing(me.id);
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
  if (page === "이메일 설정" && me) return <ChangeEmail />;
  if (page === "설정") return <SettingsPage />;
  if (page === "프로필 편집" && me) return <Edit />;
  if (page === "메뉴" || page === "내 프로필") return <Member />;
  return <Login />;
}
