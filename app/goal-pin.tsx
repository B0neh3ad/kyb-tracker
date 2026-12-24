import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Flag, X } from "lucide-react";
import type { DailyGoal } from "../lib/daily-goal";
import { day, stamp, start } from "../lib/trip";
import type { Data } from "./ui";
import { markerMovedEvent } from "./point-notes";

export function GoalPin({
  view,
  goal,
  remaining,
}: {
  view: Data;
  goal: DailyGoal;
  remaining: number | null;
}) {
  const [open, setOpen] = useState(false);
  const [host, setHost] = useState<HTMLDivElement>();
  const { lat, lng, destination, index } = goal;
  useEffect(() => {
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
        ".marker, .marker.projected span, .forecast-pin, .note-popover",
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
  }, [view, host]);

  useEffect(() => {
    if (!open) return;
    function outside(e: PointerEvent) {
      if (!(e.target as Element).closest(".goal-anchor, .goal-detail"))
        setOpen(false);
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
      }
    }
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  if (!host) return null;
  const date = stamp(start + index * day).slice(0, 5);
  return (
    <>
      {createPortal(
        <button
          type="button"
          className="goal-pin"
          aria-label={"오늘 목표 " + destination}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <span>
            <Flag size={16} />
            오늘 목표 · {destination}
          </span>
        </button>,
        host,
      )}
      {open && (
        <div className="goal-detail" role="status">
          <Flag size={20} />
          <div>
            <b>오늘 목표 · {destination}</b>
            <small>
              {date} 계획
              {remaining !== null && ` · ${remaining.toFixed(1)} km 남음`}
            </small>
          </div>
          <button
            aria-label="지점 정보 닫기"
            type="button"
            onClick={() => setOpen(false)}
          >
            <X size={18} />
          </button>
        </div>
      )}
    </>
  );
}
