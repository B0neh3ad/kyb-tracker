"use client";
import { useState, useEffect, useMemo } from "react";
import { Trash2, MapPin, Plus } from "lucide-react";
import { api, Choice, Data, Top, useApp } from "./ui";
import { distance, snap, stamp } from "../lib/trip";
import { pathFrom, Sample, walkLimit } from "../lib/path";
import { MapView } from "./map";
import { WalkImport } from "./walk";
import {
  isExample,
  useRouteTests,
  TestList,
  type RouteTest,
} from "./route-tests";

function coordinate(p: Data) {
  return p.lat.toFixed(4) + ", " + p.lng.toFixed(4);
}
function RecordRow({
  item,
  description,
  remove,
  select,
}: {
  item: Data;
  description: string;
  remove: () => void;
  select?: () => void;
}) {
  return (
    <div className="row border-b py-3">
      <button disabled={!select} className="record-info" onClick={select}>
        <MapPin size={17} />
        <span>
          {stamp(item.at)}
          <small>{coordinate(item)}</small>
        </span>
      </button>
      <small className="ml-auto">{description}</small>
      <button
        className="danger p-2"
        aria-label={stamp(item.at) + " 위치 삭제"}
        onClick={remove}
      >
        <Trash2 size={18} />
        삭제
      </button>
    </div>
  );
}

export function LocationHistory() {
  const { run, toast, now } = useApp();
  const [items, set] = useState<Data[]>(),
    [walks, setWalks] = useState<Data[]>([]),
    [more, page] = useState(false),
    [selected, pick] = useState<Data>();
  async function load(before?: string) {
    const data = await api("locationHistory", { before });
    set((prev) => (before ? [...(prev || []), ...data.items] : data.items));
    if (!before) setWalks(data.walks);
    page(data.more);
  }
  useEffect(() => {
    run(() => load());
  }, []);
  function remove(p: Data) {
    if (
      !confirm(
        stamp(p.at) +
          " 보고 위치 (" +
          coordinate(p) +
          ")를 삭제할까요?\n이 위치의 핀과 한마디도 삭제됩니다. 게시물과 댓글은 남습니다. 삭제한 기록은 복구할 수 없습니다.",
      )
    )
      return;
    run(async () => {
      await api("deletePoint", { id: p.id });
      if (selected?.id === p.id) pick(undefined);
      set((prev) => prev?.filter((i) => i.id !== p.id));
      toast("위치를 삭제하고 경로를 갱신했습니다");
      if (items?.length === 1 && more) await load();
    });
  }
  return (
    <>
      <Top title="위치 기록 관리" />
      <div className="scroll">
        {selected && (
          <MapView
            points={[selected]}
            preview
            caption={stamp(selected.at) + " 보고"}
          />
        )}
        <div className="pad">
          <small>
            좌표를 누르면 해당 위치를 확인할 수 있습니다. 삭제한 위치는 다음
            지도 갱신 때 사라집니다.
          </small>
          {walks.map((w) => (
            <div className="row border-b py-3" key={w.id}>
              <div>
                <b>걷기 기록 {w.n}개 지점</b>
                <small>
                  {stamp(w.at)} ~ {stamp(w.finish)}
                </small>
                <small>
                  {w.hidden
                    ? "숨김"
                    : Date.parse(w.visible) > now
                      ? "공개 대기"
                      : "공개"}
                </small>
              </div>
              <button
                className="danger ml-auto min-h-11"
                aria-label={stamp(w.at) + " 걷기 기록 삭제"}
                onClick={() => {
                  if (
                    confirm(
                      "선택한 운동 경로 전체를 삭제할까요? 직접 보고한 위치와 글은 유지됩니다.",
                    )
                  )
                    run(async () => {
                      await api("deleteWalk", { id: w.id });
                      setWalks((old) => old.filter((v) => v.id !== w.id));
                      toast("걷기 기록을 삭제했습니다");
                    });
                }}
              >
                <Trash2 size={18} />
                삭제
              </button>
            </div>
          ))}
          {items?.map((i) => (
            <RecordRow
              key={i.id}
              item={i}
              select={() => pick(i === selected ? undefined : i)}
              description={
                i.hidden
                  ? "숨김"
                  : Date.parse(i.visible) > now
                    ? "공개 대기"
                    : "공개"
              }
              remove={() => remove(i)}
            />
          ))}
          {items?.length === 0 && !walks.length && (
            <div className="empty">위치 기록이 없습니다</div>
          )}
          {more && (
            <button
              className="soft"
              onClick={() => run(() => load(items?.at(-1)?.id))}
            >
              이전 기록 보기
            </button>
          )}
        </div>
      </div>
    </>
  );
}

