import { useEffect, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { ChevronRight, X } from "lucide-react";
import { departure, destination, itinerary, total } from "../lib/itinerary";
import { day, dayIndex, start } from "../lib/trip";

import type DayMap from "./day-map";

export const Finale = dynamic(() => import("./finale"), { ssr: false });

function dateLabel(index: number) {
  const date = new Date(start + index * day + 9 * 3600000);
  return `${date.getUTCMonth() + 1}.${date.getUTCDate()}`;
}

export function ItineraryButton({
  now,
  className,
  children,
}: {
  now: number;
  className: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [swim, showSwim] = useState(false);
  const [selected, select] = useState<number | null>(null);
  const [View, setView] = useState<typeof DayMap>();
  const [failed, fail] = useState(false);
  useEffect(() => {
    if (selected === null || View) return;
    let live = true;
    import("./day-map").then(
      (m) => {
        if (live) setView(() => m.default);
      },
      () => {
        if (live) {
          fail(true);
          select(null);
        }
      },
    );
    return () => {
      live = false;
    };
  }, [selected, View]);
  const today = dayIndex(now);
  useEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;
    dialog.showModal();
    const current = dialog.querySelector('[aria-current="date"]');
    if (
      current &&
      current.getBoundingClientRect().bottom >
        dialog.getBoundingClientRect().bottom
    )
      current.scrollIntoView({ block: "center" });
  }, [open]);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        className={className}
        onClick={() => setOpen(true)}
      >
        {children}
      </button>
      {open && (
        <dialog
          className="journey-dialog itinerary-dialog"
          aria-label="전체 여정"
          ref={ref}
          onClose={() => {
            setOpen(false);
            showSwim(false);
            select(null);
            fail(false);
          }}
          onClick={(event) => {
            if (event.target === event.currentTarget)
              event.currentTarget.close();
          }}
        >
          <section>
            <div className="journey-dialog-title">
              <div className="row justify-between">
                <h3>전체 여정</h3>
                <button
                  aria-label="전체 여정 닫기"
                  onClick={() => ref.current?.close()}
                >
                  <X size={20} />
                </button>
              </div>
              <div className="row justify-between">
                <b>
                  {departure} → {destination}
                </b>
                <span>
                  {itinerary.length}일 · {total.toFixed(1)} km
                </span>
              </div>
            </div>
            <ol>
              {itinerary.map(([leg, km], i) => {
                const summary = (
                  <>
                    <b>
                      DAY {i + 1}
                      <small>{dateLabel(i)}</small>
                    </b>
                    <span>{leg}</span>
                  </>
                );
                return (
                  <li key={leg} aria-current={i === today ? "date" : undefined}>
                    {km === null ? (
                      <button
                        type="button"
                        aria-haspopup="dialog"
                        className="swim-entry"
                        onClick={() => {
                          select(null);
                          showSwim(true);
                        }}
                      >
                        {summary}
                      </button>
                    ) : (
                      <button
                        type="button"
                        aria-haspopup="dialog"
                        aria-busy={selected === i && !View}
                        onClick={() => {
                          fail(false);
                          select(i);
                        }}
                      >
                        {summary}
                        <b>{km} km</b>
                        <ChevronRight size={16} />
                      </button>
                    )}
                  </li>
                );
              })}
            </ol>
            <small className="mt-3">
              {failed
                ? "지도를 불러오지 못했어요. 날짜를 다시 눌러 주세요."
                : selected !== null && !View
                  ? "지도를 불러오는 중이에요."
                  : "날짜별 경로 보기 · 둘째 날은 25 km로 가정했어요."}
            </small>
          </section>
        </dialog>
      )}
      {open && swim && <Finale close={() => showSwim(false)} />}
      {open && selected !== null && View && (
        <View
          initial={selected}
          today={today}
          back={() => select(null)}
          close={() => {
            const dialog = ref.current!;
            dialog.close();
            dialog.parentElement?.closest("dialog")?.close();
          }}
        />
      )}
    </>
  );
}
