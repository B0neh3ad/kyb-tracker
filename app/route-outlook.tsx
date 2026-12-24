import { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ExternalLink,
  Mountain,
  Snowflake,
  ThermometerSnowflake,
  Wind,
  X,
} from "lucide-react";
import { forecastInterval, previousOutlook, retryDelay } from "../lib/outlook";
import type { RouteWeather } from "../lib/route-weather";
import { Sky, WeatherSource } from "./weather-ui";
import { stamp } from "../lib/trip";

type Row = RouteWeather["rows"][number];
function label(row: Row) {
  return stamp(row.first).slice(0, 5) + " " + row.place;
}

function Precautions({ rows }: { rows: Row[] }) {
  const available = rows.flatMap((row) =>
    row.weather ? [{ ...row, ...row.weather }] : [],
  );
  const cold = available.reduce((a, b) => (a.feels < b.feels ? a : b));
  const wind = available.reduce((a, b) => (a.gust > b.gust ? a : b));
  const ice = available.filter((r) =>
    ["눈", "어는 비", "우박"].includes(r.sky),
  );
  const pass = rows.find((r) => r.place === "대관령 정상");
  return (
    <div className="outlook-tips">
      {cold.feels <= 0 && (
        <div>
          <ThermometerSnowflake size={18} aria-hidden />
          <div>
            <b>
              {label(cold)} · 최저 체감 {cold.feels}°C
            </b>
            <p>방한 장갑과 모자를 챙기세요.</p>
          </div>
        </div>
      )}
      {ice.length > 0 && (
        <div>
          <Snowflake size={18} aria-hidden />
          <div>
            <b>
              {ice.slice(0, 2).map(label).join(" · ")}
              {ice.length > 2 ? " 등" : ""} · 결빙 주의
            </b>
            <p>아이젠을 챙기고 빙판길은 피하세요.</p>
          </div>
        </div>
      )}
      {wind.gust >= 10 && (
        <div>
          <Wind size={18} aria-hidden />
          <div>
            <b>
              {label(wind)} · 최대 돌풍 {wind.gust} m/s
            </b>
            <p>강한 바람이 불면 실내에서 쉬세요.</p>
          </div>
        </div>
      )}
      {pass && (
        <div>
          <Mountain size={18} aria-hidden />
          <div>
            <b>
              {label(pass)}
              {pass.weather && ` · 최저 체감 ${pass.weather.feels}°C`}
            </b>
            <p>일출 전엔 헤드랜턴과 예비 배터리를 챙기세요.</p>
          </div>
        </div>
      )}
    </div>
  );
}

// Keep one compact response across dialog visits, including when the server
// instance changes or this tab temporarily loses its connection.
let lastGood: RouteWeather | undefined;

export function RouteOutlook({
  now,
  back,
  close,
}: {
  now: number;
  back: () => void;
  close: () => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const [result, setResult] = useState<{
    forecast?: RouteWeather;
    stale: boolean;
    cooldown?: boolean;
  }>();
  const period = Math.floor(now / forecastInterval);
  const stale =
    result?.stale ||
    (result?.forecast &&
      Math.floor(result.forecast.at / forecastInterval) < period);
  const data = stale ? previousOutlook(result.forecast, now) : result?.forecast;
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    button.current?.focus();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      let delay = retryDelay;
      let cooldown = false;
      try {
        const response = await fetch("/api/outlook", {
          signal: controller.signal,
        });
        const seconds = Number(response.headers.get("Retry-After"));
        if (seconds > 0) {
          cooldown = true;
          delay = Math.min(seconds * 1000, retryDelay);
        }
        if (!response.ok) throw Error("Forecast unavailable");
        const value: RouteWeather & { stale?: boolean } = await response.json();
        if (controller.signal.aborted) return;
        if (!value.stale) {
          lastGood = value;
          setResult({ forecast: value, stale: false });
          return;
        }
        if (!lastGood || value.at > lastGood.at) lastGood = value;
      } catch {
        if (controller.signal.aborted) return;
      }
      setResult({ forecast: lastGood, stale: true, cooldown });
      timer = setTimeout(refresh, delay);
    }
    refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [period, retry]);
  return (
    <section>
      <div className="journey-dialog-title row">
        <button
          ref={button}
          type="button"
          aria-label="현재 날씨로 돌아가기"
          onClick={back}
        >
          <ChevronLeft size={22} />
        </button>
        <h3 id="outlook-title">남은 여정 날씨와 안전 수칙</h3>
        <button type="button" aria-label="날씨 닫기" onClick={close}>
          <X size={20} />
        </button>
      </div>
      <div
        className="weather-scroll"
        role="region"
        aria-label="남은 여정 예보와 안전 수칙"
        tabIndex={0}
      >
        {data === undefined ? (
          <p role="status" className="weather-outlook">
            예보를 불러오고 있어요…
          </p>
        ) : data === null ? (
          <div role="alert" className="weather-outlook">
            구간별 예보를 불러오지 못했어요.
            {result?.cooldown ? (
              <small>1분 안에 자동으로 다시 시도해요.</small>
            ) : (
              <button
                className="mx-auto underline min-h-11"
                onClick={() => setRetry((x) => x + 1)}
              >
                다시 시도
              </button>
            )}
          </div>
        ) : data.rows.length === 0 ? (
          <p className="weather-outlook">계획된 도보 시간대가 모두 지났어요.</p>
        ) : (
          <>
            {stale ? (
              <p role="status" className="outlook-stale">
                <b>갱신 지연 · {stamp(data.at)}에 조회한 예보예요.</b>
                <br />
                이전 예보를 표시 중이에요. 잠시 후 다시 확인해요.
              </p>
            ) : (
              <small className="outlook-time">
                {stamp(data.at)} 조회 · Open-Meteo 모델 예보
              </small>
            )}
            <Precautions rows={data.rows} />
          </>
        )}
        <div className="outlook-check">
          <p>출발 전 예보와 통행 제한을 확인하세요.</p>
          <a
            className="row gap-1"
            href="https://www.weather.go.kr/w/forecast/notice.do?stnId=105"
            target="_blank"
            rel="noreferrer"
          >
            기상청 강원 예보 확인 <ExternalLink size={14} aria-hidden />
          </a>
        </div>
        {data && data.rows.length > 0 && (
          <>
            <h4>날짜별 주요 지점 예보</h4>
            <p className="outlook-caption">
              표시 시간대의 기온 범위 · 최저 체감 · 최대 돌풍
            </p>
            <ol>
              {data.rows.map(({ place, first, last, weather }) => (
                <li key={first}>
                  <div>
                    <b>
                      {stamp(first).slice(0, 5)} {place}
                    </b>
                    {weather && (
                      <span>
                        {weather.low === weather.high
                          ? weather.low
                          : weather.low + " ~ " + weather.high}
                        °C
                      </span>
                    )}
                  </div>
                  <div>
                    <span>
                      {stamp(first, true).slice(0, 2)}
                      {first !== last && "–" + stamp(last, true).slice(0, 2)}시
                    </span>
                    {weather ? (
                      <>
                        <span className="row gap-1">
                          <Sky size={16} sky={weather.sky} />
                          {weather.sky}
                        </span>
                        <span>
                          체감 {weather.feels}°C · {weather.gust} m/s
                        </span>
                      </>
                    ) : (
                      <span>예보 미제공</span>
                    )}
                  </div>
                </li>
              ))}
            </ol>
            <small>
              대표 지점 · 한국 시간 · 시간별 집계 및 반올림
              <br />
              <WeatherSource />
            </small>
          </>
        )}
      </div>
    </section>
  );
}
