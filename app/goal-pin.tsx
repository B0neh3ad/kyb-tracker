import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Flag, X } from "lucide-react";
import type { DailyGoal } from "../lib/daily-goal";
import { departure } from "../lib/itinerary";
import { day, stamp, start, type Geo } from "../lib/trip";
import type { Data } from "./ui";
import { markerMovedEvent } from "./point-notes";

function useAnchor(view: Data, point?: Geo | null) {
  const [host, setHost] = useState<HTMLDivElement>();
  const lat = point?.lat,
    lng = point?.lng;
  useEffect(() => {
    if (lat === undefined || lng === undefined) return;
    const element = document.createElement("div");
    element.className = "goal-anchor";
    const overlay = new view.m.CustomOverlay({
      map: view.map,
      position: new view.m.LatLng(lat, lng),
      content: element,
      clickable: true,
      zIndex: 5,
    });
    setHost(element);
    return () => {
      overlay.setMap(null);
    };
  }, [view, lat, lng]);
  return point ? host : undefined;
}

export function TripPins({
  view,
  origin,
  goal,
  remaining,
}: {
  view: Data;
  origin?: Geo;
  goal: DailyGoal | null;
  remaining: number | null;
}) {
  const [open, setOpen] = useState<"origin" | "goal" | null>(null);
  const originHost = useAnchor(view, origin);
  const host = useAnchor(view, goal);

  useEffect(() => {
    if (!host) return;
    const { canvas, map, m } = view;
    const pin = host.querySelector("button")!;
    const label = pin.querySelector("span")!;
    let frame = 0;
    // Keep the tip at the planned coordinate. On an overview the label
    // may need to sit below the route to leave the turtle and notes clear.
    function place() {
      frame = 0;
      if (!host!.isConnected) return;
      const { left: x, top: y } = host!.getBoundingClientRect();
      const bounds = canvas.getBoundingClientRect();
      if (
        x < bounds.left ||
        x > bounds.right ||
        y < bounds.top ||
        y > bounds.bottom
      )
        return;
      const width = label.offsetWidth;
      const height = label.offsetHeight;
      const right = Math.min(
        bounds.right - 6,
        Math.max(x + 34, bounds.left + width + 6),
      );
      const left = right - width;
      let above = 10,
        below = 14;
      for (const obstacle of canvas.querySelectorAll(
        ".marker, .marker.projected span, .forecast-pin, .note-popover, .origin-pin",
      )) {
        const rect = obstacle.getBoundingClientRect();
        if (rect.right < left - 6 || rect.left > right + 6) continue;
        if (rect.bottom < y - height - 16 || rect.top > y + height + 20)
          continue;
        above = Math.max(above, y - rect.top + 8);
        below = Math.max(below, rect.bottom - y + 8);
      }
      const flip =
        (above > below || y - above - height < bounds.top + 8) &&
        y + below + height < bounds.bottom - 8;
      pin.dataset.below = String(flip);
      pin.style.setProperty(
        "--edge",
        Math.max(12, Math.min(width - 12, right - x)) + "px",
      );
      pin.style.setProperty("--gap", (flip ? below : above) + "px");
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(place);
    }
    const observer = new ResizeObserver(schedule);
    observer.observe(canvas);
    observer.observe(label);
    m.event.addListener(map, "idle", schedule);
    canvas.addEventListener(markerMovedEvent, schedule);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      m.event.removeListener(map, "idle", schedule);
      canvas.removeEventListener(markerMovedEvent, schedule);
    };
  }, [view, host, originHost]);

  useEffect(() => {
    if (!open) return;
    function outside(e: PointerEvent) {
      if (!(e.target as Element).closest(".goal-anchor, .goal-detail"))
        setOpen(null);
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(null);
      }
    }
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  const fromStart = open === "origin";
  return (
    <>
      {originHost &&
        createPortal(
          <button
            type="button"
            className="origin-pin"
            aria-label={"출발 " + departure}
            aria-expanded={fromStart}
            onClick={() => setOpen(fromStart ? null : "origin")}
          >
            <Flag size={16} />
            출발
          </button>,
          originHost,
        )}
      {host &&
        goal &&
        createPortal(
          <button
            type="button"
            className="goal-pin"
            aria-label={"오늘 목표 " + goal.destination}
            aria-expanded={open === "goal"}
            onClick={() => setOpen(open === "goal" ? null : "goal")}
          >
            <span>
              <Flag size={16} />
              오늘 목표 · {goal.destination}
            </span>
          </button>,
          host,
        )}
      {open && (fromStart ? originHost : host) && (
        <div className="goal-detail" data-pin={open} role="status">
          <Flag size={20} />
          {fromStart ? (
            <div>
              <b>
                {departure} · {stamp(start).slice(0, 5)} 출발
              </b>
              <small>첫 기록까지는 네이버 지도 도보 경로로 추정했어요.</small>
            </div>
          ) : (
            goal && (
              <div>
                <b>오늘 목표 · {goal.destination}</b>
                <small>
                  {stamp(start + goal.index * day).slice(0, 5)} 계획
                  {remaining !== null && ` · ${remaining.toFixed(1)} km 남음`}
                </small>
              </div>
            )
          )}
          <button
            aria-label="지점 정보 닫기"
            type="button"
            onClick={() => setOpen(null)}
          >
            <X size={18} />
          </button>
        </div>
      )}
    </>
  );
}
