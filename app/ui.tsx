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
  me: Data | null;
  admin: boolean;
  owner: boolean;
  go: Nav;
  back: () => void;
  home: Nav;
  toast: (s: string) => void;
  refresh: () => Promise<any>;
  run: (f: () => Promise<any>) => Promise<void>;
  donations: boolean;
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
  close?: boolean;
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
            <button aria-label="닫기" onClick={() => home("트래커")}>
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
export function Switch({
  label,
  value,
  set,
}: {
  label: string;
  value: boolean;
  set: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      className="row w-full min-h-11 justify-between font-semibold"
      role="switch"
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
export async function photo(file: File, avatar = false) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width * scale;
  canvas.height = bitmap.height * scale;
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(Error("사진을 확인하세요"))),
      "image/jpeg",
      0.85,
    ),
  );
  return (await api("upload", { avatar }, blob)).id;
}
