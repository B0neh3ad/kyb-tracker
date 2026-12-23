import { useRef, useState, type ReactNode } from "react";
import { ChevronRight, Flag, X } from "lucide-react";
import type { Journey } from "../lib/journey";
import { ItineraryButton } from "./itinerary-button";
import { currentSpeed, walkingHours } from "../lib/walk-estimate";
import { day, stamp, start, trip } from "../lib/trip";

function percent(km: number | null, goal: number) {
  return km === null ? "—" : ((100 * km) / goal).toFixed(1) + "%";
}

function JourneyBar({ value }: { value: string }) {
  return (
    <span className="journey-bar" aria-hidden="true">
      <span style={{ width: value }} />
    </span>
  );
}

export function JourneyCard({
  journey,
  now,
  children,
}: {
  journey: Journey;
  now: number;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [showDaily] = useState(() => localStorage.kybDaily !== "0");
  const [showSpeed] = useState(() => localStorage.kybSpeed !== "0");
  const { km, total, daily, goal, leg, forecast, at } = journey;
  const time = Date.parse(at);
  const date =
    Math.floor((time - start) / day) === Math.floor((now - start) / day)
      ? "오늘"
      : stamp(at).slice(0, 5);
  const overall = percent(km, total);
  const dailyPercent = percent(daily, goal);
  const speed = currentSpeed(forecast, now);
  const speedLabel = speed === null ? "—" : speed.toFixed(1) + " km/h";
  return (
    <div className="route journey-card">
      {children}
      <button
        className="journey-open"
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
      >
        <span className="row gap-1">
          <Flag size={14} />
          전체 여정
          <strong className="ml-auto">{overall}</strong>
          <ChevronRight size={15} />
        </span>
        {km !== null && <JourneyBar value={overall} />}
        {(showDaily || showSpeed) && (
          <span className="journey-extra">
            {showDaily && (
              <span>
                {date} <b>{dailyPercent}</b>
              </span>
            )}
            {showSpeed && (
              <span>
                예상 <b>{speedLabel}</b>
              </span>
            )}
          </span>
        )}
      </button>
      <dialog
        ref={dialog}
        className="journey-dialog"
        aria-labelledby="journey-title"
        onClick={(e) => {
          if (e.target === e.currentTarget) dialog.current?.close();
        }}
      >
        <section>
          <div className="journey-dialog-title row justify-between">
            <h3 id="journey-title">서울에서 강릉까지</h3>
            <button
              aria-label="여정 상세 닫기"
              onClick={() => dialog.current?.close()}
            >
              <X size={20} />
            </button>
          </div>
          {km === null ? (
            <p className="py-4">
              마지막 위치가 계획 경로에서 멀어 진행률을 계산할 수 없어요.
            </p>
          ) : (
            <>
              <div className="row justify-between my-2">
                <strong>{overall}</strong>
                <b>
                  {km.toFixed(1)} / {total.toFixed(1)} km
                </b>
              </div>
              <JourneyBar value={overall} />
              <small className="row justify-between mt-2 mb-4">
                <span>관악</span>
                <span>안목해변까지 {(total - km).toFixed(1)} km</span>
              </small>
            </>
          )}
          <ItineraryButton now={now} className="journey-leg row gap-2">
            <Flag size={15} />
            <span>
              {trip(time).label}　{leg}
            </span>
            <ChevronRight className="ml-auto" size={16} />
          </ItineraryButton>
          {showDaily && (
            <>
              <div className="row justify-between mt-4">
                {date} 진행률<b>{dailyPercent}</b>
              </div>
              {daily !== null && (
                <>
                  <div className="my-2">
                    <JourneyBar value={dailyPercent} />
                  </div>
                  <small>
                    계획상 {daily.toFixed(1)} / {goal} km ·{" "}
                    {(goal - daily).toFixed(1)} km 남음
                  </small>
                </>
              )}
            </>
          )}
          {showSpeed && (
            <>
              <div className="row justify-between mt-4">
                현재 예상 속도<b>{speedLabel}</b>
              </div>
              <small>
                {speed !== null
                  ? "최근 공개 위치의 이동 거리와 시간으로 추정해요."
                  : trip(now).open && !walkingHours(now)
                    ? "밤 11시부터 오전 10시까지는 속도를 예측하지 않아요."
                    : "현재 속도를 추정할 수 없어요."}
              </small>
            </>
          )}
          <small className="mt-4 pt-3 border-t">
            {stamp(at)} 공개 위치 기준 · 진행률은 예상 이동 제외
            <br />
            전체 진행률은 계획 경로상의 위치로 계산해요. 둘째 날은 25 km로
            가정했어요.
          </small>
        </section>
      </dialog>
    </div>
  );
}
