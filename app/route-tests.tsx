"use client";
import { useState } from "react";
import { Pencil, Trash2, ChevronRight } from "lucide-react";
import { pathFrom, type Sample } from "../lib/path";
import { stamp } from "../lib/trip";
import { useApp } from "./ui";

export type RouteTest = {
  id: string;
  name: string;
  kind: "직접 입력" | "GPX 테스트";
  updated: number;
  samples: Sample[];
  minutes?: number;
};

// Keep each route under a separate, account-specific key. No file or ZIP metadata.
function readTests(prefix: string) {
  const list: RouteTest[] = [];
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(prefix)) continue;
      try {
        const item: RouteTest = JSON.parse(localStorage.getItem(key) || "null");
        if (
          key !== prefix + item.id ||
          typeof item.name !== "string" ||
          !["직접 입력", "GPX 테스트"].includes(item.kind) ||
          !Array.isArray(item.samples) ||
          !item.samples.length ||
          !item.samples.every(
            (p) =>
              Number.isFinite(p.lat) &&
              Number.isFinite(p.lng) &&
              Number.isFinite(Date.parse(p.at)) &&
              Number.isInteger(p.segment),
          )
        )
          continue;
        list.push(item);
      } catch {
        /* One unreadable record should not hide other routes. */
      }
    }
  } catch {
    /* Saving will report blocked browser storage. */
  }
  return list.sort((a, b) => b.updated - a.updated);
}

export function useRouteTests() {
  const { me, toast } = useApp();
  const prefix = "kyb:route-test:v1:" + me!.id + ":";
  const [routes, setRoutes] = useState(() => readTests(prefix));
  const [failed, setFailed] = useState(false);
  function persist(route: RouteTest, remove = false) {
    try {
      if (remove) localStorage.removeItem(prefix + route.id);
      else localStorage.setItem(prefix + route.id, JSON.stringify(route));
    } catch {
      setFailed(true);
      toast(
        remove
          ? "삭제하지 못했습니다."
          : "저장 공간과 브라우저 설정을 확인해 주세요.",
      );
      return false;
    }
    setFailed(false);
    setRoutes((old) => {
      const rest = old.filter((r) => r.id !== route.id);
      return remove ? rest : [route, ...rest];
    });
    return true;
  }
  function save(
    kind: RouteTest["kind"],
    samples: Sample[],
    previous?: RouteTest,
    minutes?: number,
  ) {
    // Reopening the same GPX should keep its custom name and avoid duplicates.
    if (kind === "GPX 테스트")
      previous = routes.find(
        (r) =>
          r.kind === kind &&
          r.samples.length === samples.length &&
          r.samples.every(
            (p, i) =>
              p.at === samples[i].at &&
              p.lat === samples[i].lat &&
              p.lng === samples[i].lng &&
              p.segment === samples[i].segment,
          ),
      );
    const item: RouteTest = {
      id: previous?.id || crypto.randomUUID(),
      kind,
      updated: Date.now(),
      minutes,
      name:
        previous?.name ||
        (kind === "직접 입력" ? "직접 입력 " : "GPX ") + stamp(samples[0].at),
      samples: samples.map(({ id, at, lat, lng, segment }) => ({
        id,
        at,
        lat,
        lng,
        segment,
      })),
    };
    persist(item);
    return item;
  }
  return { routes, save, persist, failed };
}

export function TestList({
  routes,
  open,
  remove,
  rename,
}: {
  routes: RouteTest[];
  open: (route: RouteTest) => void;
  remove: (route: RouteTest) => void;
  rename: (route: RouteTest) => void;
}) {
  return (
    <div className="scroll pad">
      <small>
        이 계정으로 이 브라우저에 저장한 테스트입니다. 브라우저의 사이트
        데이터를 지우면 함께 삭제됩니다.
      </small>
      {!routes.length && <div className="empty">저장한 경로가 없습니다.</div>}
      {routes.map((r) => (
        <div key={r.id} className="row border-b py-3">
          <button
            className="min-w-0 grow text-left justify-between"
            onClick={() => open(r)}
            aria-label={r.name + " 열기"}
          >
            <span className="min-w-0">
              <b className="block truncate">{r.name}</b>
              <small>
                {r.kind === "직접 입력" ? "직접 입력" : "GPX"}　
                {r.samples.length}개 지점　
                {(pathFrom(r.samples).at(-1)!.meters / 1000).toFixed(2)} km
              </small>
            </span>
            <ChevronRight size={16} />
          </button>
          <button
            className="size-10 shrink-0"
            aria-label={r.name + " 이름 변경"}
            onClick={() => rename(r)}
          >
            <Pencil size={17} />
          </button>
          <button
            className="size-10 shrink-0 danger"
            aria-label={r.name + " 삭제"}
            onClick={() => remove(r)}
          >
            <Trash2 size={18} />
          </button>
        </div>
      ))}
    </div>
  );
}
