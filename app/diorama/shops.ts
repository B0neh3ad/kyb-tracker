import type { Geo } from "../../lib/trip";
import toilets from "./toilets.json";
import type { Track } from "./track";

export type Shop = {
  name: string;
  url: string;
  // How far along the line it is.
  km: number;
};
// Null where nothing was found. Missing when there is no one to ask.
export type Shops<T = Shop> = {
  store?: T | null;
  food?: T | null;
  toilet: T | null;
};
type Found = {
  place_name: string;
  place_url: string;
  road_address_name: string;
  x: string;
  y: string;
};

// Within this many km of the road.
const beside = 0.4;
// Rest areas of a motorway may have no way in for someone on foot.
const motorway = /휴게소|고속도로/;
// Kakao returns the 15 places nearest to a point, so look close by first and
// then further down the road. Kilometres ahead of the turtle, then metres.
const rings = [
  [0, 4000],
  [4, 8000],
  [12, 16000],
];

function next<T extends Geo>(places: T[], track: Track, km: number) {
  return places
    .map((place) => ({ place, ...track.near(place) }))
    .filter((p) => p.away < beside && p.km > km)
    .sort((a, b) => a.km - b.km)[0];
}

function nextToilet(track: Track, km: number): Shop | null {
  const found = next(
    toilets.map(([lng, lat]) => ({ lng, lat })),
    track,
    km,
  );
  if (!found) return null;
  const { lat, lng } = found.place;
  const url = `https://map.kakao.com/link/map/화장실,${lat},${lng}`;
  return { name: "화장실", url, km: found.km };
}

// The next shop, restaurant and toilet along the road. Kakao's answers may be
// shown but not stored, so the browser of every visitor asks for itself.
export async function shopsAhead(track: Track, km: number): Promise<Shops> {
  const toilet = nextToilet(track, km);
  const maps = (window as any).kakao?.maps;
  if (!maps?.services) return { toilet };
  const { Places, SortBy, Status } = maps.services;

  async function first(category: string): Promise<Shop | null> {
    for (const [ahead, radius] of rings) {
      const { lat, lng } = track.at(Math.min(track.length, km + ahead));
      const places = await new Promise<Found[]>((resolve) =>
        new Places().categorySearch(
          category,
          (found: Found[], status: string) =>
            resolve(status === Status.OK ? found : []),
          {
            location: new maps.LatLng(lat, lng),
            radius,
            sort: SortBy.DISTANCE,
          },
        ),
      );
      const found = next(
        places
          .filter((p) => !motorway.test(p.place_name + p.road_address_name))
          .map((p) => ({ ...p, lat: +p.y, lng: +p.x })),
        track,
        km,
      );
      if (found)
        return {
          name: found.place.place_name,
          url: found.place.place_url.replace("http:", "https:"),
          km: found.km,
        };
    }
    return null;
  }

  const [store, food] = await Promise.all(["CS2", "FD6"].map(first));
  return { store, food, toilet };
}
