"use client";
import { useState, useRef } from "react";
import { Pencil, Trash2, ChevronRight } from "lucide-react";
import { roadBetween } from "../lib/walk-routes";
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
  example?: boolean;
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
  const current = useRef(routes);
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
    const rest = current.current.filter((r) => r.id !== route.id);
    current.current = remove ? rest : [route, ...rest];
    setRoutes(current.current);
    return true;
  }
  function save(
    kind: RouteTest["kind"],
    samples: Sample[],
    previous?: RouteTest,
    minutes?: number,
    example = false,
  ) {
    // Reopening the same GPX should keep its custom name and avoid duplicates.
    if (kind === "GPX 테스트")
      previous = current.current.find(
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
      example: example || previous?.example,
      name:
        previous?.name ||
        (kind === "직접 입력" ? "직접 입력 " : example ? "GPX 예제 " : "GPX ") +
          stamp(samples[0].at),
      samples: samples.map(({ id, at, lat, lng, segment }) => ({
        id,
        at,
        lat,
        lng,
        segment,
      })),
    };
    if (!persist(item) && kind === "GPX 테스트")
      throw Error("경로를 저장하지 못했습니다. 저장 공간을 확인해 주세요.");
    return item;
  }
  return { routes, save, persist, failed };
}

export function isExample(route: RouteTest) {
  // Recognize the example already saved by the previous release.
  return (
    route.example ||
    (route.kind === "GPX 테스트" &&
      route.samples.length === 6 &&
      route.samples[0].at === "2026-10-01T00:00:00.000Z" &&
      route.samples.at(-1)?.at === "2026-10-01T00:50:00.000Z")
  );
}

export function TestList({
  routes,
  join,
  open,
  remove,
  rename,
}: {
  routes: RouteTest[];
  join: (routes: RouteTest[]) => void;
  open: (route: RouteTest) => void;
  remove: (route: RouteTest) => void;
  rename: (route: RouteTest) => void;
}) {
  const walks = routes.filter((r) => r.kind === "GPX 테스트");
  const [checked, check] = useState(() =>
    walks.filter((r) => !isExample(r)).map((r) => r.id),
  );
  const selected = walks.filter((r) => checked.includes(r.id));
  return (
    <div className="scroll pad">
      {walks.length > 1 && (
        <button
          className="primary mb-3"
          disabled={selected.length < 2}
          onClick={() => join(selected)}
        >
          GPX {selected.length}개 이어 보기
        </button>
      )}
      <small>
        이 계정으로 이 브라우저에 저장한 테스트입니다. 브라우저의 사이트
        데이터를 지우면 함께 삭제됩니다.
      </small>
      {!routes.length && <div className="empty">저장한 경로가 없습니다.</div>}
      {routes.map((r) => (
        <div key={r.id} className="row border-b py-3">
          {walks.length > 1 && r.kind === "GPX 테스트" && (
            <input
              aria-label={r.name + " 선택"}
              type="checkbox"
              checked={checked.includes(r.id)}
              onChange={(e) =>
                check(
                  e.target.checked
                    ? [...checked, r.id]
                    : checked.filter((id) => id !== r.id),
                )
              }
            />
          )}
          <button
            className="min-w-0 grow text-left justify-between"
            onClick={() => open(r)}
            aria-label={r.name + " 열기"}
          >
            <span className="min-w-0">
              <b className="block truncate">{r.name}</b>
              <small className="whitespace-normal">
                {r.kind === "직접 입력" ? "직접 입력" : "GPX"}　
                {r.samples.length}개 지점　
                {(
                  pathFrom(
                    r.samples,
                    r.kind === "직접 입력" ? roadBetween : undefined,
                  ).at(-1)!.meters / 1000
                ).toFixed(2)}{" "}
                km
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
