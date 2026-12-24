import type { Geo } from "../../lib/trip";
import toilets from "./toilets.json";
import type { Track } from "./track";

export type Shop = {
  name: string;
  url: string;
  // How far along the line it is.
  km: number;
};
export type Kind = "store" | "food" | "toilet" | "pharmacy";
// The next few of each kind. Missing when there is no one to ask.
export type Shops<T = Shop> = Partial<Record<Kind, T[]>>;

type Place = Geo & { name: string; url: string };
type Found = {
  place_name: string;
  place_url: string;
  category_name: string;
  road_address_name: string;
  x: string;
  y: string;
};
// The code of a category or a word to look for, and what the full name of the
// category has to contain.
type Search = { kind: Kind; code?: string; word?: string; only?: RegExp };

const searches: Search[] = [
  { kind: "store", code: "CS2" },
  { kind: "store", word: "슈퍼", only: /슈퍼마켓|대형마트/ },
  { kind: "food", code: "FD6" },
  // Kakao knows few public toilets. Petrol stations usually have one.
  { kind: "toilet", code: "OL7", only: /주유소/ },
  { kind: "pharmacy", code: "PM9" },
];
// There may be no way into the rest areas of a motorway for someone on foot.
const motorway = /휴게소|고속도로|방향|EX OIL/;
const enough = 4;
// Within this many km of the road.
const beside = 0.4;
// Kakao returns the 15 places nearest to a point, so look close by first and
// then further down the road. Kilometres ahead of the turtle, then metres.
const rings = [
  [0, 4000],
  [4, 8000],
  [12, 16000],
];

function next(places: Place[], track: Track, km: number) {
  const shops: Shop[] = [];
  const ahead = places
    .map(({ name, url, ...place }) => ({ name, url, ...track.near(place) }))
    .filter((p) => p.away < beside && p.km > km)
    .sort((a, b) => a.km - b.km);
  for (const { name, url, km } of ahead)
    // Toilets often stand in pairs.
    if (!shops.some((s) => s.name === name && km - s.km < 0.5))
      shops.push({ name, url, km });
  return shops.slice(0, enough);
}

// The next shops, restaurants, toilets and pharmacies along the road. Kakao's
// answers may be shown but not stored, so the browser of every visitor asks
// for itself.
export async function shopsAhead(track: Track, km: number): Promise<Shops> {
  const known = toilets.map(([lng, lat]) => ({
    name: "공중화장실",
    url: `https://map.kakao.com/link/map/화장실,${lat},${lng}`,
    lat,
    lng,
  }));
  const maps = (window as any).kakao?.maps;
  if (!maps?.services) return { toilet: next(known, track, km) };
  const { Places, SortBy, Status } = maps.services;

  async function look({ code, word, only }: Search) {
    const places: Place[] = [];
    for (const [ahead, radius] of rings) {
      const { lat, lng } = track.at(Math.min(track.length, km + ahead));
      const found = await new Promise<Found[]>((resolve) => {
        const done = (found: Found[], status: string) =>
          resolve(status === Status.OK ? found : []);
        const location = new maps.LatLng(lat, lng);
        const options = { location, radius, sort: SortBy.DISTANCE };
        if (code) new Places().categorySearch(code, done, options);
        else new Places().keywordSearch(word, done, options);
      });
      for (const p of found) {
        const { place_name: name, category_name: category } = p;
        const url = p.place_url.replace("http:", "https:");
        if (motorway.test(name + p.road_address_name + category)) continue;
        if (only && !only.test(category)) continue;
        if (places.some((q) => q.url === url)) continue;
        places.push({ name, url, lat: +p.y, lng: +p.x });
      }
      if (next(places, track, km).length >= enough) break;
    }
    return places;
  }

  const found = await Promise.all(searches.map(look));
  const all = (kind: Kind) =>
    found.filter((_, i) => searches[i].kind === kind).flat();
  return {
    store: next(all("store"), track, km),
    food: next(all("food"), track, km),
    toilet: next([...known, ...all("toilet")], track, km),
    pharmacy: next(all("pharmacy"), track, km),
  };
}
