"use client";
import dynamic from "next/dynamic";
import { useEffect, useState, useRef, type UIEvent } from "react";
import {
  Bell,
  X,
  Menu,
  CircleUserRound,
  Map,
  Images,
  createLucideIcon,
  MessageCircle,
  Grid3x3,
  Rows2,
} from "lucide-react";
import { App, Data, api, session, Turtle } from "./ui";
import { usePendingDonations } from "./use-pending-donations";
import { useKeyboard } from "./use-keyboard";
import { trip, tabs } from "../lib/trip";
import { loadFont, useCachedFont } from "./typography";
import { useAutoShare } from "./auto-share";
import { planEnd } from "../lib/itinerary";
import { ArrivalBanner } from "./arrival-banner";
import { ItineraryButton } from "./itinerary-button";
import { Tracker, Report, prepareMap, useTrack } from "./map";
import { Account } from "./account";
import { Social } from "./social";
import { Support } from "./support";
import { Operations } from "./operations";

// Keep the public tabs synchronous. Only staff routes need these modules.
const TestMap = dynamic(() => import("./test-map").then((m) => m.TestMap));
const LocationHistory = dynamic(() =>
  import("./locations").then((m) => m.LocationHistory),
);
const RouteDemo = dynamic(() => import("./locations").then((m) => m.RouteDemo));
const WalkImport = dynamic(() => import("./walk").then((m) => m.WalkImport));

