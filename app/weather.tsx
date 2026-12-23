import { useEffect, useRef, useState } from "react";
import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudHail,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudSnow,
  CloudSun,
  Moon,
  Sun,
  X,
} from "lucide-react";
import type { Weather } from "../lib/weather";
import { stamp } from "../lib/trip";
import { api } from "./ui";

const icons = {
  맑음: Sun,
  "맑은 밤": Moon,
  "구름 조금": CloudSun,
  "구름 낀 밤": CloudMoon,
  흐림: Cloud,
  안개: CloudFog,
  이슬비: CloudDrizzle,
  "어는 비": CloudRain,
  비: CloudRain,
  소나기: CloudRain,
  눈: CloudSnow,
  뇌우: CloudLightning,
  우박: CloudHail,
};

function Sky({ sky, size }: { sky: Weather["sky"]; size: number }) {
  const Icon = icons[sky];
  return <Icon aria-hidden size={size} data-sky={sky} />;
}

function outlook(hours: Weather["hours"]) {
  const next = hours.find(
    (h) =>
      !["맑음", "맑은 밤", "구름 조금", "구름 낀 밤", "흐림", "안개"].includes(
        h.sky,
      ),
  );
  if (!next) return "앞으로 3시간은 눈·비 예보가 없어요";
  return stamp(next.at, true).slice(0, 2) + "시 " + next.sky + " 예보가 있어요";
}

// Reuse the request across short visits to the timeline and other tabs.
let cached:
  { point: string; until: number; data: Promise<Weather | null> } | undefined;
function load(point: string) {
  if (cached?.point === point && cached.until > Date.now()) return cached.data;
  const data = api("weather", { point })
    .then((r) => r.weather as Weather | null)
    .catch(() => null);
  cached = { point, until: Date.now() + 600_000, data };
  return data;
}

export function WeatherButton({
  point,
  place,
  now,
}: {
  point: string;
  place: string;
  now: number;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [weather, setWeather] = useState<Weather | null>(null);
  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      const data = await load(point);
      if (!live) return;
      setWeather(data);
      if (!data && cached?.point === point) cached = undefined;
      const remaining = (cached?.until ?? 0) - Date.now();
      timer = setTimeout(refresh, data ? Math.max(1000, remaining) : 60_000);
    }
    refresh();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [point]);
  if (!weather || now - weather.at > 30 * 60_000) return null;
  const { sky, temperature, feels } = weather;
  const hours = weather.hours.filter((h) => h.at > now).slice(0, 3);
  return (
    <>
      <button
        type="button"
        className="weather-button"
        aria-haspopup="dialog"
        aria-label={`날씨 ${sky} ${temperature}도, 체감 ${feels}도, 3시간 예보 보기`}
        onClick={() => dialog.current?.showModal()}
      >
        <span className="row">
          <Sky sky={sky} size={18} />
          {temperature}°C
        </span>
      </button>
      <dialog
        ref={dialog}
        className="journey-dialog weather-dialog"
        aria-labelledby="weather-title"
        onClick={(e) => {
          if (e.target === e.currentTarget) dialog.current?.close();
        }}
      >
        <section>
          <div className="journey-dialog-title row justify-between">
            <h3 id="weather-title">{place || "최근 공개 위치"} 날씨</h3>
            <button
              aria-label="날씨 닫기"
              onClick={() => dialog.current?.close()}
            >
              <X size={20} />
            </button>
          </div>
          <div className="row gap-4 my-4">
            <Sky sky={sky} size={48} />
            <div>
              <strong>
                {sky} {temperature}°C
              </strong>
              <p>체감 {feels}°C</p>
            </div>
          </div>
          {hours.length === 3 && (
            <>
              <p className="weather-outlook">{outlook(hours)}</p>
              <div className="weather-hours">
                {hours.map((h) => (
                  <div key={h.at}>
                    {stamp(h.at, true)}
                    <Sky sky={h.sky} size={25} />
                    <b>{h.temperature}°C</b>
                    {h.sky}
                  </div>
                ))}
              </div>
            </>
          )}
          <small>
            최근 공개 위치 · {stamp(weather.at)} 기준
            <br />
            <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
              Open-Meteo
            </a>{" "}
            모델 예보 · 기온 반올림 ·{" "}
            <a
              href="https://creativecommons.org/licenses/by/4.0/"
              target="_blank"
              rel="noreferrer"
            >
              CC BY 4.0
            </a>
          </small>
        </section>
      </dialog>
    </>
  );
}
