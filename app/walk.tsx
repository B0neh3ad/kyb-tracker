"use client";
import { useRef, useState } from "react";
import { FileUp, Footprints } from "lucide-react";
import { api, Top, useApp, useData } from "./ui";
import { stamp, trip } from "../lib/trip";
import { parseRoute, routeFiles, type RouteFile } from "./gpx";
import { pathFrom, type Sample, type PathPoint } from "../lib/path";
import { MapView } from "./map";

// Draw locally before consent. No map tiles or geocoding requests.
function Trace({ points }: { points: PathPoint[] }) {
  const x = points.map((p) => p.lng * 0.8),
    y = points.map((p) => -p.lat);
  const left = Math.min(...x),
    top = Math.min(...y);
  const w = Math.max(...x) - left,
    h = Math.max(...y) - top;
  const scale = Math.min(280 / w, 120 / h);
  const path = points
    .map(
      (p, i) =>
        (p.segment === points[i - 1]?.segment ? "L" : "M") +
        (150 + (x[i] - left - w / 2) * scale).toFixed(2) +
        " " +
        (70 + (y[i] - top - h / 2) * scale).toFixed(2),
    )
    .join(" ");
  return (
    <svg
      viewBox="0 0 300 140"
      width="100%"
      role="img"
      aria-label="선택한 경로 미리보기"
    >
      <path
        d={path}
        stroke="currentColor"
        strokeWidth={3}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </svg>
  );
}

