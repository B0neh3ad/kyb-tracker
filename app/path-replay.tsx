"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { SkipForward } from "lucide-react";
import type { PathPoint } from "../lib/path";
import { distance, stamp, type Geo } from "../lib/trip";
import type { Data } from "./ui";

const rates = [0.25, 0.5, 1, 2, 4];
const initialZoomMs = 400;
const arrivalMs = 900;
// Leave a little headroom for the next frame and the handoff to the live map.
const maxTravelMs = 10000 - initialZoomMs - arrivalMs - 300;

type Frame = Geo & { at: number; meters: number; progress: number };

// Follow the stored road geometry. Reports overlaid on a GPX are markers,
// not extra detours. Keep a selected marker as the exact departure point.
function buildFrames(points: PathPoint[]) {
  const start = points[0];
  const end = points.at(-1)!;
  const origin = Date.parse(start.at);
  const duration = Math.max(0, Date.parse(end.at) - origin);
  const total = Math.max(0, end.meters - start.meters);
  const frames: Frame[] = [
    { lat: start.lat, lng: start.lng, at: origin, meters: 0, progress: 0 },
  ];
  let previous = start;
  for (const point of points.slice(1)) {
    if (point.markerOnly && point !== end) continue;
    const path = previous.markerOnly ? [point] : [...(point.via ?? []), point];
    const before = Date.parse(previous.at);
    const gap = Date.parse(point.at) - before;
    const step = point.meters - previous.meters;
    let length = 0;
    for (let i = 0; i < path.length; i++) {
      const vertex = path[i];
      length += distance(i ? path[i - 1] : previous, vertex);
      const fraction =
        i === path.length - 1 || !step ? 1 : Math.min(1, length / step);
      const meters = previous.meters - start.meters + step * fraction;
      const at = before + gap * fraction;
      // Give long rest stops a little screen time without stalling overnight.
      const movement = total ? meters / total : 0;
      const elapsed = duration ? (at - origin) / duration : movement;
      const progress = total ? movement * 0.85 + elapsed * 0.15 : elapsed;
      frames.push({ lat: vertex.lat, lng: vertex.lng, at, meters, progress });
    }
    previous = point;
  }
  return frames;
}

function elapsedTime(ms: number) {
  const mins = Math.floor(ms / 60000);
  const days = Math.floor(mins / 1440),
    hours = Math.floor(mins / 60) % 24;
  if (!mins) return Math.max(0, Math.floor(ms / 1000)) + "초";
  return [
    days && days + "일",
    hours && hours + "시간",
    mins % 60 && (mins % 60) + "분",
  ]
    .filter(Boolean)
    .join(" ");
}
function lengthLabel(meters: number) {
  return meters < 1000
    ? Math.round(meters) + " m"
    : (meters / 1000).toFixed(1) + " km";
}

