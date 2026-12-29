"use client";

import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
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
  MountainSnow,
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
import { walkEnd } from "../../lib/itinerary";
import { stamp } from "../../lib/trip";
import { voyageOf } from "../../lib/voyage";
import { api, Turtle, useApp, useDeviceReducedMotion, type Data } from "../ui";
import { Credits } from "./credits";
import { Engine, type Note, type Shown } from "./engine";
import { distance, RoadAhead, SightCard } from "./road-ahead";
import { score } from "./sights";
import "./diorama.css";

const badges = { past: "", now: "지금", last: "마지막 위치", future: "예상" };
const suns = {
  day: { icon: <Sun />, label: "낮" },
  sunrise: { icon: <Sunrise />, label: "일출" },
  sunset: { icon: <Sunset />, label: "일몰" },
};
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
  const ended = now >= walkEnd;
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
  const [ahead, setAhead] = useState(false);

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
        onSight(name) {
          engine.current?.visit(name);
          setAhead(false);
        },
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
    setAhead(false);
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
  const said = useMemo(() => {
    const known = new Set(posts.map((p) => p.id));
    return [
      ...posts,
      ...notes
        .filter((n) => !known.has(n.id))
        .map((n) => ({ id: n.id, at: Date.parse(n.at), text: n.body })),
    ].sort((a, b) => a.at - b.at);
  }, [notes, posts]);
  useEffect(() => {
    if (points.length) engine.current?.setNotes(said);
  }, [points, said, attempt]);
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

  const visited = shown?.visited;
  const next = shown?.sights.find((s) => s.away > 0);
  const listable =
    status === "ready" && shown && shown.view !== "whole" && !visited;
  return (
    <dialog
      ref={dialog}
      className="diorama"
      aria-label="3D 지도"
      onCancel={(e) => {
        e.preventDefault();
        if (ahead) setAhead(false);
        else if (visited) engine.current?.leave();
        else onClose();
      }}
    >
      <div ref={root} className="diorama-root" tabIndex={-1}>
        <div
          ref={view}
          className="diorama-view"
          onPointerDown={() => setAhead(false)}
        />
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
                aria-label={shown?.view === "whole" ? "따라가기" : "전체 보기"}
                onClick={() => engine.current?.toggle("whole")}
              >
                {shown?.view === "whole" ? <LocateFixed /> : <Whole />}
              </button>
              <button
                type="button"
                className="diorama-ground"
                aria-label={
                  shown?.view === "peaks" ? "따라가기" : "산 둘러보기"
                }
                onClick={() => engine.current?.toggle("peaks")}
              >
                {shown?.view === "peaks" ? <LocateFixed /> : <MountainSnow />}
              </button>
              {shown?.space && (
                <button
                  type="button"
                  aria-label="지도 자료 출처"
                  aria-expanded={about}
                  onClick={() => setAbout(!about)}
                >
                  <Info />
                </button>
              )}
            </>
          )}
        </div>
        {about && shown?.space && (
          <aside className="diorama-credits">
            <Credits />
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
        {shown && !visited && ["past", "future"].includes(shown.when) && (
          <button
            type="button"
            className="diorama-now diorama-ground"
            onClick={() => engine.current?.toPresent()}
          >
            지금으로
          </button>
        )}
        {listable && (
          <button
            type="button"
            className="diorama-next diorama-ground"
            aria-expanded={ahead}
            onClick={() => setAhead(!ahead)}
          >
            <em>{next ? "다음" : "퀘스트"}</em>
            <b>{next ? next.sight.name : score(said)}</b>
            {next && distance(next.away)}
          </button>
        )}
        {listable && ahead && engine.current && (
          <RoadAhead
            stops={shown.sights}
            posts={said}
            engine={engine.current}
            onClose={() => setAhead(false)}
          />
        )}
        {visited && (
          <SightCard
            sight={visited}
            posts={said}
            onClose={() => engine.current?.leave()}
          />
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
