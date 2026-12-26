"use client";
import { useEffect, useMemo, useState } from "react";
import { LocateFixed, Pause, Route, Undo2 } from "lucide-react";
import { pathFrom, type PathPoint, type Sample } from "../lib/path";
import { roadBetween } from "../lib/walk-routes";
import { snap, start as tripStart, type Geo } from "../lib/trip";
import { currentPoint } from "./auto-share";
import { MapView } from "./map";
import { useRouteTests } from "./route-tests";
import { Switch, Top, useApp } from "./ui";

type Trial = {
  samples: (Sample & { report?: boolean })[];
  notes: { id: string; point: string; body: string; at: string }[];
};
const empty: Trial = { samples: [], notes: [] };
const posePreviewPoint: PathPoint = {
  id: "turtle-pose-preview",
  lat: 37.46,
  lng: 126.952,
  at: new Date(tripStart).toISOString(),
  segment: 0,
  meters: 0,
};

// The admin preview reuses the live turtle's artwork and step animation.
const tiredTurtle = `<svg class="walking tired-turtle-preview" style="--stride:1.85s" viewBox="0 0 160 160" width="58" height="58" role="img" aria-label="다친 채 걷는 거북이"
    stroke="#133d34" stroke-width="4.8" stroke-linejoin="round" stroke-linecap="round">
  <g transform="translate(-7 5) rotate(10 77 105)">
    <g class="rear-leg">
      <use href="/turtle.svg#rear-leg"/>
      <path d="m33 128 15 6-4 5-14-6z" fill="#fff2d4" stroke="#775439" stroke-width="2"/>
      <path d="m32 132 15 6" stroke="#be8d5d" stroke-width="1.6"/>
    </g>
    <g class="front-leg" transform="rotate(-15 70 116)">
      <use href="/turtle.svg#front-leg"/>
    </g>
    <use href="/turtle.svg#body"/>
    <path d="m32 80 7 5m-9 2 6 5m-3 13 7 4m-3-8 6 4" stroke="#b8ae84" stroke-width="3" fill="none"/>
    <g transform="rotate(17 59 105)" stroke="#775439" stroke-width="1.8">
      <rect x="47" y="101" width="23" height="9" rx="3" fill="#ffe4ac"/>
      <path d="M55 103v5m7-5v5" stroke="#be8d5d"/>
    </g>
    <use href="/turtle.svg#pole" transform="rotate(-9 135 140)"/>
    <use href="/turtle.svg#arm" transform="translate(-1 3) rotate(-4 100 109)"/>
    <path d="m107 105 4 11 6-1-4-11z" fill="#fff2d4" stroke="#775439" stroke-width="1.8"/>
    <g transform="translate(2 3) rotate(2 99 82)">
      <use href="/turtle.svg#head"/>
      <path d="M95 83q9 1 18-1v11H95z" fill="#A9EABF" stroke="none"/>
      <path d="m79 63 10 3m26-2 10-4m-26 28q5-3 11-1" fill="none" stroke-width="3.2"/>
      <g transform="rotate(-19 74 86)" stroke="#775439" stroke-width="2">
        <rect x="64" y="81" width="20" height="10" rx="3.5" fill="#ffe4ac"/>
        <path d="M71 83v6m6-6v6" stroke="#be8d5d"/>
      </g>
      <path d="m127 84 3 4m1-6 3 4" stroke="#965345" stroke-width="2.1" fill="none"/>
    </g>
  </g>
</svg>`;

function restore(key: string): Trial {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) || "null");
    if (Array.isArray(saved?.samples) && Array.isArray(saved?.notes))
      return saved;
  } catch {}
  return empty;
}

