"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronRight, Compass, Eye, RotateCw, X } from "lucide-react";
import { distance, type Geo } from "../lib/trip";
import { roadviewRadii } from "../lib/roadview";
import { markerMovedEvent } from "./point-notes";
import { Turtle, type Data } from "./ui";

export type RoadviewTarget = Geo & {
  heading?: number;
  place?: string;
  subtitle?: string;
};

export function TurtleViewMenu({
  view,
  position,
  open,
  onOpenRoadview,
  onClose,
}: {
  view: Data | null;
  position: Geo | null;
  open: boolean;
  onOpenRoadview: () => void;
  onClose: () => void;
}) {
  const [host, setHost] = useState<HTMLElement>();
  const overlayRef = useRef<Data | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const closeMenu = useEffectEvent(onClose);
  const hasPosition = !!position;

  useEffect(() => {
    if (!open || !view || !hasPosition) {
      setHost(undefined);
      return;
    }
    const element = document.createElement("div");
    element.className = "turtle-menu-anchor";
    const overlay = new view.m.CustomOverlay({
      map: view.map,
      position: new view.m.LatLng(position!.lat, position!.lng),
      content: element,
      clickable: true,
      zIndex: 14,
    });
    overlayRef.current = overlay;
    setHost(element);
    return () => {
      overlay.setMap(null);
      overlayRef.current = null;
      setHost(undefined);
    };
  }, [open, view, hasPosition]);

  useEffect(() => {
    if (!open || !view || !position || !overlayRef.current) return;
    overlayRef.current.setPosition(
      new view.m.LatLng(position.lat, position.lng),
    );
  }, [open, view, position?.lat, position?.lng]);

  useEffect(() => {
    if (!open || !host) return;
    button.current?.focus({ preventScroll: true });
  }, [open, host]);

  useEffect(() => {
    if (!open || !host || !view) return;
    const mapView = view;
    function outside(event: PointerEvent) {
      const target = event.target as Node;
      if (host!.contains(target) || mapView.marker?.contains(target)) return;
      closeMenu();
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      closeMenu();
    }
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", escape, true);
    };
  }, [open, host, view]);

  useEffect(() => {
    const element = panel.current;
    const canvas = host?.closest(".map-canvas");
    if (!open || !host || !canvas || !element || !view) return;
    const mapView = view;
    let frame = 0;
    function place() {
      frame = 0;
      const bounds = canvas!.getBoundingClientRect();
      const anchor = host!.getBoundingClientRect();
      const width = element!.offsetWidth;
      const height = element!.offsetHeight;
      const marker = mapView.marker?.getBoundingClientRect();
      const badge = mapView.marker
        ?.querySelector("span")
        ?.getBoundingClientRect();
      const topEdge = Math.min(
        marker ? marker.top : anchor.top - 58,
        badge ? badge.top : Infinity,
      );
      const bottomEdge = marker ? marker.bottom : anchor.top + 10;
      const aboveGap = Math.max(12, anchor.top - topEdge + 10);
      const belowGap = Math.max(12, bottomEdge - anchor.top + 10);
      const half = width / 2;
      const shift =
        anchor.left >= bounds.left && anchor.left <= bounds.right
          ? Math.max(
              bounds.left + half + 8 - anchor.left,
              Math.min(0, bounds.right - half - 8 - anchor.left),
            )
          : 0;
      const fitsAbove = anchor.top - aboveGap - height >= bounds.top + 8;
      const below =
        !fitsAbove && anchor.top + belowGap + height <= bounds.bottom - 8;
      element!.dataset.below = below ? "true" : "false";
      element!.style.setProperty("--turtle-shift", shift + "px");
      element!.style.setProperty(
        "--turtle-gap",
        (below ? belowGap : aboveGap) + "px",
      );
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(place);
    }
    const observer = new ResizeObserver(schedule);
    observer.observe(element);
    observer.observe(canvas);
    view.m.event.addListener(view.map, "bounds_changed", schedule);
    canvas.addEventListener(markerMovedEvent, schedule);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      view.m.event.removeListener(view.map, "bounds_changed", schedule);
      canvas.removeEventListener(markerMovedEvent, schedule);
    };
  }, [open, host, view, position?.lat, position?.lng]);

  if (!open || !host) return null;
  return createPortal(
    <div
      className="turtle-menu"
      ref={panel}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        className="turtle-view-button"
        ref={button}
        onClick={() => {
          onClose();
          onOpenRoadview();
        }}
      >
        <Eye size={16} aria-hidden="true" />
        김용범의 시선
        <ChevronRight size={15} aria-hidden="true" />
      </button>
    </div>,
    host,
  );
}

