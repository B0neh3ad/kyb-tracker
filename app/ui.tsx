"use client";
import {
  createContext,
  useContext,
  useId,
  useState,
  useEffect,
  ReactNode,
} from "react";
import {
  ChevronLeft,
  ChevronRight,
  CircleUserRound,
  BadgeCheck,
  X,
  Eye,
  EyeOff,
} from "lucide-react";
export type Data = Record<string, any>;
export type Nav = (page: string, data?: Data) => void;
type Store = {
  liveTrack?: ReturnType<typeof import("./map").useTrack>;
  me: Data | null;
  admin: boolean;
  owner: boolean;
  go: (page: string, data?: Data, replace?: boolean) => void;
  back: () => void;
  home: Nav;
  toast: (s: string) => void;
  refresh: () => Promise<any>;
  run: (f: () => Promise<any>) => Promise<void>;
  donations: boolean;
  donationIntake: boolean;
  pending: { count: number; latest: number };
  now: number;
  revision: number;
  page: string;
  arg: Data;
};
export const App = createContext<Store>(null!);
export const useApp = () => useContext(App);
let csrf = "";
export async function session() {
  const res = await fetch("/api", {
    cache: "no-store",
    signal: AbortSignal.timeout(20000),
  });
  const state = await res.json();
  if (!res.ok) throw Error(state.error);
  csrf = state.csrf;
  return state;
}
export async function api(a: string, b: Data = {}, blob?: Blob) {
  const res = await fetch("/api" + (blob && b.avatar ? "?avatar" : ""), {
    method: "POST",
    headers: {
      "x-csrf": csrf,
      "Content-Type": blob ? "image/jpeg" : "application/json",
    },
    body: blob || JSON.stringify({ ...b, a }),
    signal: AbortSignal.timeout(20000),
  });
  const data = await res.json();
  if (!res.ok) throw Error(data.error || "다시 시도해 주세요");
  if (["request", "revise", "approve", "cancel"].includes(a))
    window.dispatchEvent(new Event("kyb-donations-changed"));
  return data;
}
export function useData(a: string, b: Data = {}) {
  const { revision, toast } = useApp(),
    [data, set] = useState<Data>({});
  const key = JSON.stringify(b);
  useEffect(() => {
    let live = true;
    set({});
    if (a)
      api(a, b)
        .then((r) => {
          if (live) set(r);
        })
        .catch((e) => {
          if (live) toast(e.message);
        });
    return () => {
      live = false;
    };
  }, [a, key, revision]);
  return data;
}
export const money = (n: any) => Number(n || 0).toLocaleString("ko-KR") + "원";
export function Turtle({ size = 36 }) {
  return <img width={size} height={size} src="/turtle.svg" alt="" />;
}
export function Avatar({ u, size = 38 }: { u: any; size?: number }) {
  const owner = u?.role === "owner" || u?.verified;
  return (
    <span
      className="avatar"
      style={{ width: size, height: size, background: u?.color }}
    >
      {u?.avatar ? (
        <img src={"/media/" + u.avatar} alt="" />
      ) : owner ? (
        <Turtle size={size} />
      ) : (
        <CircleUserRound size={size * 0.87} color="#94a3a6" strokeWidth={1.5} />
      )}
    </span>
  );
}
export function Name({ u }: { u: any }) {
  return (
    <b className="row gap-1 min-w-0">
      <span className="truncate">{u?.nickname || "비회원"}</span>
      {(u?.role === "owner" || u?.verified) && (
        <BadgeCheck size={18} color="white" fill="#107854" aria-label="본인" />
      )}
    </b>
  );
}
export function Top({
  title,
  right,
  close,
}: {
  title: string;
  right?: ReactNode;
  close?: boolean | (() => void);
}) {
  const { back, home } = useApp();
  return (
    <header className="top">
      <button aria-label="뒤로" onClick={back}>
        <ChevronLeft />
      </button>
      {title}
      <span>
        {right ||
          (close && (
            <button
              aria-label="닫기"
              onClick={
                typeof close === "function" ? close : () => home("트래커")
              }
            >
              <X />
            </button>
          ))}
      </span>
    </header>
  );
}
export function Line({
  children,
  onClick,
}: {
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <button className="line row" onClick={onClick}>
      {children}
      <ChevronRight className="ml-auto" size={16} />
    </button>
  );
}
export function Choice({
  options,
  value,
  set,
}: {
  options: string[];
  value: string;
  set: (s: any) => void;
}) {
  return (
    <div className="row chips">
      {options.map((s) => (
        <button
          key={s}
          type="button"
          aria-pressed={s === value}
          className={s === value ? "active" : ""}
          onClick={() => set(s)}
        >
          {s}
        </button>
      ))}
    </div>
  );
}
const motionQuery = "(prefers-reduced-motion: reduce)";
export function useDeviceReducedMotion() {
  const [reduced, setReduced] = useState(
    () => typeof window !== "undefined" && matchMedia(motionQuery).matches,
  );
  useEffect(() => {
    const media = matchMedia(motionQuery);
    const change = () => setReduced(media.matches);
    change();
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);
  return reduced;
}

export function Switch({
  label,
  value,
  set,
  disabled = false,
  describedBy,
}: {
  label: string;
  value: boolean;
  set: (v: boolean) => void;
  disabled?: boolean;
  describedBy?: string;
}) {
  return (
    <button
      type="button"
      className="row w-full min-h-11 justify-between font-semibold"
      role="switch"
      disabled={disabled}
      aria-describedby={describedBy}
      aria-checked={value}
      onClick={() => set(!value)}
    >
      {label}
      <span className={"switch " + (value ? "on" : "")} />
    </button>
  );
}
export function Password({
  label,
  name,
  fresh = false,
  onReset,
}: {
  label: string;
  name: string;
  fresh?: boolean;
  onReset?: () => void;
}) {
  const [show, set] = useState(false);
  const id = useId();
  return (
    <div className="password-field">
      <div className="row justify-between">
        <label htmlFor={id}>{label}</label>
        {onReset && (
          <button type="button" className="reset-link" onClick={onReset}>
            비밀번호 재설정
          </button>
        )}
      </div>
      <div className="relative mt-2">
        <input
          id={id}
          required
          name={name}
          type={show ? "text" : "password"}
          autoComplete={fresh ? "new-password" : "current-password"}
        />
        <button
          type="button"
          className="eye"
          aria-label={show ? "비밀번호 숨기기" : "비밀번호 표시"}
          onClick={() => set(!show)}
        >
          {show ? <Eye size={19} /> : <EyeOff size={19} />}
        </button>
      </div>
    </div>
  );
}
// The largest published post image is 1280px. Downsample once on the
// device, before crossing the slow uplink. Keep avatar processing unchanged.
async function jpeg(file: File, avatar: boolean) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(
    1,
    (avatar ? 1800 : 1280) / Math.max(bitmap.width, bitmap.height),
  );
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  try {
    const ctx = canvas.getContext("2d")!;
    if (!avatar) ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  } finally {
    bitmap.close();
  }
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (b) => {
        canvas.width = canvas.height = 0;
        if (b) resolve(b);
        else reject(Error("사진을 확인하세요"));
      },
      "image/jpeg",
      0.85,
    ),
  );
}
export async function avatarPhoto(file: File) {
  return (await api("upload", { avatar: true }, await jpeg(file, true))).id;
}

