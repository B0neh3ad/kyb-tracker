import { day, snap, trip } from "../lib/trip";
import { pathFrom, type Sample } from "../lib/path";

const limit = 24 * 1024 * 1024;
export type RouteFile = { name: string; read: () => Promise<string> };

export async function routeFiles(file: File): Promise<RouteFile[]> {
  if (/\.gpx$/i.test(file.name)) {
    if (file.size > limit) throw Error("GPX 파일은 24MB까지 읽을 수 있어요.");
    return [{ name: file.name, read: () => file.text() }];
  }
  // BlobReader uses slices, so even large Health exports stay on the phone.
  const { BlobReader, ZipReader, Uint8ArrayWriter } =
    await import("@zip.js/zip.js/lib/zip-core-native.js");
  const reader = new ZipReader(new BlobReader(file), { useWebWorkers: false });
  const routes: RouteFile[] = [];
  try {
    for await (const entry of reader.getEntriesGenerator()) {
      if (
        entry.directory ||
        !/\.gpx$/i.test(entry.filename) ||
        /(^|\/)(__MACOSX|\.)/.test(entry.filename)
      )
        continue;
      routes.push({
        name: entry.filename.split("/").at(-1)!,
        read: async () => {
          if (entry.uncompressedSize > limit || entry.encrypted)
            throw Error("암호가 없고 24MB 이하인 GPX를 선택해 주세요.");
          const bytes = await entry.getData(new Uint8ArrayWriter(), {
            checkCrc32: true,
            useWebWorkers: false,
          });
          return new TextDecoder().decode(bytes);
        },
      });
    }
  } finally {
    await reader.close();
  }
  if (!routes.length)
    throw Error(
      "GPX 경로가 없어요. 운동 기록에 GPS 지도가 있는지 확인해 주세요.",
    );
  return routes.sort((a, b) => b.name.localeCompare(a.name));
}

export function parseRoute(xml: string, now: number, previewOnly = false) {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml))
    throw Error("지원하지 않는 XML 형식이에요.");
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (
    doc.documentElement.localName !== "gpx" ||
    doc.querySelector("parsererror")
  )
    throw Error("GPX 파일을 읽을 수 없어요.");
  const samples: Sample[] = [];
  let last = -Infinity;
  const segments = doc.getElementsByTagNameNS("*", "trkseg");
  if (!segments.length)
    throw Error(
      "GPS 경로가 없는 파일이에요. 실제 운동의 트랙을 선택해 주세요.",
    );
  for (let segment = 0; segment < segments.length; segment++) {
    const nodes = segments[segment].getElementsByTagNameNS("*", "trkpt");
    for (let i = 0; i < nodes.length; i++) {
      const point = nodes[i];
      const lat = Number(point.getAttribute("lat")),
        lng = Number(point.getAttribute("lon"));
      const time =
        point.getElementsByTagNameNS("*", "time")[0]?.textContent?.trim() || "";
      const t = Date.parse(time);
      if (!Number.isFinite(t) || !/(Z|[+-]\d\d:?\d\d)$/i.test(time) || t < last)
        throw Error("시각이 없거나 순서가 맞지 않는 경로예요.");
      if (!previewOnly && (!trip(t).open || t > now))
        throw Error(
          "12월 21일부터 30일까지 여정 중에 끝난 운동을 선택해 주세요.",
        );
      if (!(lat >= 33 && lat <= 39 && lng >= 124 && lng <= 132))
        throw Error("여정 지역을 벗어난 위치가 있어요.");
      if (last === t) continue;
      last = t;
      const prev = samples.at(-1);
      if (
        prev &&
        segment === prev.segment &&
        i < nodes.length - 1 &&
        t - Date.parse(prev.at) < 60000
      )
        continue;
      samples.push({
        id: String(samples.length),
        at: new Date(t).toISOString(),
        segment,
        ...snap({ lat, lng }),
      });
    }
  }
  if (
    samples.length < 2 ||
    samples.length > 1600 ||
    last - Date.parse(samples[0].at) > day
  )
    throw Error("위치와 시각이 담긴 하루 이내의 운동 1개를 선택해 주세요.");
  const points = pathFrom(samples);
  if (!points.at(-1)!.meters) throw Error("연결할 수 있는 걷기 구간이 없어요.");
  return points;
}
