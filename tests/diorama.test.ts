import assert from "node:assert/strict";
import test from "node:test";
import { proofOf, score, sights } from "../app/diorama/sights";
import { Track } from "../app/diorama/track";
import type { PathPoint } from "../lib/path";
import { voyageOf } from "../lib/voyage";

const quests = sights.flatMap((s) => s.quest ?? []);

test("the sights follow the planned road in walking order", () => {
  const { lat, lng } = sights[0];
  const at = "2026-12-22T00:00:00.000Z";
  const first = { id: "a", at, lat, lng, segment: 0, meters: 0 } as PathPoint;
  const track = new Track(voyageOf([first])!.line);
  let last = 0;
  for (const sight of sights) {
    const { km, away } = track.near(sight);
    assert.ok(away < 8, sight.name);
    assert.ok(km >= last, sight.name);
    last = km;
  }
  assert.ok(track.length - last < 1);
});

test("a post with the words of a quest ticks it off", () => {
  const cows = sights.find((s) => s.name === "횡성")!;
  const posts = [
    { text: "횡성 도착" },
    { text: "✅ 한우 사진찍기\n소가 웃었다" },
    { text: "한우 사진 찍기 또 성공" },
  ];
  assert.equal(proofOf(cows, posts), posts[1]);
  assert.equal(proofOf(cows, posts.slice(0, 1)), undefined);
  assert.equal(proofOf({ ...cows, quest: undefined }, posts), undefined);
  assert.equal(score(posts), `1/${quests.length}`);
});

test("the words of one quest never tick off another", () => {
  for (const text of quests)
    assert.equal(score([{ text }]), `1/${quests.length}`, text);
});
