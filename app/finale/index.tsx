import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Pause, Play, RotateCcw, SkipForward, X } from "lucide-react";
import { api, useDeviceReducedMotion } from "../ui";
import { character, setFont, story, storyLength, type Turtle } from "./art";
import {
  creditLength,
  credits,
  flightTime,
  game,
  landing,
  power,
  win,
  type Jump,
  type Landing,
} from "./scenes";
import "./style.css";

const clock = (n: number) =>
  Math.floor(n / 60) + ":" + String(Math.floor(n % 60)).padStart(2, "0");
type Props = { close: () => void; svg?: string; sample?: string[] };
type Scene = "story" | "game" | Landing;

export default function Finale({ close, svg, sample }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [scene, show] = useState<Scene>("story");
  const [sprite, ready] = useState<Turtle>();
  const [error, fail] = useState(false);
  const [names, setNames] = useState(sample);
  const reduced = useDeviceReducedMotion();
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    el.querySelector("section")?.focus();
    setFont(getComputedStyle(document.body).fontFamily);
    const source = svg
      ? Promise.resolve(svg)
      : fetch("/turtle.svg").then((r) => r.text());
    source
      .then(character)
      .then((draw) => ready(() => draw))
      .catch(() => fail(true));
    return () => el.close();
  }, [svg]);
  // Fill the roll while the journey plays. A failed request still gets a thank-you.
  useEffect(() => {
    if (sample) return;
    let live = true;
    api("support")
      .then(({ items }) => {
        if (!live) return;
        const list = items.map(
          (item: { nickname: string }) => item.nickname || "익명",
        ) as string[];
        const publicNames = list
          .filter((name) => name !== "익명")
          .sort((a, b) => a.localeCompare(b, "ko"));
        if (list.length > publicNames.length)
          publicNames.push("익명의 후원자분들");
        setNames(publicNames);
      })
      .catch(() => {
        if (live) setNames([]);
      });
    return () => {
      live = false;
    };
  }, [sample]);
  return (
    <dialog
      ref={ref}
      className="swim"
      aria-label="사근진해변 입수"
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <section tabIndex={-1} autoFocus>
        <button
          type="button"
          className="swim-x"
          aria-label="입수 닫기"
          onClick={close}
        >
          <X size={18} />
        </button>
        {!sprite ? (
          <p role="status">
            {error ? "거북이를 불러오지 못했어요." : "파도를 기다리는 중…"}
          </p>
        ) : scene === "story" ? (
          <Movie
            key="story"
            label="서울대 정문부터 사근진해변까지 아홉 날의 여정"
            duration={storyLength}
            reduced={reduced}
            paint={(c, t) => story(c, t, sprite)}
            next={() => show("game")}
          />
        ) : scene === "game" ? (
          <Dive sprite={sprite} reduced={reduced} onWin={show} />
        ) : (
          <Movie
            key="credits"
            label="후원 감사 크레딧"
            duration={creditLength(names ?? [])}
            waiting={!names}
            reduced={reduced}
            paint={(c, t) =>
              credits(c, t, sprite, names ?? [], !!sample, scene)
            }
            replay={() => show("story")}
          />
        )}
      </section>
    </dialog>
  );
}

type Paint = (c: CanvasRenderingContext2D, t: number) => void;
function useStage(paint: Paint, running: boolean, position = 0) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const time = useRef(0);
  const draw = useEffectEvent(paint);
  useLayoutEffect(() => {
    const c = canvas.current!.getContext("2d")!;
    c.setTransform(2, 0, 0, 2, 0, 0);
    c.lineCap = "round";
    c.lineJoin = "round";
    let id = 0,
      prev = performance.now();
    function frame(now: number) {
      if (running) time.current += Math.min(0.08, (now - prev) / 1000);
      prev = now;
      draw(c, time.current);
      if (running) id = requestAnimationFrame(frame);
    }
    frame(prev);
    return () => cancelAnimationFrame(id);
  }, [running, position]);
  return { canvas, time };
}

