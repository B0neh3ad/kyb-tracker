"use client";
import { useEffect, useRef, useState } from "react";
import {
  Crown,
  ChevronDown,
  Layers,
  Maximize2,
  Clock3,
  ChevronLeft,
  LocateFixed,
  Expand,
  Shrink,
  Heart,
  Flag,
  MapPin,
  EyeOff,
  X,
  ChevronRight,
} from "lucide-react";
import { api, Avatar, Data, Top, Turtle, useApp, money } from "./ui";
import { positionAt, type PathPoint } from "../lib/path";
import {
  currentPoint,
  forgetSharing,
  reportEvent,
  ShareControl,
  type AutoShare,
} from "./auto-share";
import { stamp, trip, type Geo } from "../lib/trip";
let loading: Promise<any> | undefined;
function sdk() {
  const key = process.env.NEXT_PUBLIC_KAKAO_MAP_KEY;
  if (!key) return Promise.reject();
  return (loading ??= new Promise((resolve, reject) => {
    const el = document.createElement("script");
    setTimeout(() => reject(), 12000);
    el.src =
      "https://dapi.kakao.com/v2/maps/sdk.js?autoload=false&libraries=services&appkey=" +
      encodeURIComponent(key);
    el.onerror = reject;
    el.onload = () => {
      const maps = (window as any).kakao?.maps;
      if (!maps) return reject();
      maps.load(() => resolve(maps));
    };
    document.head.appendChild(el);
  }));
}
export function useTrack(pin?: string, withBubbles = false) {
  const [bubbles, setBubbles] = useState<Data[]>([]);
  const [points, set] = useState<Data[]>(),
    [error, fail] = useState(false);
  useEffect(() => {
    let live = true,
      version = "",
      seq = 0;
    set(undefined);
    setBubbles([]);
    const sync = async () => {
      const i = ++seq;
      if (document.hidden) {
        set(undefined);
        version = "";
        return;
      }
      try {
        const data = await api("track", { pin, version, bubbles: withBubbles });
        if (!live || seq !== i) return;
        fail(false);
        if (withBubbles) setBubbles(data.bubbles || []);
        if (!data.unchanged) {
          version = data.version;
          set(data.points);
        }
      } catch {
        if (live && seq === i) {
          version = "";
          fail(true);
          setBubbles([]);
          set(undefined);
        }
      }
    };
    sync();
    const timer = setInterval(sync, 60000);
    document.addEventListener("visibilitychange", sync);
    if (!pin) window.addEventListener(reportEvent, sync);
    return () => {
      live = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener(reportEvent, sync);
    };
  }, [pin, withBubbles]);
  return { bubbles, points: points ?? [], empty: points?.length === 0, error };
}
function DonationBubble({ items }: { items: Data[] }) {
  const [index, choose] = useState(0);
  const [mode, setMode] = useState<"single" | "list" | "hidden">("single");
  const [paused, pause] = useState(false);
  const count = items.length;
  const first = items[0];
  const expanded = mode === "list" && count > 1;
  useEffect(() => choose(0), [first?.message, first?.nickname, first?.amount]);
  useEffect(() => {
    if (
      count < 2 ||
      mode !== "single" ||
      paused ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const timer = window.setTimeout(() => choose((n) => (n + 1) % count), 8000);
    return () => window.clearTimeout(timer);
  }, [count, mode, paused, index]);
  if (!count) return null;
  const toggle = () => {
    choose(0);
    pause(false);
    setMode(expanded || count === 1 ? "single" : "list");
  };
  if (mode === "hidden")
    return (
      <div className="recent-donor">
        <button
          aria-label="후원 응원 펼치기"
          className="bubble-heart"
          onClick={toggle}
        >
          <Heart size={14} fill="currentColor" />
          최근 후원
        </button>
      </div>
    );
  const visible = expanded ? items.slice(0, 3) : [items[index % count]];
  return (
    <div
      className={"recent-donor" + (expanded ? " expanded" : "")}
      onMouseEnter={() => pause(true)}
      onMouseLeave={() => pause(false)}
    >
      {visible.map((item, i) => (
        <div className="donor-row" key={i}>
          <Avatar u={item} size={38} />
          <section
            className="donation-bubble"
            aria-label={i === 0 ? "최근 후원" : "후원 응원"}
          >
            <div className="bubble-head">
              {i === 0 &&
                (count > 1 ? (
                  <button
                    className="bubble-toggle"
                    aria-expanded={expanded}
                    onClick={toggle}
                  >
                    최근 후원 <ChevronDown size={13} />
                  </button>
                ) : (
                  <b>최근 후원</b>
                ))}
              {i !== 0 && <b className="truncate">{item.nickname}</b>}
              {item.amount != null && <span>{money(item.amount)}</span>}
              {!expanded && count > 1 && (
                <button
                  className="bubble-next"
                  aria-label="다음 후원 응원"
                  onClick={() => choose((index + 1) % count)}
                >
                  <ChevronRight size={16} />
                </button>
              )}
              {i === 0 && (
                <button
                  aria-label="후원 응원 접기"
                  onClick={() => setMode("hidden")}
                >
                  <X size={15} />
                </button>
              )}
              {i !== 0 && <DonorRank rank={item.rank} />}
            </div>
            {i === 0 && (
              <div className="bubble-name">
                <b className="truncate">{item.nickname}</b>
                <DonorRank rank={item.rank} />
              </div>
            )}
            <p key={item.message}>{item.message}</p>
          </section>
        </div>
      ))}
    </div>
  );
}
function DonorRank({ rank }: { rank: number | null }) {
  if (!rank || rank < 1 || rank > 3) return null;
  return (
    <span className={"bubble-rank place" + rank}>
      <Crown size={12} fill="currentColor" />
      {rank}위
    </span>
  );
}
export function MapView({
  points,
  bubbles,
  past = false,
  empty = false,
  preview = false,
  fitRoute = false,
  caption = "공유 전 미리보기",
  pick,
  auto,
}: {
  auto?: AutoShare;
  bubbles?: Data[];
  points: Data[];
  past?: boolean;
  empty?: boolean;
  preview?: boolean;
  fitRoute?: boolean;
  caption?: string;
  pick?: (p: Geo) => void;
}) {
  const el = useRef<HTMLDivElement>(null),
    view = useRef<any>(null);
  const pickRef = useRef(pick);
  pickRef.current = pick;
  const [time, seek] = useState<number | null>(null);
  const cursor = useRef<number | null>(null);
  const timeline = !preview && !past && points.length > 1;
  const browsing = timeline && time !== null;
  const selected = browsing ? positionAt(points as PathPoint[], time) : null;
  const [wide, expand] = useState(false);
  const [retry, reload] = useState(0);
  const [failed, fail] = useState(false),
    [place, set] = useState(""),
    [sky, toggle] = useState(false);
  const { home, now } = useApp();
  const p = points.at(-1),
    ended = trip(now).ended;
  useEffect(() => {
    if (!wide) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") expand(false);
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [wide]);
  function fitAll() {
    const v = view.current;
    if (!v || points.length < 2) return;
    const bounds = new v.m.LatLngBounds();
    points.forEach((p) => bounds.extend(new v.m.LatLng(p.lat, p.lng)));
    const card = el.current?.parentElement?.querySelector(".mapcard");
    v.map.setBounds(bounds, 75, 65, 28 + (card?.clientHeight || 0), 34);
  }
  useEffect(() => {
    let live = true;
    set("");
    fail(false);
    cursor.current = null;
    seek(null);
    toggle(false);
    const node = el.current!;
    node.replaceChildren();
    view.current = null;
    const observer = new ResizeObserver(() => {
      const v = view.current;
      if (!v) return;
      const position = v.map.getCenter();
      v.map.relayout();
      v.map.setCenter(position);
    });
    observer.observe(node);
    sdk()
      .then((m) => {
        if (!live) return;
        const pos = (v: any) => new m.LatLng(v.lat, v.lng);
        const center = p ? pos(p) : new m.LatLng(37.46, 126.952);
        const map = new m.Map(node, {
          center,
          level: p ? (preview ? 4 : 5) : 9,
        });
        view.current = { map, center, m };
        if (fitRoute) fitAll();
        if (pickRef.current)
          m.event.addListener(map, "click", (e: any) =>
            pickRef.current?.({
              lat: e.latLng.getLat(),
              lng: e.latLng.getLng(),
            }),
          );
        function draw(path: any[], bridge = false) {
          if (path.length === 1 && points.length > 1)
            new m.CustomOverlay({
              map,
              position: path[0],
              content: '<span class="isolated"></span>',
            });
          if (path.length < 2) return;
          const paints = bridge
            ? ([[5, "#c2621c"]] as const)
            : ([
                [11, "#fff"],
                [7, "#117a51"],
              ] as const);
          for (const [weight, color] of paints)
            new m.Polyline({
              map,
              path,
              strokeWeight: weight,
              strokeColor: color,
              strokeOpacity: 1,
              strokeStyle: bridge ? "shortdash" : "solid",
            });
        }
        let line: any[] = [];
        const route = points.filter((point) => !point.markerOnly);
        for (let i = 0; i < route.length; i++) {
          const point = route[i],
            position = pos(point);
          if (i && (point.bridge || point.segment !== route[i - 1].segment)) {
            draw(line);
            if (point.bridge) draw([line.at(-1), position], true);
            line = [];
          }
          line.push(position);
        }
        draw(line);
        const dots = new Map<string, Data>();
        for (const point of points) {
          if (point.report) dots.set(point.lat + "," + point.lng, point);
        }
        for (const point of dots.values()) {
          const dot = document.createElement("span");
          dot.className = "report-dot";
          dot.title = stamp(point.at);
          new m.CustomOverlay({
            map,
            position: pos(point),
            content: dot,
            zIndex: 1,
          });
        }
        if (p) {
          const marker = document.createElement("div");
          marker.className = past ? "marker past" : "marker";
          marker.innerHTML = past
            ? "<strong>댓글 당시</strong><i></i>"
            : '<img src="/turtle.svg" width="58" alt="김용범"/><i></i>';
          view.current.marker = marker;
          view.current.overlay = new m.CustomOverlay({
            map,
            position: center,
            content: marker,
            zIndex: 2,
            yAnchor: 0.86,
          });
          if (cursor.current !== null) move(cursor.current);
          if (!preview)
            new m.services.Geocoder().coord2RegionCode(
              p.lng,
              p.lat,
              (r: any[]) => {
                if (live && r?.length)
                  set(r[0].address_name.split(" ").slice(-2).join(" "));
              },
            );
        }
      })
      .catch(() => {
        if (live) fail(true);
      });
    return () => {
      live = false;
      observer.disconnect();
      node.replaceChildren();
    };
  }, [p, past, fitRoute, retry]);
  function move(t: number | null) {
    cursor.current = t;
    seek(t);
    const v = view.current;
    if (!v?.overlay) return;
    const sample = t === null ? p : positionAt(points as PathPoint[], t);
    if (!sample) {
      v.overlay.setMap(null);
      return;
    }
    const position = new v.m.LatLng(sample.lat, sample.lng);
    v.marker.classList.toggle("estimated", !!sample.estimated);
    v.overlay.setPosition(position);
    v.overlay.setMap(v.map);
    v.map.setCenter(position);
  }
  function step(direction: number) {
    const times = points.map((v) => Date.parse(v.at));
    const t =
      direction < 0
        ? times.reverse().find((x) => x < time!)
        : times.find((x) => x > time!);
    if (t !== undefined) move(t);
  }
  function center() {
    view.current?.map.panTo(view.current.center);
  }
  return (
    <div
      className={[
        "map",
        preview ? "preview" : "public-map",
        wide ? "map-wide" : "",
      ].join(" ")}
    >
      <div ref={el} className="absolute inset-0" />
      {failed && (
        <div className="fallback">
          <Turtle size={55} />
          지도를 불러오지 못했어요.
          <button
            className="chip pointer-events-auto"
            onClick={() => {
              loading = undefined;
              reload((n) => n + 1);
            }}
          >
            지도 다시 불러오기
          </button>
          {(browsing ? selected : p) && (
            <small>
              {(browsing ? selected! : p!).lat.toFixed(4)},{" "}
              {(browsing ? selected! : p!).lng.toFixed(4)}
            </small>
          )}
        </div>
      )}
      <button
        className="round map-size"
        aria-label={wide ? "전체 화면 닫기" : "지도 전체 화면"}
        aria-pressed={wide}
        onClick={() => expand(!wide)}
      >
        {wide ? <Shrink size={19} /> : <Expand size={19} />}
      </button>
      {!!bubbles?.length && !browsing && !past && !preview && (
        <DonationBubble items={bubbles} />
      )}
      {auto && <ShareControl auto={auto} />}
      {!wide &&
        !auto &&
        (preview ? (
          <b className="route">{caption}</b>
        ) : past && !p ? (
          <button className="route" onClick={() => home("트래커")}>
            <ChevronLeft size={16} /> 현재 위치로
          </button>
        ) : (
          !past && (
            <b className="route">
              {empty ? (
                <>
                  <MapPin size={14} /> 공개 위치 없음
                </>
              ) : (
                <>
                  <Flag size={14} /> 서울대 → 강릉
                </>
              )}
            </b>
          )
        ))}
      {!preview && points.some((p) => p.bridge) && (
        <small className="bridge-note">추정 구간</small>
      )}
      {!failed && (
        <>
          <button
            className="round layers"
            aria-label="지도 종류"
            onClick={() => {
              const v = view.current;
              if (v) {
                v.map.setMapTypeId(
                  sky ? v.m.MapTypeId.ROADMAP : v.m.MapTypeId.HYBRID,
                );
                toggle(!sky);
              }
            }}
          >
            <Layers />
          </button>
          {points.length > 1 && !browsing && (
            <button
              className={preview ? "round preview-all" : "round tracker-all"}
              aria-label="전체 경로"
              onClick={fitAll}
            >
              <Maximize2 size={19} />
            </button>
          )}
          {p && !browsing && (!preview || points.length > 1) && (
            <button
              className={preview ? "round preview-latest" : "round locate"}
              aria-label={preview ? "최신 위치" : "김용범 위치"}
              onClick={() => {
                const v = view.current;
                if (!v) return;
                v.map.setLevel(preview ? 4 : 5);
                v.map.setCenter(v.center);
              }}
            >
              <LocateFixed size={20} />
            </button>
          )}
        </>
      )}
      {timeline && !browsing && (
        <button
          className="round time-button"
          aria-label="시간별 보기"
          onClick={() => move(Date.parse(p!.at))}
        >
          <Clock3 />
        </button>
      )}
      {browsing && (
        <section className="mapcard">
          <div className="row justify-between">
            <h3>{stamp(time)}</h3>
            <button onClick={() => move(null)}>
              최근 위치로 <X size={16} />
            </button>
          </div>
          <div className="row">
            <button
              aria-label="이전 보고"
              disabled={time <= Date.parse(points[0].at)}
              onClick={() => step(-1)}
            >
              <ChevronLeft />
            </button>
            <input
              className="timeline-range"
              aria-label="보고 사이 시각"
              type="range"
              min={Date.parse(points[0].at)}
              max={Date.parse(p!.at)}
              step="any"
              value={time}
              onChange={(e) => move(Math.round(+e.target.value))}
            />
            <button
              aria-label="다음 보고"
              disabled={time >= Date.parse(p!.at)}
              onClick={() => step(1)}
            >
              <ChevronRight />
            </button>
          </div>
          {selected ? (
            <>
              <strong>
                {selected.estimated ? "추정 위치" : "보고 위치"}　
                {(selected.meters / 1000).toFixed(2)} km
              </strong>
              <small>
                연결된 두 지점 사이를 일정한 속도로 걸었다고 가정한 추정
                경로입니다.
              </small>
            </>
          ) : (
            <small>
              도보 속도를 벗어났거나 서로 다른 공유 구간 사이에서는 위치를
              추정하지 않습니다.
            </small>
          )}
        </section>
      )}
      {p && !preview && !browsing && !wide && (
        <section className="mapcard journey-summary">
          <button
            className="journey-location"
            aria-label="위치 확대"
            onClick={() => {
              center();
              view.current?.map.setLevel(3);
            }}
          >
            <b>
              <span className={past ? "past-dot" : ""} />
              {place ||
                (past ? "당시 위치" : ended ? "마지막 위치" : "최근 위치")}
            </b>
            <small>
              {past && "댓글 당시 "}
              {stamp(p.at)} · 약 {(p.meters / 1000).toFixed(1)} km
            </small>
          </button>
          <button
            className="primary"
            onClick={() => home(past ? "트래커" : "응원")}
          >
            {past ? (
              <>
                <LocateFixed size={17} />
                {ended ? "마지막" : "현재"} 위치로
              </>
            ) : (
              <>
                <Heart size={17} />
                응원하기
              </>
            )}
          </button>
        </section>
      )}
    </div>
  );
}
export function Tracker({ auto }: { auto?: AutoShare }) {
  const { arg, donations } = useApp(),
    { points, empty, error, bubbles } = useTrack(
      arg.pin,
      donations && !arg.pin,
    );
  return (
    <>
      <MapView
        points={points}
        bubbles={bubbles}
        past={!!arg.pin}
        empty={empty}
        auto={arg.pin ? undefined : auto}
      />
      {error && <small className="notice">위치를 불러오지 못했습니다</small>}
    </>
  );
}
export function Report({ automatic }: { automatic: boolean }) {
  const { now, run, toast, home, me } = useApp();
  const [state, set] = useState<Data>({}),
    [point, preview] = useState<Data>(),
    [locating, busy] = useState(false),
    [issue, problem] = useState(""),
    [yes, consent] = useState(false);
  const refresh = async () => {
    set(await api("sharing"));
    preview(undefined);
    consent(false);
  };
  useEffect(() => {
    run(refresh);
  }, []);
  function locate() {
    preview(undefined);
    consent(false);
    busy(true);
    problem("");
    currentPoint()
      .then(preview)
      .catch((e) => problem(e.message))
      .finally(() => busy(false));
  }
  const action = (a: string, label: string) =>
    run(async () => {
      if (confirm(label + "하시겠어요?")) {
        if (me) forgetSharing(me.id);
        await api(a);
        await refresh();
        toast("처리했습니다");
      }
    });
  return (
    <>
      <Top title="내 위치 보고" />
      <div className="scroll">
        {point ? (
          <MapView points={[point]} preview />
        ) : (
          <div className="empty">
            <Turtle size={70} />
            공유 전 내 위치를 확인하세요
          </div>
        )}
        <div className="stack pad">
          {point && (
            <div>
              <h3 className="row">
                <MapPin />
                {point.lat.toFixed(4)}, {point.lng.toFixed(4)}
              </h3>
              <small>
                {stamp(point.observed)} 확인　정확도 약{" "}
                {Math.round(point.accuracy)} m
              </small>
            </div>
          )}
          {trip(now).open ? (
            state.active ? (
              <>
                <button className="soft" onClick={locate} disabled={locating}>
                  <LocateFixed />
                  {locating
                    ? "위치 확인 중…"
                    : point
                      ? "다시 확인"
                      : "내 위치 확인"}
                </button>
                {issue && (
                  <div role="alert" className="box peach text-sm">
                    {issue}
                  </div>
                )}
                <b>공유 방식</b>
                <div className="box green">
                  {automatic ? "자동 공유가 켜져 있어요" : "이번 위치만 공유"}
                  <small>
                    {automatic
                      ? "여기서 한 번 더 보고할 수 있어요. 자동 공유는 지도에서 끌 수 있어요."
                      : "1회 전송　약 100m 격자"}
                  </small>
                </div>
                <label className="row">
                  <input
                    type="checkbox"
                    checked={yes}
                    onChange={(e) => consent(e.target.checked)}
                  />
                  이 위치는 보고 즉시 링크를 아는 누구나 볼 수 있고 여정이 끝난
                  뒤에도 공개됩니다. 이에 동의합니다.
                </label>
                <button
                  disabled={!point || !yes}
                  className="primary"
                  onClick={() =>
                    run(async () => {
                      await api("report", {
                        ...point,
                        consent: yes ? "immediate" : false,
                        version: state.version,
                      });
                      home("트래커");
                      toast("위치를 공개했습니다");
                    })
                  }
                >
                  <MapPin />
                  위치 보고
                </button>
                <button onClick={() => action("stop", "새 위치 공유를 중단")}>
                  <EyeOff /> 위치 공유 중단
                </button>
              </>
            ) : (
              state.active === false && (
                <button
                  className="primary"
                  onClick={() => action("resume", "새 위치 공유를 재개")}
                >
                  공유 재개
                </button>
              )
            )
          ) : (
            <b>위치 보고 기간이 아닙니다</b>
          )}
          <button
            className="danger"
            onClick={() =>
              action("hide", "기존 경로와 핀을 모두 숨기고 공유를 중단")
            }
          >
            긴급 숨김
          </button>
          <small>
            공유를 중단해도 공개된 위치는 남습니다. 긴급 숨김은 이전 위치도 모두
            숨깁니다. 이미 저장된 정보는 회수할 수 없습니다.
          </small>
        </div>
      </div>
    </>
  );
}
