import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Expand, Flag, X } from "lucide-react";
import { dayRoutes, type DayRoute } from "../lib/day-routes";
import { destination, walks } from "../lib/itinerary";
import type { PathPoint } from "../lib/path";
import { day, stamp, start, type Geo } from "../lib/trip";
import { sdk, useTrack } from "./map";
import { useApp } from "./ui";

type View = { maps: any; map: any };
const end = walks.length - 1;
function endpoints(route: DayRoute) {
  const first = route.recorded[0]?.[0] ?? route.planned[0];
  const last = route.planned.at(-1) ?? route.recorded.at(-1)?.at(-1);
  return first && last ? [first, last] : [];
}

function draw({ maps, map }: View, days: DayRoute[], index: number) {
  const layers: any[] = [];
  const all = new maps.LatLngBounds(),
    section = new maps.LatLngBounds();
  function line(points: Geo[], active: boolean, planned: boolean) {
    if (!points.length) return;
    const path = points.map((p) => {
      const pos = new maps.LatLng(p.lat, p.lng);
      all.extend(pos);
      if (active) section.extend(pos);
      return pos;
    });
    if (path.length < 2) return;
    const weight = active ? 8 : 5;
    const paint = (
      strokeColor: string,
      strokeWeight: number,
      strokeOpacity: number,
      z: number,
      dashed = false,
    ) => {
      layers.push(
        new maps.Polyline({
          map,
          path,
          strokeWeight,
          strokeColor,
          strokeOpacity,
          strokeStyle: dashed ? "shortdash" : "solid",
          zIndex: (active ? 10 : 1) + z,
        }),
      );
    };
    paint("#fff", weight + 3, active ? 0.97 : 0.63, 0);
    if (planned) paint("#ffc993", active ? 5 : 3, active ? 0.65 : 0.24, 1);
    paint(
      planned ? "#e9620a" : "#08754d",
      planned ? weight - 1 : weight,
      active ? 1 : planned ? 0.52 : 0.42,
      2,
      planned,
    );
  }
  days.forEach((route, i) => {
    for (const path of route.recorded) line(path, i === index, false);
    line(route.planned, i === index, true);
  });
  return {
    all,
    section,
    clear: () => layers.forEach((layer) => layer.setMap(null)),
  };
}

