import assert from "node:assert/strict";
import test from "node:test";
import { shopsAhead } from "../app/diorama/shops";
import { proofOf, score, sights } from "../app/diorama/sights";
import { Track } from "../app/diorama/track";
import type { PathPoint } from "../lib/path";
import { voyageOf } from "../lib/voyage";

const quests = sights.flatMap((s) => s.quest ?? []);
const { lat, lng } = sights[0];
const at = "2026-12-22T00:00:00.000Z";
const first = { id: "a", at, lat, lng, segment: 0, meters: 0 } as PathPoint;
const track = new Track(voyageOf([first])!.line);

test("the sights follow the planned road in walking order", () => {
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

test("the next shops are ahead, beside the road and open to walkers", async (t) => {
  const place = (name: string, km: number, category: string, north = 0) => ({
    place_name: name,
    place_url: "http://place.map.kakao.com/" + name,
    category_name: category,
    road_address_name: name === "톨게이트점" ? "영동고속도로 1" : "",
    x: String(track.at(km).lng),
    y: String(track.at(km).lat + north),
  });
  const answers: Record<string, ReturnType<typeof place>[]> = {
    CS2: [
      place("지나온 편의점", 99, "편의점"),
      place("먼 편의점", 101, "편의점", 0.03),
      place("평창휴게소점", 101, "편의점"),
      place("톨게이트점", 101, "편의점"),
      place("편의점", 105, "편의점"),
    ],
    슈퍼: [
      place("동네슈퍼", 102, "가정,생활 > 슈퍼마켓"),
      place("슈퍼충전소", 101, "교통,수송 > 전기차 충전소"),
    ],
    OL7: [
      place("주유소 강릉방향", 101, "주유소 > EX OIL"),
      place("가스충전소", 101, "LPG충전소"),
      place("주유소", 104, "주유소 > SK주유소"),
    ],
    PM9: [1, 1.2, 2, 3, 4, 5].map((i) =>
      place("약국" + Math.floor(i), 100 + i, "약국"),
    ),
  };
  class Places {
    categorySearch(
      code: string,
      done: (found: unknown, status: string) => void,
    ) {
      done(answers[code] ?? [], answers[code] ? "OK" : "ZERO_RESULT");
    }
    keywordSearch = this.categorySearch;
  }
  const services = { Places, SortBy: {}, Status: { OK: "OK" } };
  const page = globalThis as unknown as { window?: object };
  t.after(() => delete page.window);

  page.window = {};
  assert.deepEqual(Object.keys(await shopsAhead(track, 100)), ["toilet"]);
  page.window = { kakao: { maps: { LatLng: class {}, services } } };
  const { store, food, toilet, pharmacy } = await shopsAhead(track, 100);
  const names = (shops?: { name: string }[]) => shops?.map((s) => s.name);
  assert.deepEqual(names(store), ["동네슈퍼", "편의점"]);
  assert.deepEqual(food, []);
  assert.equal(names(toilet)?.[0], "주유소");
  assert.equal(names(toilet)?.[1], "공중화장실");
  assert.deepEqual(names(pharmacy), ["약국1", "약국2", "약국3", "약국4"]);
  assert.match(store![0].url, /^https:/);
});