export function TestMap() {
  const { me, go, toast } = useApp();
  const key = "kyb:test-map:v1:" + me!.id;
  const [trial, setTrial] = useState(() => restore(key));
  const { routes } = useRouteTests();
  const [active, start] = useState(false);
  const [pose, setPose] = useState<"normal" | "sleeping" | "tired">("normal");
  const [locating, busy] = useState(false);
  const [unsaved, warn] = useState(false);
  const { samples, notes } = trial;
  const points = useMemo(
    () =>
      pathFrom(samples, (a, b, anchor) =>
        a.report && b.report ? roadBetween(a, b, anchor) : undefined,
      ),
    [samples],
  );
  const last = samples.at(-1);
  useEffect(() => {
    try {
      if (trial.samples.length)
        sessionStorage.setItem(key, JSON.stringify(trial));
      else sessionStorage.removeItem(key);
      warn(false);
    } catch {
      warn(true);
    }
  }, [key, trial]);

  function add(position: Geo) {
    const coords = snap(position);
    const id = crypto.randomUUID();
    const now = Date.now();
    setTrial((prev) => {
      const p = prev.samples.at(-1);
      if (p?.lat === coords.lat && p.lng === coords.lng) return prev;
      const at = new Date(
        Math.max(now, p ? Date.parse(p.at) + 1000 : now),
      ).toISOString();
      return {
        ...prev,
        samples: [
          ...prev.samples,
          { ...coords, id, at, segment: p?.segment ?? 0, report: true },
        ],
      };
    });
  }

  // Test GPS stays in the tab. Never start the owner's background reporter.
  useEffect(() => {
    if (!active) return;
    let closed = false,
      pending = false;
    async function locate() {
      if (document.hidden || pending) return;
      pending = true;
      busy(true);
      try {
        const fix = await currentPoint();
        if (!closed && !document.hidden) add(fix);
      } catch (e) {
        if (!closed) {
          start(false);
          toast(e instanceof Error ? e.message : "위치를 확인할 수 없어요");
        }
      } finally {
        pending = false;
        if (!closed) busy(false);
      }
    }
    locate();
    const timer = setInterval(locate, 60000);
    document.addEventListener("visibilitychange", locate);
    return () => {
      closed = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", locate);
    };
  }, [active]);

  function replace(next: Trial) {
    if (
      samples.length &&
      !confirm(
        "이 탭의 테스트 지점과 한마디를 지울까요? 저장한 원본 경로는 남아요.",
      )
    )
      return;
    start(false);
    setTrial(next);
  }

  return (
    <>
      <Top
        title="테스트 지도"
        right={
          <button
            className="chip test-route-link"
            onClick={() => go("경로 테스트")}
          >
            <Route size={16} />
            경로 테스트
          </button>
        }
      />
      <div className="test-tools">
        <div className="row">
          <select
            aria-label="테스트 경로 불러오기"
            value=""
            disabled={!routes.length}
            onChange={(e) => {
              const route = routes.find((r) => r.id === e.target.value);
              if (route)
                replace({
                  samples:
                    route.kind === "직접 입력"
                      ? route.samples.map((p) => ({ ...p, report: true }))
                      : route.samples,
                  notes: [],
                });
            }}
          >
            <option value="">
              {routes.length ? "저장한 경로 불러오기" : "저장한 경로 없음"}
            </option>
            {routes.map((route) => (
              <option key={route.id} value={route.id}>
                {route.name}
              </option>
            ))}
          </select>
          <button
            aria-label="마지막 지점 삭제"
            disabled={!last}
            onClick={() => {
              start(false);
              setTrial({
                samples: samples.slice(0, -1),
                notes: notes.filter((n) => n.point !== last?.id),
              });
            }}
          >
            <Undo2 size={18} />
          </button>
          <button disabled={!last && !active} onClick={() => replace(empty)}>
            초기화
          </button>
        </div>
        <div className="grid grid-cols-2 gap-3 text-sm">
          <Switch
            label="잠든 모습 보기"
            value={pose === "sleeping"}
            set={(visible) => setPose(visible ? "sleeping" : "normal")}
          />
          <Switch
            label="지친 모습 보기"
            value={pose === "tired"}
            set={(visible) => setPose(visible ? "tired" : "normal")}
          />
        </div>
        <small>
          {unsaved
            ? "탭 저장 실패 · 이 화면을 나가면 변경사항이 사라져요"
            : "비공개 · 이 탭에만 저장 · 지도를 눌러 위치 추가"}
        </small>
      </div>
      <MapView
        points={
          pose !== "normal" && !points.length ? [posePreviewPoint] : points
        }
        notes={notes}
        pick={(p) => {
          start(false);
          add(p);
        }}
        test={{
          sleeping: pose === "sleeping",
          turtlePreview: pose === "tired" ? tiredTurtle : undefined,
          writeNote(body) {
            if (!last)
              throw Error("먼저 지도를 누르거나 위치 공유를 켜 주세요.");
            const item = {
              id: crypto.randomUUID(),
              point: last.id,
              body,
              at: new Date().toISOString(),
            };
            setTrial((prev) => ({ ...prev, notes: [item, ...prev.notes] }));
          },
          deleteNote(id) {
            setTrial((prev) => ({
              ...prev,
              notes: prev.notes.filter((n) => n.id !== id),
            }));
          },
          controls: (
            <>
              <b className="test-indicator">비공개 테스트</b>
              <div className="auto-share">
                <div className="row">
                  <button onClick={() => start(!active)}>
                    {active ? <Pause size={16} /> : <LocateFixed size={16} />}
                    {active
                      ? locating
                        ? "위치 확인 중 · 중지"
                        : "공유 중지"
                      : "위치 공유 테스트"}
                  </button>
                </div>
              </div>
            </>
          ),
        }}
      />
    </>
  );
}