export function PathReplay({
  view,
  points,
  turtle,
  finish,
}: {
  view: Data;
  points: PathPoint[];
  turtle: string;
  finish: () => void;
}) {
  const frames = useMemo(() => buildFrames(points), [points]);
  const [current, update] = useState(frames[0]);
  const first = frames[0],
    last = frames.at(-1)!;
  const done = useEffectEvent(finish);
  const [rate, setRate] = useState(1);
  // Anchor each change to the playback position reached at the old rate.
  // The map, trail, and animation frame loop stay mounted.
  const clock = useRef({ start: 0, elapsed: 0, rate: 1 });
  function changeRate(next: number) {
    const c = clock.current;
    const now = Math.max(c.start, performance.now());
    c.elapsed += (now - c.start) * c.rate;
    c.start = now;
    c.rate = next;
    setRate(next);
  }
  useEffect(() => {
    const { map, m, canvas } = view;
    const pos = (v: Geo) => new m.LatLng(v.lat, v.lng);
    const vertices = frames.map(pos);
    const pin = document.createElement("div");
    pin.className = "marker";
    pin.innerHTML = turtle + "<i></i>";
    const walker = new m.CustomOverlay({
      map,
      position: vertices[0],
      content: pin,
      zIndex: 13,
      yAnchor: 0.86,
    });
    const lines: Data[] = [];
    const makeLine = (
      path: unknown[],
      color: string,
      weight: number,
      opacity: number,
    ) => {
      const line = new m.Polyline({
        map,
        path,
        strokeColor: color,
        strokeWeight: weight,
        strokeOpacity: opacity,
      });
      lines.push(line);
      return line;
    };
    makeLine(vertices, "#275f51", 5, 0.25);
    // Limit the number of vertices redrawn each frame for multi-day routes.
    const highlight = () => [
      makeLine(vertices.slice(0, 2), "#ffffff", 10, 0.95),
      makeLine(vertices.slice(0, 2), "#118454", 6, 1),
    ];
    let trail = highlight();
    const width = Math.max(
      270,
      Math.min(canvas.clientWidth, canvas.clientHeight),
    );
    const level = Math.max(
      4,
      Math.min(12, Math.ceil(Math.log2(last.meters / (width * 3))) + 1),
    );
    map.setCenter(vertices[0]);
    if (map.getLevel() !== level)
      map.setLevel(level, { animate: { duration: 350 } });
    const runtime = Math.min(maxTravelMs, 3000 + Math.sqrt(last.meters) * 24);
    let index = 1,
      chunk = 0,
      request = 0,
      lastUpdate = -Infinity;
    const begin = performance.now() + initialZoomMs;
    clock.current.start = begin;
    clock.current.elapsed = 0;

    function tick(now: number) {
      const c = clock.current;
      const elapsed = c.elapsed + Math.max(0, now - c.start) * c.rate;
      const t = Math.min(1, elapsed / runtime);
      const progress = t * t * (3 - 2 * t);
      while (index < frames.length - 1 && frames[index].progress <= progress)
        index++;
      const a = frames[index - 1],
        b = frames[index];
      const f =
        b.progress > a.progress
          ? (progress - a.progress) / (b.progress - a.progress)
          : t;
      const frame = {
        lat: a.lat + (b.lat - a.lat) * f,
        lng: a.lng + (b.lng - a.lng) * f,
        at: a.at + (b.at - a.at) * f,
        meters: a.meters + (b.meters - a.meters) * f,
        progress,
      };
      const position = pos(frame);
      while (index - chunk > 128) {
        const path = vertices.slice(chunk, chunk + 129);
        for (const line of trail) line.setPath(path);
        chunk += 128;
        trail = highlight();
      }
      const drawn = vertices.slice(chunk, index);
      drawn.push(position);
      for (const line of trail) line.setPath(drawn);
      if (b.lng !== a.lng) pin.classList.toggle("west", b.lng < a.lng);
      walker.setPosition(position);
      if (now >= begin) map.setCenter(position);
      if (now - lastUpdate >= 65 || t === 1) {
        update(frame);
        lastUpdate = now;
      }
      if (t === 1) {
        if (map.getLevel() !== 5)
          map.setLevel(5, { animate: { duration: 400 } });
        returnTimer = window.setTimeout(() => done(), arrivalMs);
      } else request = requestAnimationFrame(tick);
    }
    let returnTimer = 0;
    request = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(request);
      clearTimeout(returnTimer);
      for (const line of lines) line.setMap(null);
      walker.setMap(null);
      view.manual = false;
    };
  }, [view, frames, last, turtle]);
  const complete = current.progress >= 1;
  return (
    <section className="mapcard replay-card" aria-label="이동 경로 재생">
      <div className="row">
        <div className="grow">
          <small>
            {stamp(first.at)} → {stamp(current.at)}
          </small>
          <strong>
            {lengthLabel(current.meters)} 이동 ·{" "}
            {elapsedTime(current.at - first.at)} 경과
          </strong>
        </div>
        <button type="button" onClick={finish}>
          {complete ? "도착" : "건너뛰기"}
          <SkipForward size={15} />
        </button>
      </div>
      <progress
        aria-label="경로 재생 진행률"
        max={1}
        value={current.progress}
      />
      <div
        className="replay-speeds"
        role="group"
        aria-label="기본 재생 속도 기준 배속"
      >
        {rates.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={rate === value}
            aria-label={value + "배속"}
            disabled={complete}
            onClick={() => changeRate(value)}
          >
            {value}×
          </button>
        ))}
      </div>
    </section>
  );
}
