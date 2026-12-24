export const start = Date.parse("2026-12-21T00:00:00+09:00"),
  day = 86400000,
  end = start + 10 * day;
export function dayIndex(time: number) {
  return Math.floor((time - start) / day);
}
export function trip(now: number) {
  const n = dayIndex(now) + 1;
  return {
    label: n < 1 ? "출발 전" : "DAY " + Math.min(10, n),
    ended: now >= end,
    open: now >= start && now < end,
  };
}
export type Geo = { lat: number; lng: number };
export function snap({ lat, lng }: Geo) {
  return {
    lat: Math.round(lat * 1112) / 1112,
    lng: Math.round(lng * 885) / 885,
  };
}
export function distance(a: Geo, b: Geo) {
  return Math.round(
    Math.hypot(
      (a.lat - b.lat) * 111200,
      (a.lng - b.lng) * 111200 * Math.cos(((a.lat + b.lat) * Math.PI) / 360),
    ),
  );
}
export function stamp(t: string | number, short = false) {
  const s = new Date(+new Date(t) + 9 * 3600000).toISOString();
  return (
    (short ? "" : s.slice(5, 10).replace("-", ".") + "  ") + s.slice(11, 16)
  );
}
export const tabs = ["트래커", "게시물", "후원", "응원"];
export const colors = [
  "#b4e6cd",
  "#ffbe91",
  "#f7dc8c",
  "#afd7ff",
  "#e1b5ff",
  "#ffafc2",
];
