import data from "./approach.json";
import { decodeWalk } from "./decode-walk";
import { distance, type Geo } from "./trip";

// Display geometry only. Never synthesize reports or bridge a hidden first point.
const approach = decodeWalk(data);
export function approachFor(first?: {
  at?: string;
  lat?: number;
  lng?: number;
  markerOnly?: boolean;
}) {
  if (
    !first ||
    first.markerOnly ||
    first.at !== "2026-12-22T04:33:15.284Z" ||
    typeof first.lat !== "number" ||
    typeof first.lng !== "number"
  )
    return null;
  const end: Geo = approach.at(-1)!;
  return distance(end, { lat: first.lat, lng: first.lng }) <= 35
    ? approach
    : null;
}