export function RoadviewDialog({
  maps,
  target,
  onClose,
}: {
  maps: Data;
  target: RoadviewTarget;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const rvRef = useRef<Data | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "empty" | "error">(
    "loading",
  );
  const [offsetMeters, setOffsetMeters] = useState<number | null>(null);
  const [attempt, retry] = useState(0);

  useEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal();
  }, []);

  useEffect(() => {
    const container = canvas.current;
    if (!container) return;
    if (!maps?.Roadview || !maps?.RoadviewClient) {
      setStatus("error");
      return;
    }
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cleanupListener: (() => void) | undefined;
    setStatus("loading");
    setOffsetMeters(null);
    rvRef.current = null;
    container.replaceChildren();

    const client = new maps.RoadviewClient();
    const pos = new maps.LatLng(target.lat, target.lng);

    function mount(panoId: number) {
      if (!live || !container) return;
      container.replaceChildren();
      const rv = new maps.Roadview(container);
      rvRef.current = rv;
      timer = setTimeout(() => {
        if (live) setStatus("error");
      }, 12000);
      const onInit = () => {
        if (!live) return;
        clearTimeout(timer);
        if (target.heading !== undefined) {
          rv.setViewpoint({ pan: target.heading, tilt: 0, zoom: 0 });
        }
        try {
          const rvPos = rv.getPosition();
          if (rvPos) {
            const meters = distance(target, {
              lat: rvPos.getLat(),
              lng: rvPos.getLng(),
            });
            setOffsetMeters(meters > 20 ? meters : null);
          }
        } catch {}
        setStatus("ready");
      };
      maps.event.addListener(rv, "init", onInit);
      cleanupListener = () => maps.event.removeListener(rv, "init", onInit);
      rv.setPanoId(panoId, pos);
    }

    function search(index: number) {
      if (!live) return;
      try {
        client.getNearestPanoId(
          pos,
          roadviewRadii[index],
          (panoId: number | null) => {
            if (!live) return;
            if (panoId) mount(panoId);
            else if (index + 1 < roadviewRadii.length) search(index + 1);
            else setStatus("empty");
          },
        );
      } catch {
        if (live) setStatus("error");
      }
    }

    search(0);
    return () => {
      live = false;
      clearTimeout(timer);
      cleanupListener?.();
      rvRef.current = null;
      container.replaceChildren();
    };
  }, [maps, target.lat, target.lng, target.heading, attempt]);

  return (
    <dialog
      ref={dialog}
      className="journey-dialog roadview-dialog"
      aria-labelledby="roadview-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section>
        <div className="journey-dialog-title row justify-between">
          <div className="roadview-head">
            <h3 id="roadview-title" className="row">
              <Eye size={18} aria-hidden="true" />
              김용범의 시선
            </h3>
            {(target.place || target.subtitle) && (
              <small>
                {[target.place, target.subtitle].filter(Boolean).join(" · ")}
                {offsetMeters ? ` · 인근 도로 약 ${offsetMeters}m` : ""}
              </small>
            )}
          </div>
          <button type="button" aria-label="로드뷰 닫기" onClick={onClose}>
            <X size={20} />
          </button>
        </div>

        <div className="roadview-stage">
          <div
            ref={canvas}
            className="roadview-canvas"
            aria-label="현재 위치 카카오 로드뷰"
            hidden={status === "empty" || status === "error"}
          />
          {status === "loading" && (
            <div className="roadview-state" role="status">
              <Turtle size={48} />
              <span>주변 로드뷰를 찾고 있어요…</span>
            </div>
          )}
          {status === "empty" && (
            <div className="roadview-state" role="status">
              <Turtle size={54} />
              <b>근처에 로드뷰가 없어요</b>
              <small>
                자전거길이나 산길처럼 도로가 없는 구간은 로드뷰가 제공되지
                않아요.
              </small>
            </div>
          )}
          {status === "error" && (
            <div className="roadview-state" role="alert">
              <Turtle size={54} />
              <b>로드뷰를 불러오지 못했어요</b>
              <button
                type="button"
                className="chip"
                onClick={() => retry((n) => n + 1)}
              >
                <RotateCw size={14} aria-hidden="true" />
                다시 시도
              </button>
            </div>
          )}
        </div>

        <div className="roadview-foot row justify-between">
          <small>
            {status === "ready"
              ? "드래그해 360° 둘러보세요 · 카카오 로드뷰 촬영 시점 기준"
              : "공개 위치 기준 가장 가까운 도로의 로드뷰를 보여줘요."}
          </small>
          {status === "ready" && target.heading !== undefined && (
            <button
              type="button"
              className="chip"
              onClick={() =>
                rvRef.current?.setViewpoint({
                  pan: target.heading,
                  tilt: 0,
                  zoom: 0,
                })
              }
            >
              <Compass size={14} aria-hidden="true" />
              진행 방향
            </button>
          )}
        </div>
      </section>
    </dialog>
  );
}
