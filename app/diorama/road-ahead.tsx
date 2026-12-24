"use client";

import { useEffect, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  PenLine,
  Pill,
  Store,
  Toilet,
  Utensils,
  X,
} from "lucide-react";
import { dayIndex } from "../../lib/trip";
import { useApp } from "../ui";
import { Credits } from "./credits";
import type { Engine, Note, Shown, Stop } from "./engine";
import type { Shop, Shops } from "./shops";
import { proofOf, score, type Sight } from "./sights";

const kinds = [
  { kind: "store", label: "가게", icon: <Store /> },
  { kind: "food", label: "밥집", icon: <Utensils /> },
  { kind: "toilet", label: "화장실", icon: <Toilet /> },
  { kind: "pharmacy", label: "약국", icon: <Pill /> },
] as const;

export function distance(km: number) {
  const tenths = Math.max(1, Math.round(km * 10));
  if (tenths < 10) return `${tenths * 100}m`;
  return `${tenths < 100 ? tenths / 10 : Math.round(km)}km`;
}

// The time is a guess, so the hour is enough.
function Reach({ away, at }: Stop) {
  const { now } = useApp();
  if (away <= 0) return null;
  const date = new Date(at + 9 * 3600_000);
  const day =
    ["오늘", "내일"][dayIndex(at) - dayIndex(now)] ?? `${date.getUTCDate()}일`;
  return (
    <small>
      <em>{distance(away)}</em> {day} {date.getUTCHours()}시쯤
    </small>
  );
}

function Quest({ title, done }: { title: string; done: boolean }) {
  return (
    <strong className="diorama-quest" data-quest={done ? "done" : "open"}>
      <i role="img" aria-label={done ? "완료" : "퀘스트"}>
        {done ? <Check /> : "!"}
      </i>
      {title}
    </strong>
  );
}

// What comes next on the road: somewhere to eat and rest, then the sights.
export function RoadAhead({
  stops,
  posts,
  engine,
  onClose,
}: {
  stops: Shown["sights"];
  posts: Note[];
  engine: Engine;
  onClose: () => void;
}) {
  const [shops, setShops] = useState<Shops<Shop & Stop>>();
  useEffect(() => {
    let live = true;
    engine
      .shops()
      .then((found) => live && setShops(found))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [engine]);

  const rows = (list: Shown["sights"]) => (
    <ul>
      {list.map(({ sight, away, at }) => (
        <li key={sight.name}>
          <button
            type="button"
            onClick={() => {
              engine.visit(sight.name);
              onClose();
            }}
          >
            <b>{sight.name}</b>
            <Reach away={away} at={at} />
            <span>{sight.story}</span>
            {sight.quest && (
              <Quest title={sight.quest} done={!!proofOf(sight, posts)} />
            )}
          </button>
        </li>
      ))}
    </ul>
  );
  const ahead = stops.filter((s) => s.away > 0);
  const passed = stops.filter((s) => s.away <= 0 && s.sight.quest);
  return (
    <section className="diorama-road diorama-ground" aria-label="앞길">
      <div className="diorama-head">
        <b>앞길</b>
        <small>퀘스트 {score(posts)}</small>
        <button type="button" aria-label="앞길 닫기" onClick={onClose}>
          <X />
        </button>
      </div>
      <ul className="diorama-shops" hidden={!ahead.length}>
        {kinds.map(({ kind, label, icon }) => {
          const found = shops?.[kind];
          if (shops && !found) return null;
          return (
            <li key={kind}>
              {found?.length ? (
                // Closed it tells the next one, open it lists the next few.
                <details name="shops">
                  <summary>
                    {icon}
                    <b>{found[0].name}</b>
                    <strong>{label}</strong>
                    <ChevronDown />
                    <Reach {...found[0]} />
                  </summary>
                  {found.map((shop) => (
                    <a
                      key={shop.url}
                      href={shop.url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <b>{shop.name}</b>
                      <ExternalLink aria-label="카카오맵에서 열기" />
                      <Reach {...shop} />
                    </a>
                  ))}
                </details>
              ) : (
                <p>
                  {icon}
                  {label} {shops ? "못 찾았어요" : "찾는 중"}
                </p>
              )}
            </li>
          );
        })}
      </ul>
      {rows(ahead)}
      {passed.length > 0 && <h4>지나온 퀘스트</h4>}
      {rows(passed)}
      <details>
        <summary>지도 자료 출처</summary>
        <Credits />
      </details>
    </section>
  );
}

// The sight the turtle has walked over to, and its quest.
export function SightCard({
  sight,
  posts,
  onClose,
}: {
  sight: Sight;
  posts: Note[];
  onClose: () => void;
}) {
  const { owner, go } = useApp();
  const { name, story, quest } = sight;
  const proof = proofOf(sight, posts);
  return (
    <section className="diorama-sight diorama-ground" aria-label={name}>
      <div className="diorama-head">
        <b>{name}</b>
        <button type="button" aria-label="돌아가기" onClick={onClose}>
          <X />
        </button>
      </div>
      <p>{story}</p>
      {quest && (
        <div className="diorama-task">
          <Quest title={quest} done={!!proof} />
          {proof ? (
            <button
              type="button"
              className="diorama-proof"
              onClick={() => go("글 보기", { id: proof.id })}
            >
              {proof.photo && <img src={proof.photo} alt="" />}
              <span>{proof.text}</span>
              <ChevronRight />
            </button>
          ) : owner ? (
            <button
              type="button"
              className="primary"
              onClick={() => go("새 게시물", { body: `✅ ${quest}\n` })}
            >
              <PenLine /> 글 올리고 완료하기
            </button>
          ) : (
            <small>용범이가 글을 올리면 체크돼요</small>
          )}
        </div>
      )}
    </section>
  );
}