export function RouteDemo() {
  const { now, toast } = useApp();
  const { routes, save, persist, failed } = useRouteTests();
  const [mode, setMode] = useState<string>(
    () => routes[0]?.kind || "직접 입력",
  );
  const [manual, setManual] = useState(() =>
    routes.find((r) => r.kind === "직접 입력"),
  );
  const [gpx, setGpx] = useState<RouteTest[]>(() => {
    const walks = routes.filter((r) => r.kind === "GPX 테스트");
    const personal = walks.filter((r) => !isExample(r));
    return personal.length ? personal : walks;
  });
  function addGpx(incoming: Sample[][], example: boolean) {
    const all = new Map(
      routes
        .filter((r) => r.kind === "GPX 테스트" && !isExample(r))
        .map((r) => [r.id, r]),
    );
    const saved = incoming.map((points) =>
      save("GPX 테스트", points, undefined, undefined, example),
    );
    for (const item of saved) if (!isExample(item)) all.set(item.id, item);
    setGpx(saved.every(isExample) ? saved : [...all.values()]);
  }
  const [minutes, interval] = useState(manual?.minutes || 5);
  const [lat, setLat] = useState(
      () => manual?.samples.at(-1)?.lat.toFixed(5) || "37.4600",
    ),
    [lng, setLng] = useState(
      () => manual?.samples.at(-1)?.lng.toFixed(5) || "126.9520",
    );
  const samples = manual?.samples || [];
  const points = useMemo(() => pathFrom(manual?.samples || []), [manual]);
  function selectManual(item?: RouteTest) {
    setManual(item);
    setLat(item?.samples.at(-1)?.lat.toFixed(5) || "37.4600");
    setLng(item?.samples.at(-1)?.lng.toFixed(5) || "126.9520");
    interval(item?.minutes || 5);
  }
  function remove(route: RouteTest) {
    if (
      !confirm("‘" + route.name + "’ 테스트를 이 기기에서 삭제할까요?") ||
      !persist(route, true)
    )
      return;
    if (manual?.id === route.id) selectManual();
    setGpx((old) => old.filter((r) => r.id !== route.id));
  }
  function rename(route: RouteTest) {
    const name = prompt("경로 이름을 입력하세요", route.name)?.trim();
    if (!name || name === route.name) return;
    if (name.length > 40) return toast("이름은 40자까지 입력할 수 있어요.");
    const updated = { ...route, name };
    if (!persist(updated)) return;
    if (manual?.id === route.id) setManual(updated);
    setGpx((old) => old.map((r) => (r.id === route.id ? updated : r)));
  }
  function update(next: Sample[]) {
    if (!next.length && manual) return remove(manual);
    setManual(save("직접 입력", next, manual, minutes));
  }
  const previous = samples.at(-1);
  const candidate =
    +lat >= 33 && +lat <= 39 && +lng >= 124 && +lng <= 132
      ? snap({ lat: +lat, lng: +lng })
      : null;
  const meters = previous && candidate ? distance(previous, candidate) : null;
  const limit = walkLimit(minutes * 60000);
  function add() {
    if (!candidate) return toast("국내 좌표를 입력하세요");
    const at = samples.length
      ? Date.parse(samples.at(-1)!.at) + minutes * 60000
      : now;
    update([
      ...samples,
      {
        ...candidate,
        id: crypto.randomUUID(),
        at: new Date(at).toISOString(),
        segment: 0,
      },
    ]);
  }
  return (
    <>
      <Top title="경로 테스트" />
      <div className="px-4 py-3">
        <Choice
          options={["직접 입력", "GPX 테스트", "저장한 경로"]}
          value={mode}
          set={setMode}
        />
      </div>
      {failed && (
        <small className="danger px-4 pb-2" role="alert">
          변경 사항을 저장하지 못했습니다. 저장 공간을 확인해 주세요.
        </small>
      )}
      {mode === "저장한 경로" ? (
        <TestList
          routes={routes}
          join={(walks) => {
            setGpx(walks);
            setMode("GPX 테스트");
          }}
          rename={rename}
          remove={remove}
          open={(route) => {
            if (route.kind === "직접 입력") selectManual(route);
            else setGpx([route]);
            setMode(route.kind);
          }}
        />
      ) : mode === "GPX 테스트" ? (
        <WalkImport
          test={{
            walks: gpx,
            save: addGpx,
            failed,
            list: () => setMode("저장한 경로"),
          }}
        />
      ) : (
        <div className="scroll">
          <MapView
            points={points}
            preview
            caption="테스트 전용"
            pick={(p) => {
              setLat(p.lat.toFixed(5));
              setLng(p.lng.toFixed(5));
            }}
          />
          <div className="pad stack">
            <div>
              {manual && (
                <div className="row justify-between mb-1">
                  <b className="truncate">{manual.name}</b>
                  <button className="chip" onClick={() => selectManual()}>
                    <Plus size={15} />새 경로
                  </button>
                </div>
              )}
              <small>
                지도를 누르거나 좌표를 입력하세요. 테스트 경로는 이 브라우저에만
                자동 저장됩니다.
              </small>
            </div>
            <div className="row">
              <label>
                위도
                <input
                  inputMode="decimal"
                  value={lat}
                  onChange={(e) => setLat(e.target.value)}
                />
              </label>
              <label>
                경도
                <input
                  inputMode="decimal"
                  value={lng}
                  onChange={(e) => setLng(e.target.value)}
                />
              </label>
            </div>
            <label>
              이전 지점과의 간격
              <select
                value={minutes}
                onChange={(e) => interval(Number(e.target.value))}
              >
                {[1, 3, 5, 10, 15, 20, 30, 60, 90, 120, 180, 240].map((v) => (
                  <option key={v} value={v}>
                    {v}분
                  </option>
                ))}
              </select>
            </label>
            {meters !== null && (
              <small
                aria-live="polite"
                className={meters > limit ? "danger" : ""}
              >
                {meters === 0 ? (
                  "같은 격자 안이라 새 선이 보이지 않아요."
                ) : (
                  <>
                    직선거리 {(meters / 1000).toFixed(2)} km / {minutes}분 기준{" "}
                    {(limit / 1000).toFixed(2)} km까지 연결
                    <br />
                    {meters > limit
                      ? "도보 속도를 초과해 구간이 분리됩니다."
                      : "이전 지점과 연결됩니다."}
                  </>
                )}
              </small>
            )}
            <button className="primary" onClick={add}>
              <Plus />
              테스트 위치 추가
            </button>
            <div>
              <h3>
                추정 거리 {((points.at(-1)?.meters || 0) / 1000).toFixed(2)} km
              </h3>
              {points.map((p, i) => (
                <RecordRow
                  key={p.id}
                  item={p}
                  description={
                    i === 0
                      ? "시작"
                      : points[i - 1].segment !== p.segment
                        ? "구간 분리"
                        : "연결"
                  }
                  remove={() => update(samples.filter((s) => s.id !== p.id))}
                />
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
