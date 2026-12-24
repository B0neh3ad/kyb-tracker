"use client";

import { useState, useTransition } from "react";
import type { Diorama } from "./diorama";
import { useApp, type Data } from "./ui";

// The 3D map brings its own graphics library, so it is loaded on demand.
const load = () => import("./diorama").then((m) => m.Diorama);

export function DioramaButton({
  points,
  notes,
  empty,
}: {
  points: Data[];
  notes: Data[];
  empty: boolean;
}) {
  const { toast } = useApp();
  const [View, setView] = useState<typeof Diorama | null>(null);
  const [loading, start] = useTransition();
  function open() {
    if (loading) return;
    start(async () => {
      try {
        const view = await load();
        start(() => setView(() => view));
      } catch {
        toast("3D 지도를 불러오지 못했어요");
      }
    });
  }
  return (
    <>
      {points.length > 1 && (
        <button
          className="round diorama-button"
          aria-label="3D 지도"
          aria-busy={loading}
          onPointerEnter={() => load().catch(() => {})}
          onClick={open}
        >
          3D
        </button>
      )}
      {View && (
        <View
          points={points}
          notes={notes}
          empty={empty}
          onClose={() => setView(null)}
        />
      )}
    </>
  );
}
