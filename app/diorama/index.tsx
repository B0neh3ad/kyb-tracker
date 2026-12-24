"use client";

import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  Earth,
  Info,
  LocateFixed,
  Map as Whole,
  Moon,
  Mountain,
  Pause,
  Play,
  RotateCw,
  Snowflake,
  Sun,
  Sunrise,
  Sunset,
  X,
} from "lucide-react";
import type { PathPoint } from "../../lib/path";
import { stamp, trip } from "../../lib/trip";
import { voyageOf } from "../../lib/voyage";
import { api, Turtle, useApp, useDeviceReducedMotion, type Data } from "../ui";
import { Engine, type Note, type Shown } from "./engine";
import "./diorama.css";

const badges = { past: "", now: "지금", last: "마지막 위치", future: "예상" };
const suns = {
  day: { icon: <Sun />, label: "낮" },
  sunrise: { icon: <Sunrise />, label: "일출" },
  sunset: { icon: <Sunset />, label: "일몰" },
};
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
    "강, 풍력발전기",
    "© OpenStreetMap contributors",
    "https://www.openstreetmap.org/copyright",
  ],
  [
    "지구, 도시 불빛",
    "NASA Earth Observatory",
    "https://earthobservatory.nasa.gov",
  ],
  ["눈", "Open-Meteo", "https://open-meteo.com"],
];

// The flight from space is a welcome. Once per visit is enough.
let welcomed = false;

function moonLabel(moon: number | null) {
  if (moon === null) return "별밤";
  return moon > 0.97 ? "보름달" : `달 ${Math.round(moon * 100)}%`;
}

function Card({ shown }: { shown: Shown }) {
  const { place, time, when, metres, snow, sun, moon } = shown;
  const light = sun ? suns[sun] : { icon: <Moon />, label: moonLabel(moon) };
  return (
    <div className="diorama-card">
      <b>{place}</b>
      <small>
        {stamp(time)}
        {badges[when] && <em>{badges[when]}</em>}
      </small>
      <ul>
        {metres !== null && (
          <li>
            <Mountain /> {metres}m
          </li>
        )}
        {!!snow && (
          <li>
            <Snowflake /> {snow}cm
          </li>
        )}
        <li>
          {light.icon} {light.label}
        </li>
      </ul>
    </div>
  );
}

// Everything the walker posted. Posts by the site's admins are left out,
// because the turtle says these words.
async function walkerPosts() {
  const posts: Note[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 12; page++) {
    const { items } = await api("feed", { kind: "post", cursor });
    for (const { id, at, body, photos, verified } of items as Data[])
      if (verified)
        posts.push({
          id,
          at: Date.parse(at),
          text: body,
          photo: photos?.length ? `/media/${photos[0]}?thumb` : undefined,
        });
    if (items.length < 20) break;
    cursor = items.at(-1).id;
  }
  return posts;
}

