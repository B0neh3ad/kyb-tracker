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
} from "lucide-react";
import type { Weather } from "../lib/weather";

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

export function Sky({ sky, size }: { sky: Weather["sky"]; size: number }) {
  const Icon = icons[sky];
  return <Icon aria-hidden size={size} data-sky={sky} />;
}

export function WeatherSource() {
  return (
    <>
      <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
        Open-Meteo
      </a>{" "}
      모델 예보 ·{" "}
      <a
        href="https://creativecommons.org/licenses/by/4.0/"
        target="_blank"
        rel="noreferrer"
      >
        CC BY 4.0
      </a>
    </>
  );
}
