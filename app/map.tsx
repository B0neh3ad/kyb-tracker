"use client";
import { useEffect, useRef, useState } from "react";
import {
  Layers,
  LocateFixed,
  Footprints,
  Heart,
  Flag,
  MapPin,
  EyeOff,
  X,
  ChevronRight,
} from "lucide-react";
import { api, Data, Top, Turtle, useApp } from "./ui";
import { snap, stamp, trip } from "../lib/trip";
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
export function useTrack(pin?: string) {
  const [points, set] = useState<Data[]>([]),
    [error, fail] = useState(false);
  useEffect(() => {
    let live = true,
      version = "",
      seq = 0;
    set([]);
    const sync = async () => {
      const i = ++seq;
      if (document.hidden) {
        set([]);
        version = "";
        return;
      }
      try {
        const data = await api("track", { pin, version });
        if (!live || seq !== i) return;
        fail(false);
        if (!data.unchanged) {
          version = data.points.at(-1)?.id;
          set(data.points);
        }
      } catch {
        if (live && seq === i) {
          version = "";
          fail(true);
          set([]);
        }
      }
    };
    sync();
    const timer = setInterval(sync, 60000);
    document.addEventListener("visibilitychange", sync);
    return () => {
      live = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [pin]);
  return { points, error };
}
export function MapView({
  points,
  past = false,
  preview = false,
}: {
  points: Data[];
  past?: boolean;
  preview?: boolean;
}) {
  const el = useRef<HTMLDivElement>(null),
    view = useRef<any>(null);
  const [failed, fail] = useState(false),
    [place, set] = useState(""),
    [sky, toggle] = useState(false);
  const { home, now } = useApp();
  const p = points.at(-1),
    ended = trip(now).ended;
  useEffect(() => {
    let live = true;
    set("");
    const node = el.current!;
    node.replaceChildren();
    view.current = null;
    sdk()
      .then((m) => {
        if (!live) return;
        const pos = (v: any) => new m.LatLng(v.lat, v.lng);
        const center = p ? pos(p) : new m.LatLng(37.46, 126.952);
        const map = new m.Map(node, { center, level: p ? 5 : 9 });
        view.current = { map, center, m };
        const lines = new Map<number, any[]>();
        points.forEach((v) => {
          if (!lines.has(v.segment)) lines.set(v.segment, []);
          lines.get(v.segment)!.push(pos(v));
        });
        lines.forEach((path) => {
          if (path.length > 1)
            for (const [weight, color] of [
              [11, "#fff"],
              [7, "#117a51"],
            ] as const)
              new m.Polyline({
                map,
                path,
                strokeWeight: weight,
                strokeColor: color,
                strokeOpacity: 1,
                strokeStyle: "solid",
              });
        });
        if (p) {
          const marker = document.createElement("div");
          marker.className = past ? "marker past" : "marker";
          marker.innerHTML = past
            ? "<strong>댓글 당시</strong><i></i>"
            : '<img src="/turtle.svg" width="58" alt="김용범"/><i></i>';
          new m.CustomOverlay({
            map,
            position: center,
            content: marker,
            yAnchor: 0.86,
          });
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
      node.replaceChildren();
    };
  }, [p, past]);
  function center() {
    view.current?.map.panTo(view.current.center);
  }
  return (
    <div className={"map " + (preview ? "preview" : "")}>
      <div ref={el} className="absolute inset-0" />
      {failed && (
        <div className="fallback">
          <Turtle size={55} />
          카카오맵 준비 중
          {p && (
            <small>
              {p.lat.toFixed(4)}, {p.lng.toFixed(4)}
            </small>
          )}
        </div>
      )}
      {preview ? (
        <b className="route">공유 전 미리보기</b>
      ) : (
        !past && (
          <b className="route">
            <Flag size={16} /> 서울대　→　동해
          </b>
        )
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
          {!preview && (
            <button
              className="round locate"
              aria-label="김용범 위치"
              onClick={center}
            >
              <LocateFixed />
            </button>
          )}
        </>
      )}
      {!preview && (
        <section className="mapcard">
          <div className="row justify-between">
            <div>
              <small>
                <strong className={past ? "pastlabel" : ""}>
                  {past ? "당시 용범이 위치" : "● 최근 위치"}
                </strong>
                　
                {p
                  ? stamp(p.at) + " 보고"
                  : ended
                    ? "여정 종료"
                    : "서울대 → 동해"}
              </small>
              <h2>
                {p
                  ? place ||
                    (past
                      ? "당시 위치"
                      : ended
                        ? "마지막 위치"
                        : "최근 공개 위치")
                  : past
                    ? "공개된 위치가 없어요"
                    : "첫 위치 보고를 기다리고 있어요"}
              </h2>
            </div>
            {past ? (
              <button aria-label="닫기" onClick={() => home("트래커")}>
                <X />
              </button>
            ) : (
              p && (
                <button
                  aria-label="위치 확대"
                  onClick={() => {
                    center();
                    view.current?.map.setLevel(3);
                  }}
                >
                  <ChevronRight />
                </button>
              )
            )}
          </div>
          <div className="row justify-between border-t pt-3 mt-4">
            <b className="row text-lg" title="추정 거리">
              <Footprints />
              {p ? (p.meters / 1000).toFixed(1) : "—"} km
            </b>
            <button
              className="primary"
              onClick={() => home(past ? "트래커" : "응원")}
            >
              {past ? (
                <>
                  <LocateFixed />
                  {ended ? "마지막" : "현재"} 위치로
                </>
              ) : (
                <>
                  <Heart />
                  응원하기
                </>
              )}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
export function Tracker() {
  const { arg } = useApp(),
    { points, error } = useTrack(arg.pin);
  return (
    <>
      <MapView points={points} past={!!arg.pin} />
      {error && <small className="notice">위치를 불러오지 못했습니다</small>}
    </>
  );
}
export function Report() {
  const { now, run, toast, home } = useApp();
  const [state, set] = useState<Data>({}),
    [point, preview] = useState<Data>(),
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
    if (!navigator.geolocation) return toast("위치를 지원하지 않는 기기입니다");
    navigator.geolocation.getCurrentPosition(
      ({ coords: c, timestamp }) => {
        if (c.accuracy > 100)
          return toast("정확도가 낮습니다. 야외에서 다시 시도해 주세요");
        preview({
          ...snap({ lat: c.latitude, lng: c.longitude }),
          accuracy: c.accuracy,
          observed: Math.floor(timestamp),
          id: crypto.randomUUID(),
        });
      },
      () => toast("위치를 가져올 수 없습니다. 위치 권한을 확인해 주세요"),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  }
  const action = (a: string, label: string) =>
    run(async () => {
      if (confirm(label + "하시겠어요?")) {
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
                <button className="soft" onClick={locate}>
                  <LocateFixed />
                  {point ? "다시 확인" : "내 위치 확인"}
                </button>
                <b>공유 방식</b>
                <div className="box green">
                  이번 위치만 공유 <small>1회 전송　약 100m 격자</small>
                </div>
                <label className="row">
                  <input
                    type="checkbox"
                    checked={yes}
                    onChange={(e) => consent(e.target.checked)}
                  />
                  이 위치는 10분 뒤부터 링크를 아는 누구나 볼 수 있고 여정이
                  끝난 뒤에도 공개됩니다. 이에 동의합니다.
                </label>
                <button
                  disabled={!point || !yes}
                  className="primary"
                  onClick={() =>
                    run(async () => {
                      await api("report", {
                        ...point,
                        consent: yes,
                        version: state.version,
                      });
                      home("트래커");
                      toast("접수했습니다. 10분 뒤 공개됩니다");
                    })
                  }
                >
                  <MapPin />
                  위치 보고
                </button>
                <button
                  onClick={() =>
                    action("stop", "공유를 중단하고 대기 중인 위치를 취소")
                  }
                >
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
            중단하면 대기 중인 보고가 취소됩니다. 긴급 숨김은 이전 위치도 모두
            숨깁니다. 이미 저장된 정보는 회수할 수 없습니다.
          </small>
        </div>
      </div>
    </>
  );
}
