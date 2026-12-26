import type { City, Sun, Weather } from "./types";

const RAD = Math.PI / 180;
const DAY_MS = 86_400_000;

function parseLocalStart(start: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(start);
  if (!match) throw new Error(`weather.start must be an ISO local time, got ${start}`);
  const [, year, month, day, hour, minute, second] = match;
  return Date.UTC(+year, +month - 1, +day, +hour, +minute, +(second ?? 0));
}

/** UTC milliseconds for a frame whose timestamp is in local weather time. */
export function frameTimeMs(weather: Weather, frame: number, stepMinutes = 30): number {
  return parseLocalStart(weather.start) + frame * stepMinutes * 60_000 - weather.utcOffsetHours * 3_600_000;
}

/** NOAA solar position equations. Longitudes are degrees east, west negative. */
export function sunPosition(utcMs: number, latDeg: number, lonDeg: number, utcOffsetHours: number): Sun {
  const localMs = utcMs + utcOffsetHours * 3_600_000;
  const local = new Date(localMs);
  const yearStart = Date.UTC(local.getUTCFullYear(), 0, 1);
  const dayOfYear = Math.floor((localMs - yearStart) / DAY_MS) + 1;
  const localHour = localMs / 3_600_000 - Math.floor(localMs / DAY_MS) * 24;
  const gamma = ((2 * Math.PI) / 365) * (dayOfYear - 1 + (localHour - 12) / 24);

  const equationTime = 229.18 * (
    0.000075 + 0.001868 * Math.cos(gamma) - 0.032077 * Math.sin(gamma)
    - 0.014615 * Math.cos(2 * gamma) - 0.040849 * Math.sin(2 * gamma)
  );
  const declination =
    0.006918 - 0.399912 * Math.cos(gamma) + 0.070257 * Math.sin(gamma)
    - 0.006758 * Math.cos(2 * gamma) + 0.000907 * Math.sin(2 * gamma)
    - 0.002697 * Math.cos(3 * gamma) + 0.00148 * Math.sin(3 * gamma);

  const timeOffset = equationTime + 4 * lonDeg - 60 * utcOffsetHours;
  const localMinutes = localHour * 60;
  const trueSolarMinutes = localMinutes + timeOffset;
  const hourAngle = (trueSolarMinutes / 4 - 180) * RAD;
  const lat = latDeg * RAD;

  const cosZenith = Math.sin(lat) * Math.sin(declination)
    + Math.cos(lat) * Math.cos(declination) * Math.cos(hourAngle);
  const zenith = Math.acos(Math.min(1, Math.max(-1, cosZenith)));
  const altitude = Math.PI / 2 - zenith;
  const azimuth = (Math.atan2(
    Math.sin(hourAngle),
    Math.cos(hourAngle) * Math.sin(lat) - Math.tan(declination) * Math.cos(lat),
  ) + Math.PI) % (2 * Math.PI);

  const horizontal = Math.cos(altitude);
  return {
    altitude,
    azimuth,
    dir: [horizontal * Math.sin(azimuth), horizontal * Math.cos(azimuth), Math.sin(altitude)],
  };
}

export function sunAt(city: City, weather: Weather, frame: number, stepMinutes = 30): Sun {
  return sunPosition(
    frameTimeMs(weather, frame, stepMinutes),
    city.origin.lat,
    city.origin.lon,
    weather.utcOffsetHours,
  );
}