// A slow transfer may take minutes. Time out a stalled upload or response
// instead of interrupting an upload that's still making progress.
export async function postPhoto(
  file: File,
  progress: (percent: number) => void,
) {
  const blob = await jpeg(file, false).catch(() => {
    throw Error("사진을 읽을 수 없어요. 다른 사진을 선택해 주세요.");
  });
  return new Promise<string>((resolve, reject) => {
    const req = new XMLHttpRequest();
    let timeout: number;
    const reset = () => {
      clearTimeout(timeout);
      timeout = window.setTimeout(() => req.abort(), 35000);
    };
    const failed = () => reject(Error("연결을 확인하고 다시 시도해 주세요."));
    req.open("POST", "/api");
    req.setRequestHeader("x-csrf", csrf);
    req.setRequestHeader("Content-Type", "image/jpeg");
    req.responseType = "json";
    req.upload.onprogress = (e) => {
      reset();
      if (e.lengthComputable && e.total)
        progress(Math.floor((100 * e.loaded) / e.total));
    };
    req.upload.onload = reset;
    req.onloadend = () => clearTimeout(timeout);
    req.onerror = req.onabort = failed;
    req.onload = () => {
      if (req.status === 200 && req.response?.id) resolve(req.response.id);
      else if (req.response?.error) reject(Error(req.response.error));
      else failed();
    };
    req.send(blob);
    reset();
  });
}