export function Diorama({
  points,
  notes,
  empty,
  onClose,
}: {
  points: Data[];
  notes: Data[];
  empty: boolean;
  onClose: () => void;
}) {
  const { now } = useApp();
  const { ended } = trip(now);
  const reduced = useDeviceReducedMotion();
  const dialog = useRef<HTMLDialogElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const pins = useRef<HTMLDivElement>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const flash = useRef<HTMLDivElement>(null);
  const days = useRef<HTMLDivElement>(null);
  const tape = useRef<HTMLDivElement>(null);
  const engine = useRef<Engine | null>(null);
  const [attempt, retry] = useState(0);
  const recovered = useRef(false);
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  const [shown, setShown] = useState<Shown | null>(null);
  const [posts, setPosts] = useState<Note[]>([]);
  const [about, setAbout] = useState(false);

  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    root.current!.focus();
    // Gives the focus back to the button that opened the map.
    return () => element.close();
  }, []);
  const close = useEffectEvent(onClose);
  // The walker took every position back.
  useEffect(() => {
    if (empty) close();
  }, [empty]);

  const build = useEffectEvent(() => {
    const voyage = voyageOf(points as PathPoint[], ended);
    if (!voyage) throw Error("No public position");
    const still = reduced || localStorage.reduce === "1";
    return new Engine(
      {
        root: root.current!,
        view: view.current!,
        pins: pins.current!,
        bubble: bubble.current!,
        flash: flash.current!,
        days: days.current!,
        tape: tape.current!,
      },
      {
        phone: matchMedia("(pointer: coarse)").matches,
        still,
        voyage,
        now,
        onShow: setShown,
        onLost() {
          // Phones take the graphics memory away from pages in the background.
          if (recovered.current) return setStatus("error");
          recovered.current = true;
          retry((n) => n + 1);
        },
      },
    );
  });
  useEffect(() => {
    let live = true;
    let scene: Engine;
    setStatus("loading");
    setShown(null);
    try {
      scene = build();
    } catch {
      // Without WebGL there is nothing to draw on.
      setStatus("error");
      return;
    }
    engine.current = scene;
    scene
      .open(!welcomed && localStorage.reduce !== "1" && !reduced)
      .then(() => {
        if (!live) return;
        welcomed = true;
        setStatus("ready");
      })
      .catch(() => live && setStatus("error"));
    return () => {
      live = false;
      engine.current = null;
      scene.dispose();
    };
  }, [attempt]);

  useEffect(() => {
    engine.current?.setNow(now);
  }, [now, status]);
  // The list is empty for a moment whenever the page comes back into view.
  useEffect(() => {
    const voyage = voyageOf(points as PathPoint[], ended);
    if (voyage) engine.current?.setVoyage(voyage);
  }, [points, ended]);
  // The track only brings the short notes without photos.
  useEffect(() => {
    if (!points.length) return;
    const known = new Set(posts.map((p) => p.id));
    engine.current?.setNotes([
      ...posts,
      ...notes
        .filter((n) => !known.has(n.id))
        .map((n) => ({ id: n.id, at: Date.parse(n.at), text: n.body })),
    ]);
  }, [points, notes, posts, attempt]);
  // Read the posts again whenever a report or a note came or went.
  const edition =
    points.length &&
    [points.length, points.at(-1)!.at, ...notes.map((n) => n.id)].join();
  useEffect(() => {
    if (status !== "ready" || !edition) return;
    let live = true;
    walkerPosts()
      .catch(() => [])
      .then((all) => live && setPosts(all));
    return () => {
      live = false;
    };
  }, [status, edition]);
  // The map works without snow, so a failure stays silent.
  useEffect(() => {
    let live = true;
    api("snow")
      .then(({ snow }) => live && engine.current?.setSnow(snow))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [attempt]);

  return (
    <dialog
      ref={dialog}
      className="diorama"
      aria-label="3D 지도"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div ref={root} className="diorama-root" tabIndex={-1}>
        <div ref={view} className="diorama-view" />
        <div ref={pins} className="diorama-pins" aria-hidden="true" />
        <div ref={bubble} className="diorama-bubble" hidden>
          <img alt="" hidden />
          <span />
        </div>
        <div ref={flash} className="diorama-flash" />
        {shown && status !== "error" && <Card shown={shown} />}

        <div className="diorama-side">
          <button type="button" aria-label="닫기" onClick={onClose}>
            <X />
          </button>
          {status === "ready" && (
            <>
              <button
                type="button"
                aria-label={shown?.space ? "지도로 내려가기" : "지구에서 보기"}
                onClick={() =>
                  engine.current?.travel().catch(() => setStatus("error"))
                }
              >
                <Earth />
              </button>
              <button
                type="button"
                className="diorama-ground"
                aria-label={shown?.overview ? "따라가기" : "전체 보기"}
                onClick={() => engine.current?.toggleOverview()}
              >
                {shown?.overview ? <LocateFixed /> : <Whole />}
              </button>
              <button
                type="button"
                aria-label="지도 자료 출처"
                aria-expanded={about}
                onClick={() => setAbout(!about)}
              >
                <Info />
              </button>
            </>
          )}
        </div>
        {about && (
          <aside className="diorama-credits">
            {credits.map(([what, who, url]) => (
              <p key={what}>
                <b>{what}</b>
                <a href={url} target="_blank" rel="noreferrer">
                  {who}
                </a>
              </p>
            ))}
          </aside>
        )}

        <div className="diorama-time diorama-ground" inert={status !== "ready"}>
          <button
            type="button"
            className="diorama-play"
            aria-label={shown?.playing ? "멈추기" : "재생"}
            onClick={() => engine.current?.play(!shown?.playing)}
          >
            {shown?.playing ? <Pause /> : <Play />}
          </button>
          <div ref={days} className="diorama-days" />
          <div
            ref={tape}
            className="diorama-tape"
            role="slider"
            tabIndex={0}
            aria-label="시간"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={0}
          >
            <canvas />
            <img src="/turtle.svg" alt="" />
          </div>
        </div>
        {shown && (shown.when === "past" || shown.when === "future") && (
          <button
            type="button"
            className="diorama-now diorama-ground"
            onClick={() => engine.current?.toPresent()}
          >
            지금으로
          </button>
        )}

        {status === "loading" && (
          <div className="diorama-loading" role="status">
            <Turtle size={44} />
            지도를 펼치고 있어요
          </div>
        )}
        {status === "error" && (
          <div className="diorama-error" role="alert">
            <Turtle size={64} />
            <b>3D 지도를 열지 못했어요</b>
            <button
              type="button"
              className="soft"
              onClick={() => retry((n) => n + 1)}
            >
              <RotateCw size={16} /> 다시 시도
            </button>
          </div>
        )}
      </div>
    </dialog>
  );
}
