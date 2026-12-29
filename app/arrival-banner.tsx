"use client";

import { useEffect, useRef, useState } from "react";
import { Play } from "lucide-react";
import { dayIndex } from "../lib/trip";
import { departure, destination } from "../lib/itinerary";
import { Finale } from "./itinerary-button";

const hideKey = "kyb:gangneung-arrival:day";

function hiddenDay() {
  try {
    return localStorage.getItem(hideKey);
  } catch {
    return null;
  }
}

function FinishLine() {
  return (
    <svg
      className="arrival-art"
      viewBox="0 0 360 166"
      width="360"
      height="166"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="arrival-sky" x2="0" y2="1">
          <stop stopColor="#b8e8f5" />
          <stop offset=".68" stopColor="#fff5d6" />
        </linearGradient>
        <pattern
          id="finish-checks"
          width="14"
          height="14"
          patternUnits="userSpaceOnUse"
        >
          <rect width="14" height="14" fill="white" />
          <path d="M0 0h7v7H0zm7 7h7v7H7z" fill="#17423b" />
        </pattern>
      </defs>
      <path fill="url(#arrival-sky)" d="M0 0h360v166H0z" />
      <circle cx="73" cy="77" r="43" fill="#fff7be" opacity=".6" />
      <circle cx="73" cy="77" r="32" fill="#ffbe63" />
      <path d="M0 85h360v66H0z" fill="#51bacc" />
      <path d="M0 107q48-12 97-2t96 0 94 2 73-4v50H0" fill="#8bddd9" />
      <path
        d="M0 126q67 8 140-6t135 6 85-1v41H0"
        fill="#fff6e2"
        stroke="#fff"
        strokeWidth="4"
      />
      <g fill="none" strokeLinecap="round">
        <path
          d="M31 94h24m15 0h17m-39 8h19m15 9h29m184-18h38m-28 10h15"
          stroke="#fff"
          strokeWidth="3"
        />
        <path
          d="M93 31q7-2 11 4 3-7 10-8m-38-7q5 0 8 4 2-5 7-5"
          stroke="#35737b"
          strokeWidth="2.5"
        />
        <path
          d="M32 36l4 6m92 29-5 6m173-57 5 6m29 36 5-5"
          stroke="#ff8057"
          strokeWidth="5"
        />
        <path
          d="M133 20l4-6m89 28 6-6m85 4-3 7"
          stroke="#169673"
          strokeWidth="5"
        />
      </g>
      <ellipse cx="177" cy="146" rx="66" ry="7" fill="#eedaad" />
      <g transform="translate(247 43) rotate(6)">
        <path
          d="M0 0v94"
          stroke="#17423b"
          strokeWidth="4"
          strokeLinecap="round"
        />
        <rect x="0" y="0" width="42" height="28" fill="url(#finish-checks)" />
        <circle r="4.5" fill="#ff8040" />
      </g>
      <image href="/turtle.svg" x="111" y="14" width="142" height="142" />
    </svg>
  );
}

// This stays mounted while switching tabs. Only the daily opt-out survives reload.
export function ArrivalBanner({
  active,
  now,
}: {
  active: boolean;
  now: number;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [closed, setClosed] = useState(false);
  const [hidden, setHidden] = useState(hiddenDay);
  const [todayOnly, setTodayOnly] = useState(false);
  const [watching, watch] = useState(false);
  const today = String(dayIndex(now));
  const visible = active && !closed && hidden !== today && !watching;

  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === hideKey || event.key === null) setHidden(hiddenDay());
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  useEffect(() => {
    if (!active) watch(false);
    if (!visible) return;
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, [active, visible]);

  function dismiss() {
    if (todayOnly) {
      setHidden(today);
      setTodayOnly(false);
      try {
        localStorage.setItem(hideKey, today);
      } catch {
        // The in-memory day still applies when browser storage is unavailable.
      }
    } else setClosed(true);
  }

  if (active && watching) return <Finale close={() => watch(false)} />;
  if (!visible) return null;
  return (
    <dialog
      className="arrival-banner"
      ref={dialog}
      aria-labelledby="arrival-heading"
      onCancel={dismiss}
      onClick={(event) => {
        if (event.target === event.currentTarget) dismiss();
      }}
    >
      <section>
        <FinishLine />
        <div className="arrival-message">
          <h2 id="arrival-heading">김용범, 강릉 도착!</h2>
          <p>
            {departure}에서 {destination}까지
            <br />
            아홉 날의 완주를 축하합니다!
          </p>
          <button
            type="button"
            className="primary"
            aria-haspopup="dialog"
            onClick={() => {
              dismiss();
              watch(true);
            }}
          >
            <Play size={17} fill="currentColor" /> 여정 보기
          </button>
        </div>
        <div className="arrival-options row">
          <label className="row">
            <input
              type="checkbox"
              checked={todayOnly}
              onChange={(e) => setTodayOnly(e.target.checked)}
            />
            오늘 하루 안 보기
          </label>
          <button type="button" onClick={dismiss}>
            닫기
          </button>
        </div>
      </section>
    </dialog>
  );
}
