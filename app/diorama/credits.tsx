const credits = [
  [
    "위성사진",
    "EOxCloudless 2016 (Contains modified Copernicus Sentinel data 2016)",
    "https://cloudless.eox.at",
  ],
  [
    "지형",
    "Mapzen (SRTM, ETOPO1)",
    "https://registry.opendata.aws/terrain-tiles/",
  ],
  [
    "강, 산 이름, 화장실, 풍력발전기",
    "© OpenStreetMap contributors",
    "https://www.openstreetmap.org/copyright",
  ],
  [
    "지구, 도시 불빛",
    "NASA Earth Observatory",
    "https://earthobservatory.nasa.gov",
  ],
  ["눈", "Open-Meteo", "https://open-meteo.com"],
  ["가게", "카카오맵", "https://map.kakao.com"],
];

export const Credits = () =>
  credits.map(([what, who, url]) => (
    <p key={what}>
      <b>{what}</b>
      <a href={url} target="_blank" rel="noreferrer">
        {who}
      </a>
    </p>
  ));