const Won = createLucideIcon("Won", [
  ["path", { d: "M3 4l5 16 4-16 4 16 5-16", key: "w" }],
  ["path", { d: "M2 10h8.5m3 0H22M2 14h7.5m5 0H22", key: "bars" }],
]);
const icons = [Map, Images, Won, MessageCircle, CircleUserRound];
type Screen = { page: string; arg: Data };
const first: Screen = { page: tabs[0], arg: {} };
export default function Page() {
  useKeyboard();
  const [stack, nav] = useState([first]),
    [state, set] = useState<Data>({}),
    [error, err] = useState(""),
    [message, notify] = useState(""),
    [busy, wait] = useState(false),
    [revision, bump] = useState(0),
    [now, time] = useState(0);
  const lock = useRef(false),
    timer = useRef<any>(null),
    delta = useRef(0);
  const { page, arg } = stack.at(-1)!,
    main = tabs.includes(page),
    me = state.me,
    owner = me?.role === "owner",
    admin = owner || me?.role === "admin";
  const [headerHidden, hideHeader] = useState(false);
  const [displayHost, setDisplayHost] = useState<HTMLDivElement | null>(null);
  const scroll = useRef<{ panel: HTMLElement; y: number } | null>(null);
  function resetHeader() {
    scroll.current = null;
    hideHeader(false);
  }
  function onScroll(event: UIEvent<HTMLDivElement>) {
    const panel = event.target;
    if (
      !(panel instanceof HTMLElement) ||
      !panel.classList.contains("scroll") ||
      page === "트래커"
    )
      return;
    const y = Math.max(
      0,
      Math.min(panel.scrollTop, panel.scrollHeight - panel.clientHeight),
    );
    const last = scroll.current?.panel === panel ? scroll.current.y : 0;
    if (y > 0 && Math.abs(y - last) < 6) return;
    scroll.current = { panel, y };
    hideHeader(y >= 60 && y > last);
  }
  // Keep screen arguments in memory. The browser history only needs an index.
  const navigation = useRef({ key: "", index: 0, screens: [[first]] });
  function show(next: Screen[]) {
    resetHeader();
    notify("");
    nav(next);
  }
  function navigate(next: Screen[], replace = false) {
    const historyNav = navigation.current;
    const index = replace ? historyNav.index : historyNav.index + 1;
    const current = next.at(-1)!;
    const url = new URL(location.pathname, location.origin);
    if (current.page === "글 보기" && current.arg.id) {
      url.searchParams.set("post", current.arg.id);
    }
    const entry = { kybNavigation: historyNav.key, index };
    if (replace) {
      history.replaceState(entry, "", url);
    } else {
      history.pushState(entry, "", url);
      historyNav.screens.splice(index);
    }
    historyNav.index = index;
    historyNav.screens[index] = next;
    show(next);
  }
  const home = (page: string, arg = {}) => {
    const current = navigation.current.screens[navigation.current.index];
    if (
      current.length === 1 &&
      current[0].page === page &&
      JSON.stringify(current[0].arg) === JSON.stringify(arg)
    )
      return;
    navigate([{ page, arg }]);
  };
  const go = (page: string, arg = {}, replace = false) => {
    const { index, screens } = navigation.current;
    const current = screens[index];
    const previous = replace ? current.slice(0, -1) : current;
    navigate([...previous, { page, arg }], replace);
  };
  const back = () => {
    if (navigation.current.index > 0) history.back();
    else navigate([first], true);
  };
  function toast(s: string) {
    notify(s);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => notify(""), 2200);
  }
  async function refresh() {
    const next = await session();
    set(next);
    delta.current = next.now - Date.now();
    time(next.now);
    err("");
    bump((v) => v + 1);
    return next;
  }
  async function run(fn: () => Promise<any>) {
    if (lock.current) return;
    lock.current = true;
    wait(true);
    try {
      await fn();
    } catch (e: any) {
      toast(e.message || "잠시 후 다시 시도해 주세요");
    } finally {
      lock.current = false;
      wait(false);
    }
  }
  useEffect(() => {
    if (page !== "트래커" || error) {
      loadFont();
      return;
    }
    // A blocked SDK or missing tile event must not withhold the font forever.
    const timer = setTimeout(loadFont, 30000);
    return () => clearTimeout(timer);
  }, [page, error]);
  const once = useRef(false);
  useEffect(() => {
    if (!once.current) {
      once.current = true;
      const token = new URLSearchParams(location.hash.slice(1)).get("reset");
      const post = new URLSearchParams(location.search).get("post");
      navigation.current.key = crypto.randomUUID();
      // Opening a shared post starts with the posts tab as its back destination.
      const initial = post && !token ? [{ page: "게시물", arg: {} }] : [first];
      navigate(initial, true);
      void useCachedFont();
      if (!post && !token) prepareMap();
      refresh()
        .then((s) => {
          if (token) {
            navigate([{ page: "새 비밀번호 설정", arg: { token } }], true);
            return;
          }
          if (s.challenge) go("패스키");
          else if (post) go("글 보기", { id: post });
        })
        .catch((e) => err(e.message));
    }
    function restore(event: PopStateEvent) {
      const historyNav = navigation.current;
      const state = event.state;
      const next =
        state?.kybNavigation === historyNav.key &&
        historyNav.screens[state.index];
      if (next) {
        historyNav.index = state.index;
        show(next);
      } else {
        historyNav.key = crypto.randomUUID();
        historyNav.index = 0;
        historyNav.screens = [[first]];
        navigate([first], true);
      }
      bump((v) => v + 1);
    }
    window.addEventListener("popstate", restore);
    const tick = () => time(Date.now() + delta.current);
    const timer = setInterval(tick, 1000);
    document.addEventListener("visibilitychange", tick);
    document.documentElement.classList.toggle(
      "reduce",
      localStorage.reduce === "1",
    );
    return () => {
      clearInterval(timer);
      window.removeEventListener("popstate", restore);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
  useEffect(() => {
    if (main && state.csrf)
      api("view", {
        tab: page,
        mobile: matchMedia("(max-width: 760px)").matches,
      }).catch(() => {});
  }, [page, state.csrf]);
  const { pending, banner, dismiss } = usePendingDonations(
    admin && state.donations ? me.id : undefined,
    page === "후원",
  );
  const journey = trip(now);
  // The header and the tracker share one public feed, including in the day map.
  const live = !!state.csrf && page === "트래커";
  const track = useTrack(undefined, !!state.donationIntake, true, live);
  const auto = useAutoShare(owner && journey.open ? me.id : undefined);
  return (
    <App.Provider
      value={{
        me,
        owner,
        admin,
        home,
        go,
        back,
        run,
        toast,
        refresh,
        liveTrack: live ? track : undefined,
        donations: state.donations,
        donationIntake: !!state.donationIntake,
        pending,
        now,
        revision,
        page,
        arg,
      }}
    >
      <main
        aria-busy={busy}
        data-header-hidden={headerHidden || undefined}
        onFocusCapture={(event) => {
          if (event.target.closest("header")) hideHeader(false);
        }}
        className={page === "트래커" ? "tracker-screen" : undefined}
      >
        {!state.csrf ? (
          <div className="empty grow">
            <Turtle size={64} />
            <h3>김용범 트래커</h3>
            {error ? (
              <>
                <small>{error}</small>
                <button className="soft" onClick={() => location.reload()}>
                  다시 시도
                </button>
              </>
            ) : (
              // A normal link still works when the page bundle fails to load.
              <a className="startup-retry chip" href="">
                다시 시도
              </a>
            )}
          </div>
        ) : (
          <>
            <ArrivalBanner active={live && !arg.pin} now={now} />
            {main && (
              <header>
                <button className="brand" onClick={() => home(tabs[0])}>
                  <Turtle size={29} />
                  김용범 트래커
                </button>
                {owner &&
                auto.status !== "off" &&
                (page !== "트래커" || arg.pin) ? (
                  <button
                    className="journey-day"
                    onClick={() => home("트래커")}
                    aria-label="위치 공유 관리"
                  >
                    {auto.status === "failed" ? "공유 확인" : "공유 중"}
                  </button>
                ) : (
                  <ItineraryButton now={now} className="journey-day">
                    {now < planEnd ? journey.label : "전체 여정"}
                    {journey.ended && <span>여정 종료</span>}
                  </ItineraryButton>
                )}
                {page === "게시물" && (
                  <div className="layout">
                    <button
                      aria-label="목록"
                      aria-pressed={!arg.grid}
                      className={!arg.grid ? "selected" : ""}
                      onClick={() => home(page)}
                    >
                      <Rows2 size={18} />
                    </button>
                    <button
                      aria-label="격자"
                      aria-pressed={!!arg.grid}
                      className={arg.grid ? "selected" : ""}
                      onClick={() => home(page, { grid: true })}
                    >
                      <Grid3x3 size={18} />
                    </button>
                  </div>
                )}
                {page === "트래커" && !arg.pin && (
                  <div className="map-display-slot" ref={setDisplayHost} />
                )}
                <button
                  className="menu-trigger"
                  aria-label="메뉴"
                  onClick={() => go("메뉴")}
                >
                  <Menu size={22} />
                </button>
              </header>
            )}
            <div
              className={page === "메뉴" ? "screen menu-screen" : "screen"}
              onScrollCapture={onScroll}
              key={page + stack.length + (arg.id || "")}
            >
              {page === "트래커" ? (
                <Tracker
                  auto={owner && journey.open ? auto : undefined}
                  displayHost={displayHost}
                />
              ) : page === "내 위치 보고" && owner ? (
                <Report automatic={auto.status !== "off"} />
              ) : page === "걷기 기록 가져오기" && owner ? (
                <WalkImport />
              ) : page === "위치 기록 관리" && owner ? (
                <LocationHistory />
              ) : page === "테스트 지도" && me?.role === "admin" ? (
                <TestMap key={me.id} />
              ) : page === "경로 테스트" && admin ? (
                <RouteDemo />
              ) : [
                  "게시물",
                  "응원",
                  "새 게시물",
                  "댓글",
                  "응원 한마디",
                  "글 보기",
                  "후원글 쓰기",
                ].includes(page) ? (
                <Social />
              ) : [
                  "후원",
                  "후원 관리",
                  "후원 검토",
                  "후원 등록",
                  "후원 내역 추가",
                  "계좌와 후원 내역",
                  "내 후원 내역",
                  "비회원 후원 내역",
                ].includes(page) ? (
                <Support />
              ) : [
                  "방문 통계",
                  "접속 기록",
                  "건의사항",
                  "받은 건의",
                  "건의 내용",
                ].includes(page) ? (
                <Operations />
              ) : (
                <Account />
              )}
            </div>
            {(main || (me && page === "내 프로필")) && (
              <nav aria-label="주요 화면">
                {(me ? [...tabs, "내 프로필"] : tabs).map((t, i) => {
                  const Icon = icons[i];
                  return (
                    (i !== 2 || state.donations) && (
                      <button
                        aria-label={t === "내 프로필" ? "프로필" : t}
                        aria-description={
                          t === "후원" && pending.count
                            ? `검토 대기 ${pending.count}건`
                            : undefined
                        }
                        aria-current={page === t ? "page" : undefined}
                        className={page === t ? "current" : ""}
                        key={t}
                        onClick={() => home(t)}
                      >
                        <span>
                          <Icon size={23} aria-hidden="true" />
                          {t === "후원" && pending.count > 0 && (
                            <b aria-hidden="true" className="pending-badge">
                              {pending.count > 99 ? "99+" : pending.count}
                            </b>
                          )}
                        </span>
                      </button>
                    )
                  );
                })}
              </nav>
            )}
          </>
        )}
        {banner && main && page !== "후원" && (
          <aside className="pending-banner" aria-live="polite">
            <button
              onClick={() => {
                dismiss();
                home("후원");
              }}
            >
              <Bell size={17} />
              후원 신청 {pending.count}건<b>확인하기</b>
            </button>
            <button aria-label="후원 알림 닫기" onClick={dismiss}>
              <X size={17} />
            </button>
          </aside>
        )}
        {message && (
          <div role="status" className="notice">
            {message}
          </div>
        )}
        {busy && <div className="progress" />}
      </main>
    </App.Provider>
  );
}