function Pins({
  view,
  days,
  index,
  last,
  full,
}: {
  view: View;
  days: DayRoute[];
  index: number;
  last?: PathPoint;
  full: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [outside, setOutside] = useState(false);
  const names = walks[index][0].split(" → ");
  const current = days[index];
  const past = !current.planned.length;
  const pins = [
    ...endpoints(current).map((point, i) => ({
      point,
      active: true,
      finish: !!i,
      name:
        full && (i ? index !== end : index !== 0)
          ? ""
          : past && index !== 0 && index !== end
            ? i
              ? "마지막 기록"
              : "첫 기록"
            : names.at(i ? -1 : 0),
    })),
    {
      point: index !== 0 && endpoints(days[0])[0],
      active: false,
      name: "서울대 정문",
      finish: false,
    },
    {
      point: index !== end && endpoints(days[end])[1],
      active: false,
      name: destination,
      finish: true,
    },
  ].filter((p) => p.point);
  const [date, time] = last ? stamp(last.at).split(/\s+/) : [];
  const { maps, map } = view;
  useEffect(() => {
    const node = root.current!;
    let frame = 0;
    function place() {
      frame = 0;
      const projection = map.getProjection();
      const w = node.clientWidth,
        h = node.clientHeight;
      const occupied: number[][] = [];
      function position(el: HTMLElement, point: Geo) {
        const { x, y } = projection.containerPointFromCoords(
          new maps.LatLng(point.lat, point.lng),
        );
        el.style.transform = "translate(" + x + "px," + y + "px)";
        return { x, y };
      }
      if (last) {
        const marker = node.querySelector<HTMLElement>(".day-current")!;
        const { x, y } = position(marker, last);
        const tip = marker.querySelector<HTMLElement>(".report-time")!;
        const half = tip.offsetWidth / 2;
        const shift = Math.min(w - half - 6, Math.max(half + 6, x)) - x;
        tip.style.setProperty("--shift", shift + "px");
        const off = x < 15 || x > w - 15 || y < 60 || y > h - 50;
        setOutside(off);
        tip.style.visibility = off ? "hidden" : "visible";
        occupied.push(
          [x - 24, y - 59, x + 24, y + 14],
          [x + shift - half, y + 14, x + shift + half, y + 50],
        );
      }
      node.querySelectorAll<HTMLElement>(".day-stop").forEach((el, i) => {
        const { x, y } = position(el, pins[i].point as Geo);
        const label = el.querySelector("b");
        if (!label) return;
        label.style.visibility = "hidden";
        if (x < 0 || y < 0 || x > w || y > h) return;
        const a = label.offsetWidth / 2,
          b = label.offsetHeight / 2;
        const dir = pins[i].finish ? -1 : 1;
        for (const dy of [26 * dir, -26 * dir, 52 * dir, -52 * dir]) {
          const cx = Math.min(w - a - 6, Math.max(a + 6, x)),
            cy = y + dy;
          if (
            cy - b < 0 ||
            cy + b > h ||
            occupied.some(
              ([l, t, r, u]) =>
                l < cx + a + 4 &&
                r > cx - a - 4 &&
                t < cy + b + 4 &&
                u > cy - b - 4,
            )
          )
            continue;
          label.style.left = cx - x + "px";
          label.style.top = dy + "px";
          label.style.visibility = "visible";
          occupied.push([cx - a, cy - b, cx + a, cy + b]);
          break;
        }
      });
    }
    function update() {
      if (!frame) frame = requestAnimationFrame(place);
    }
    place();
    maps.event.addListener(map, "bounds_changed", update);
    maps.event.addListener(map, "idle", update);
    return () => {
      maps.event.removeListener(map, "bounds_changed", update);
      maps.event.removeListener(map, "idle", update);
      cancelAnimationFrame(frame);
    };
  }, [view, last, days, index, full]);
  return (
    <>
      <div className="day-pins" ref={root}>
        {pins.map((p, i) => (
          <div
            className="day-stop"
            key={i}
            data-kind={!p.active ? "muted" : past ? "past" : "plan"}
          >
            {p.name && (
              <b>
                {p.finish && <Flag size={13} />}
                {p.name}
              </b>
            )}
          </div>
        ))}
        {last && (
          <div className="day-current">
            <img src="/turtle.svg" alt="최근 공개 위치" />
            <div className="report-time" data-side="below">
              <small>{date}</small>
              {time}
            </div>
          </div>
        )}
      </div>
      {last && outside && (
        <button
          className="day-locate"
          aria-label="최근 공개 위치로 이동"
          onClick={() => map.setCenter(new maps.LatLng(last.lat, last.lng))}
        >
          <img src="/turtle.svg" alt="" />
        </button>
      )}
    </>
  );
}

export default function DayMap({
  initial,
  today,
  back,
  close,
}: {
  initial: number;
  today: number;
  back: () => void;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>();
  const [failed, fail] = useState(false);
  const [index, select] = useState(initial);
  const [full, scope] = useState(true);
  const fit = useRef<() => void>(() => {});
  const bounds = useRef<{ all: any; section: any } | null>(null);
  const { liveTrack } = useApp();
  const fallback = useTrack(undefined, false, false, !liveTrack);
  const { points, pending, error, retry } = liveTrack ?? fallback;
  const { days, last } = useMemo(
    () => dayRoutes(points as PathPoint[], today),
    [points, today],
  );
  const route = days[index];
  const available = !!endpoints(route).length;
  const [name, km] = walks[index];
  const at = start + index * day;
  const status = pending
    ? "확인 중"
    : !available
      ? "경로 없음"
      : !route.planned.length
        ? "지나온 구간"
        : index === today
          ? "오늘의 구간"
          : "예정 구간";

  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    let live = true;
    sdk()
      .then((maps) => {
        if (!live) return;
        const map = new maps.Map(canvas.current, {
          center: new maps.LatLng(37.57, 128),
          level: 12,
        });
        setView({ maps, map });
      })
      .catch(() => {
        if (live) fail(true);
      });
    return () => {
      live = false;
      el.close();
    };
  }, []);
  useEffect(() => {
    if (!view || pending) return;
    const lines = draw(view, days, index);
    bounds.current = lines;
    return () => {
      lines.clear();
      bounds.current = null;
    };
  }, [view, days, index, pending]);

  // A fresh report updates the lines but should not undo a manual pan.
  useEffect(() => {
    if (!view || pending) return;
    const { map } = view;
    const node = canvas.current!;
    const overview = full || !available;
    fit.current = () => {
      const lines = bounds.current;
      if (!lines) return;
      map.relayout();
      const pad = Math.min(100, Math.floor(node.clientHeight / 4));
      const side = overview ? 15 : 44;
      map.setBounds(overview ? lines.all : lines.section, pad, side, pad, side);
    };
    const resize = new ResizeObserver(() => fit.current());
    resize.observe(node);
    return () => resize.disconnect();
  }, [view, index, full, pending, available]);
  return (
    <dialog
      className="day-map"
      ref={dialog}
      aria-label="날짜별 경로"
      onCancel={back}
    >
      <div className="day-title">
        <button onClick={back}>
          <ChevronLeft size={16} />
          전체 여정
        </button>
        <h3>날짜별 경로</h3>
        <button aria-label="날짜별 경로 닫기" onClick={close}>
          <X size={20} />
        </button>
      </div>
      <div className="day-stage">
        <div className="absolute inset-0" ref={canvas} />
        {failed ? (
          <div className="empty relative h-full">
            지도를 불러오지 못했어요.
            <button onClick={back}>전체 여정으로 돌아가기</button>
          </div>
        ) : !view || pending ? (
          <div className="empty relative h-full" role="status">
            경로를 불러오는 중이에요.
          </div>
        ) : (
          <>
            <Pins
              view={view}
              days={days}
              index={index}
              last={last}
              full={full}
            />
            <div className="day-legend">
              {error ? (
                <button onClick={retry}>기록 다시 불러오기</button>
              ) : last ? (
                <span>진행 경로</span>
              ) : (
                "공개 기록 없음"
              )}
              <span>계획 경로</span>
            </div>
            <div className="day-scope">
              <button
                aria-pressed={full}
                onClick={() => {
                  scope(true);
                  if (full) fit.current();
                }}
              >
                전체 경로
              </button>
              <button
                disabled={!available}
                aria-pressed={!full}
                onClick={() => {
                  scope(false);
                  if (!full) fit.current();
                }}
              >
                선택 구간
              </button>
            </div>
            <button
              className="day-fit"
              aria-label="경로 다시 맞추기"
              onClick={() => fit.current()}
            >
              <Expand size={18} />
            </button>
          </>
        )}
      </div>
      <div className="day-info">
        <div className="row justify-between">
          <button
            aria-label="이전 날짜"
            disabled={!index}
            onClick={() => select(index - 1)}
          >
            <ChevronLeft size={16} />
          </button>
          <b aria-live="polite">
            DAY {index + 1}　{stamp(at).slice(0, 5)} (
            {"일월화수목금토"[new Date(at + 9 * 3600000).getUTCDay()]}){" "}
            <small>
              {route.estimated ? "추정 구간 포함 · " : ""}
              {status}
            </small>
          </b>
          <button
            aria-label="다음 날짜"
            disabled={index === end}
            onClick={() => select(index + 1)}
          >
            <ChevronRight size={16} />
          </button>
        </div>
        <div className="row justify-between">
          <b>{name}</b>
          <b>
            <small>계획</small> {km} km
          </b>
        </div>
      </div>
    </dialog>
  );
}
