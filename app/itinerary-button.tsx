import { useEffect, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { departure, itinerary, total } from "../lib/itinerary";
import { day, start } from "../lib/trip";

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
  const today = Math.floor((now - start) / day);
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
          onClose={() => setOpen(false)}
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
                <b>{departure} → 안목해변</b>
                <span>
                  {itinerary.length}일 · {total.toFixed(1)} km
                </span>
              </div>
            </div>
            <ol>
              {itinerary.map(([leg, km], i) => (
                <li key={leg} aria-current={i === today ? "date" : undefined}>
                  <div>
                    <b>DAY {i + 1}</b>
                    <small>{dateLabel(i)}</small>
                  </div>
                  <span>{leg}</span>
                  <b>{km} km</b>
                </li>
              ))}
            </ol>
            <small className="mt-3">
              계획 거리 기준이며 둘째 날은 25 km로 가정했어요.
            </small>
          </section>
        </dialog>
      )}
    </>
  );
}
