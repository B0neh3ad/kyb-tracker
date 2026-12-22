"use client";
import { useEffect, useState } from "react";
import { api } from "./ui";

const empty = { count: 0, latest: 0 };

export function usePendingDonations(
  uid: string | undefined,
  onDashboard: boolean,
) {
  const [snapshot, set] = useState({ ...empty, uid: "" });
  const [banner, announce] = useState(false);
  useEffect(() => {
    if (!uid) {
      set({ ...empty, uid: "" });
      announce(false);
      return;
    }
    const key = "kyb:pending-donations:" + uid;
    let last = Number(sessionStorage.getItem(key) || 0);
    let seq = 0;
    let timer: number | undefined;
    const sync = async () => {
      const ticket = ++seq;
      window.clearTimeout(timer);
      if (document.hidden) return;
      try {
        const { count, latest } = await api("pendingDonations");
        if (ticket !== seq) return;
        const time = Number(latest || 0);
        set({ uid, count, latest: time });
        if (!count || onDashboard) announce(false);
        if (time > last) {
          last = time;
          sessionStorage.setItem(key, String(time));
          if (!onDashboard) announce(true);
        }
      } catch {
        if (ticket !== seq) return;
        set({ ...empty, uid });
        announce(false);
      }
      timer = window.setTimeout(sync, 20000);
    };
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("kyb-donations-changed", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      seq++;
      window.clearTimeout(timer);
      window.removeEventListener("online", sync);
      window.removeEventListener("kyb-donations-changed", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [uid, onDashboard]);
  useEffect(() => {
    if (!banner) return;
    const timer = window.setTimeout(() => announce(false), 6500);
    return () => window.clearTimeout(timer);
  }, [banner, snapshot.latest]);
  const pending = uid && snapshot.uid === uid ? snapshot : empty;
  return {
    pending,
    banner: banner && !!pending.count,
    dismiss: () => announce(false),
  };
}