export function WalkImport({
  test,
}: {
  test?: { initial?: Sample[]; save: (points: PathPoint[]) => void };
}) {
  const previewOnly = !!test;
  const [map, showMap] = useState(false);
  const { now, run, toast, home, go } = useApp();
  const sharing = useData(previewOnly ? "" : "sharing");
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<RouteFile[]>([]);
  const [index, setIndex] = useState("");
  const [points, setPoints] = useState<PathPoint[]>(() =>
    pathFrom(test?.initial || []),
  );
  const [agree, setAgree] = useState(false);
  const [error, setError] = useState("");
  const last = points.at(-1);
  async function read(file: RouteFile) {
    setError("");
    setPoints([]);
    setAgree(false);
    try {
      const xml = await file.read();
      const route = parseRoute(xml, now, previewOnly);
      showMap(false);
      setPoints(route);
      test?.save(route);
    } catch (e) {
      setError(
        e instanceof Error && /[가-힣]/.test(e.message)
          ? e.message
          : "경로를 읽지 못했어요. 파일 앱에서 압축을 풀고 GPX를 선택해 주세요.",
      );
    }
  }
  async function open(file: File) {
    setError("");
    setAgree(false);
    setPoints([]);
    setFiles([]);
    setIndex("");
    try {
      const routes = await routeFiles(file);
      setFiles(routes);
      if (routes.length === 1) {
        setIndex("0");
        await read(routes[0]);
      }
    } catch (e) {
      setError(
        e instanceof Error && /[가-힣]/.test(e.message)
          ? e.message
          : "건강 앱에서 내보낸 ZIP 또는 GPX 파일을 선택해 주세요.",
      );
    }
  }
  return (
    <>
      {!previewOnly && <Top title="걷기 기록 가져오기" />}
      <div className="scroll pad stack">
        {previewOnly ? (
          <>
            <div className="box green">
              <h3 className="row">
                <Footprints />
                비공개 경로 테스트
              </h3>
              <p className="text-sm">
                선택한 경로의 시각과 약 100m 격자 위치만 이 브라우저에 자동
                저장합니다. 파일은 업로드하지 않습니다.
              </p>
            </div>
            <button
              className="primary"
              onClick={() =>
                run(async () => {
                  const result = await fetch("/test-walk.gpx");
                  if (!result.ok) throw Error("예제를 불러오지 못했어요.");
                  await open(
                    new File([await result.blob()], "test-walk.gpx", {
                      type: "application/gpx+xml",
                    }),
                  );
                })
              }
            >
              <Footprints />
              예제 GPX 열기
            </button>
          </>
        ) : (
          <>
            <div className="box">
              <h3 className="row">
                <Footprints />
                Apple Watch 걷기 기록
              </h3>
              <ol className="list-decimal pl-5 mt-3 space-y-2 text-sm">
                <li>아이폰 건강 앱에서 오른쪽 위 프로필을 누르세요.</li>
                <li>
                  ‘모든 건강 데이터 내보내기’를 누르고 ZIP을 파일 앱에
                  저장하세요.
                </li>
                <li>
                  아래에서 ZIP을 열고 걷기를 마친 날짜와 시각에 맞는 GPX를
                  고르세요.
                </li>
              </ol>
            </div>
            <small>
              파일은 이 기기에서만 읽습니다. 공개에 동의한 경로의 시각과 약 100m
              격자 위치만 전송합니다. 운동 종류는 직접 확인해 주세요.
            </small>
          </>
        )}
        <input
          hidden
          type="file"
          ref={input}
          aria-label="건강 데이터 파일"
          accept={
            previewOnly
              ? undefined
              : ".zip,.gpx,application/zip,application/gpx+xml"
          }
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) run(() => open(file));
          }}
        />
        <button className="soft" onClick={() => input.current?.click()}>
          <FileUp />
          ZIP 또는 GPX 선택
        </button>
        {previewOnly && (
          <details className="text-sm">
            <summary>안드로이드와 아이폰에서 파일 준비하기</summary>
            <p>
              삼성 헬스에서 GPS가 기록된 운동을 열고 더보기에서 ‘GPX 파일로 경로
              공유’를 눌러 저장하세요.
            </p>
            <p>
              아이폰 건강 앱의 프로필에서 ‘모든 건강 데이터 내보내기’를 눌러
              ZIP을 파일 앱에 저장하세요.
            </p>
            <p>
              다른 운동 앱도 시각과 좌표가 담긴 GPX 트랙이라면 열 수 있습니다.
            </p>
          </details>
        )}
        {files.length > 0 && (
          <label>
            운동 경로 {files.length}개
            <select
              value={index}
              onChange={(e) => {
                const i = e.target.value;
                setIndex(i);
                run(() => read(files[Number(i)]));
              }}
            >
              <option value="" disabled>
                경로 선택
              </option>
              {files.map((file, i) => (
                <option key={i} value={i}>
                  {file.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {error && (
          <p className="danger" role="alert">
            {error}
          </p>
        )}
        {last && (
          <>
            <div className="box green">
              <b>
                {stamp(points[0].at)} ~ {stamp(last.at)}
              </b>
              {test && map ? (
                <MapView points={points} preview caption="테스트 전용" />
              ) : (
                <Trace points={points} />
              )}
              <small>
                추정 거리 {(last.meters / 1000).toFixed(2)} km　위치{" "}
                {points.length}개
              </small>
            </div>
            {previewOnly ? (
              <>
                <button className="soft" onClick={() => showMap(!map)}>
                  {map ? "경로만 보기" : "카카오맵에서 보기"}
                </button>
                <small>
                  연결된 구간만 합산한 거리입니다. 실제 트래커에는 반영되지
                  않습니다.
                </small>
              </>
            ) : !trip(now).open ? (
              <p>위치 보고 기간이 아닙니다.</p>
            ) : !sharing.active ? (
              <p>내 위치 보고에서 공유를 재개해 주세요.</p>
            ) : (
              <>
                <label className="row">
                  <input
                    type="checkbox"
                    checked={agree}
                    onChange={(e) => setAgree(e.target.checked)}
                  />
                  이 경로는 등록 10분 뒤부터 링크를 아는 누구나 볼 수 있고 여정
                  종료 후에도 공개됩니다. 공개에 동의합니다.
                </label>
                <button
                  className="primary"
                  disabled={!agree}
                  onClick={() =>
                    run(async () => {
                      await api("importWalk", {
                        version: sharing.version,
                        consent: agree,
                        points: points.map((p) => [
                          Date.parse(p.at),
                          p.lat,
                          p.lng,
                          p.segment,
                        ]),
                      });
                      home("트래커");
                      go("위치 기록 관리");
                      toast("걷기 기록을 등록했습니다. 10분 뒤 공개됩니다");
                    })
                  }
                >
                  걷기 기록 등록
                </button>
              </>
            )}
          </>
        )}
      </div>
    </>
  );
}