function Movie({
  label,
  duration,
  paint,
  reduced,
  waiting = false,
  next,
  replay,
}: {
  label: string;
  duration: number;
  paint: Paint;
  reduced: boolean;
  waiting?: boolean;
  next?: () => void;
  replay?: () => void;
}) {
  const [paused, pause] = useState(reduced);
  const [elapsed, seek] = useState(0);
  const finished = elapsed >= duration;
  const { canvas, time } = useStage(
    (c, t) => {
      paint(c, Math.min(duration, t));
      if (t >= duration && next) {
        next();
        return;
      }
      if (t >= duration || t - elapsed > 0.08) seek(Math.min(duration, t));
    },
    !paused && !finished && !waiting,
    paused ? elapsed : 0,
  );
  return (
    <>
      <canvas width="780" height="1320" ref={canvas} aria-label={label} />
      {next && (
        <button type="button" className="swim-skip" onClick={next}>
          여정 건너뛰기
          <SkipForward size={16} />
        </button>
      )}
      {waiting ? (
        <span role="status" className="swim-wait">
          크레딧을 준비하고 있어요
        </span>
      ) : finished && replay ? (
        <button type="button" className="swim-replay" onClick={replay}>
          <RotateCcw size={18} />
          처음부터 다시 보기
        </button>
      ) : (
        <div className="swim-play">
          <button
            type="button"
            onClick={() => pause(!paused)}
            aria-label={paused ? "재생" : "일시 정지"}
          >
            {paused ? <Play size={18} /> : <Pause size={18} />}
          </button>
          <input
            type="range"
            aria-label="재생 위치"
            step=".01"
            min={0}
            max={duration}
            value={elapsed}
            style={{
              background:
                "linear-gradient(to right,#ffa351 " +
                (100 * elapsed) / duration +
                "%, #ffffff55 0)",
            }}
            onChange={(e) => {
              time.current = Number(e.target.value);
              seek(time.current);
              pause(true);
            }}
          />
          <span>
            {clock(elapsed)} / {clock(duration)}
          </span>
        </div>
      )}
    </>
  );
}

function Dive({
  sprite,
  reduced,
  onWin,
}: {
  sprite: Turtle;
  reduced: boolean;
  onWin: (hit: Landing) => void;
}) {
  const charge = useRef<number | null>(null);
  const jump = useRef<Jump | null>(null);
  const [phase, set] = useState<"ready" | "hold" | "jump" | "miss" | "won">(
    "ready",
  );
  const { canvas, time } = useStage(
    (c, t) => {
      const value = charge.current === null ? null : power(t - charge.current);
      const attempt = jump.current;
      game(c, t, sprite, value, attempt);
      if (!attempt) return;
      const after = t - attempt.start - flightTime;
      if (phase === "jump" && after > 0.47)
        set(win(attempt.x) ? "won" : "miss");
      if (phase === "won" && after > 1.95) onWin({ x: attempt.x, time: t });
    },
    !reduced || phase === "hold" || phase === "jump" || phase === "won",
    phase === "miss" ? 1 : 0,
  );
  function down() {
    if (phase !== "ready" || charge.current !== null) return;
    charge.current = time.current;
    set("hold");
  }
  function up() {
    if (charge.current === null) return;
    jump.current = {
      start: time.current,
      x: landing(power(time.current - charge.current)),
    };
    charge.current = null;
    set("jump");
  }
  function cancel() {
    if (charge.current !== null) {
      charge.current = null;
      set("ready");
    }
  }
  return (
    <>
      <canvas
        width="780"
        height="1320"
        ref={canvas}
        aria-label="버튼을 길게 눌러 힘을 모으고 초록 구간에서 손을 떼면 입수합니다."
      />
      {phase === "miss" ? (
        <button
          key="retry"
          className="swim-jump"
          type="button"
          autoFocus
          onClick={() => {
            jump.current = null;
            set("ready");
          }}
        >
          <RotateCcw size={19} />
          다시 도전
        </button>
      ) : (
        <button
          key="jump"
          className="swim-jump"
          type="button"
          autoFocus
          disabled={phase === "jump" || phase === "won"}
          aria-live="polite"
          onContextMenu={(e) => e.preventDefault()}
          onPointerDown={(e) => {
            if (e.isPrimary && e.button === 0) {
              e.currentTarget.setPointerCapture(e.pointerId);
              down();
            }
          }}
          onPointerUp={(e) => {
            if (e.isPrimary) up();
          }}
          onPointerCancel={cancel}
          onBlur={cancel}
          onKeyDown={(e) => {
            if ([" ", "Enter"].includes(e.key)) {
              e.preventDefault();
              if (!e.repeat) down();
            }
          }}
          onKeyUp={(e) => {
            if ([" ", "Enter"].includes(e.key)) {
              e.preventDefault();
              up();
            }
          }}
        >
          {phase === "won"
            ? "입수 성공!"
            : phase === "jump"
              ? "풍덩!"
              : phase === "hold"
                ? "손을 떼면 점프!"
                : "꾹 눌렀다 놓기"}
        </button>
      )}
    </>
  );
}
