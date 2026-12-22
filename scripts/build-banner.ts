#!/usr/bin/env bun
/**
 * Pure Bun/TypeScript hybrid 2D SVG banner builder for Curicó, Chile.
 * Zero external dependencies — designed to run identically in `my-town` and `SkrOYC/SkrOYC` CI.
 *
 * Single SVG mode:
 *   bun scripts/build-banner.ts \
 *     --plate assets/plates/night_plate.webp \
 *     --layers assets/plates/night_layers.json \
 *     --out assets/banner-night.svg \
 *     --weather rain \
 *     --signature "SkrOYC"
 *
 * Daily light+dark pair mode (fetches Open-Meteo unless --weather or --mock-code is given):
 *   bun scripts/build-banner.ts --daily \
 *     --assets-dir assets/plates \
 *     --out-dir assets \
 *     --signature "SkrOYC"
 */

export const WEATHER_PRESETS = [
  "clear",
  "partly_cloudy",
  "overcast",
  "fog",
  "rain",
  "snow",
  "storm",
] as const;

export type WeatherPreset = (typeof WEATHER_PRESETS)[number];

interface Palette {
  back_ridge_lit: string;
  back_ridge_shadow: string;
  mtn_rock_lit: string;
  mtn_rock_shadow: string;
  mtn_snow_bright: string;
  mtn_snow_lit: string;
  mtn_snow_shadow: string;
  precord_lit: string;
  precord_shadow: string;
  foothill_lit: string;
  foothill_shadow: string;
  valley_haze: string;
  cloud_top: string;
  cloud_mid: string;
  cloud_lit: string;
  cloud_rim: string;
}

interface LightDot {
  x: number;
  y: number;
  r: number;
}

interface LayersData {
  width: number;
  height: number;
  lighting: string;
  is_night: boolean;
  horizon_y: number;
  vignette_strength: number;
  light_mult: number;
  sky_stops: string[];
  palette: Palette;
  mountains: {
    back_ridges: [number, number][];
    andes: [number, number][];
    precordillera: [number, number][];
    foothills: [number, number][];
  };
  lights?: LightDot[];
}

interface Atmosphere {
  horizonGlow: number;
  mistMid: number;
  mistBot: number;
  starMult: number;
  lampBoost: number;
  cloudHiCount: number;
  cloudLoCount: number;
  cloudSpanScale: number;
  cloudOpHi: number;
  cloudOpLo: number;
  cloudSlowS: number;
  cloudFastS: number;
}

export interface WeatherInfo {
  date: string;
  wmo_code?: number;
  preset: WeatherPreset;
  label: string;
  temp_max_c?: number;
  temp_min_c?: number;
  precip_prob_max?: number;
  hud: string;
  source: string;
}

const DEFAULT_LAT = -34.9828;
const DEFAULT_LON = -71.2394;
const DEFAULT_TZ = "America/Santiago";
const USER_AGENT = "curico-voxel-banner/1.0 (+https://github.com/SkrOYC/my-town)";

const WMO_LABELS: Record<number, string> = {
  0: "Clear",
  1: "Mainly clear",
  2: "Partly cloudy",
  3: "Overcast",
  45: "Fog",
  48: "Rime fog",
  51: "Light drizzle",
  53: "Drizzle",
  55: "Dense drizzle",
  56: "Freezing drizzle",
  57: "Heavy freezing drizzle",
  61: "Light rain",
  63: "Rain",
  65: "Heavy rain",
  66: "Freezing rain",
  67: "Heavy freezing rain",
  71: "Light snow",
  73: "Snow",
  75: "Heavy snow",
  77: "Snow grains",
  80: "Rain showers",
  81: "Moderate showers",
  82: "Heavy showers",
  85: "Snow showers",
  86: "Heavy snow showers",
  95: "Thunderstorm",
  96: "Storm & hail",
  99: "Severe storm",
};

export function mapWmoToPreset(code: number): WeatherPreset {
  if (code === 0 || code === 1) return "clear";
  if (code === 2) return "partly_cloudy";
  if (code === 3) return "overcast";
  if (code === 45 || code === 48) return "fog";
  if ([71, 73, 75, 77, 85, 86].includes(code)) return "snow";
  if (code === 95 || code === 96 || code === 99) return "storm";
  if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return "rain";
  return "partly_cloudy";
}

export async function fetchDailyWeather(
  lat = DEFAULT_LAT,
  lon = DEFAULT_LON,
  timezone = DEFAULT_TZ,
): Promise<WeatherInfo> {
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.searchParams.set("latitude", lat.toFixed(4));
  url.searchParams.set("longitude", lon.toFixed(4));
  url.searchParams.set("timezone", timezone);
  url.searchParams.set("forecast_days", "1");
  url.searchParams.set(
    "daily",
    "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
  );

  const resp = await fetch(url, {
    headers: { "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(15_000),
  });
  if (!resp.ok) {
    throw new Error(`Open-Meteo HTTP ${resp.status}: ${await resp.text()}`);
  }
  const payload = (await resp.json()) as {
    daily: {
      time: string[];
      weather_code: number[];
      temperature_2m_max: number[];
      temperature_2m_min: number[];
      precipitation_probability_max: (number | null)[];
    };
  };

  const d = payload.daily;
  const code = Number(d.weather_code[0]);
  const tmax = Math.round(Number(d.temperature_2m_max[0]));
  const tmin = Math.round(Number(d.temperature_2m_min[0]));
  const precip = Number(d.precipitation_probability_max[0] ?? 0);
  const preset = mapWmoToPreset(code);
  const label = WMO_LABELS[code] ?? preset.replaceAll("_", " ");

  return {
    date: String(d.time[0]),
    wmo_code: code,
    preset,
    label,
    temp_max_c: tmax,
    temp_min_c: tmin,
    precip_prob_max: precip,
    hud: `Curicó · ${tmin}°/${tmax}°C · ${label}`,
    source: "Open-Meteo (CC BY 4.0)",
  };
}

function escapeXml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function detFloat(seed: string, idx: number): number {
  const digest = new Bun.CryptoHasher("sha256").update(`${seed}:${idx}`).digest();
  const val = ((digest[0]! << 24) | (digest[1]! << 16) | (digest[2]! << 8) | digest[3]!) >>> 0;
  return val / 4294967296.0;
}

function f1(n: number): string {
  return n.toFixed(1);
}

function f2(n: number): string {
  return n.toFixed(2);
}

function ridgePath(points: [number, number][], bottomY: number): string {
  if (points.length === 0) return "";
  const parts = [`M${f1(points[0]![0])},${f1(points[0]![1])}`];
  for (let i = 1; i < points.length; i++) {
    parts.push(`L${f1(points[i]![0])},${f1(points[i]![1])}`);
  }
  const last = points[points.length - 1]!;
  parts.push(`L${f1(last[0])},${f1(bottomY)}`);
  parts.push(`L${f1(points[0]![0])},${f1(bottomY)}Z`);
  return parts.join("");
}

function polyPath(points: [number, number][]): string {
  if (points.length < 3) return "";
  const parts = [`M${f1(points[0]![0])},${f1(points[0]![1])}`];
  for (let i = 1; i < points.length; i++) {
    parts.push(`L${f1(points[i]![0])},${f1(points[i]![1])}`);
  }
  parts.push("Z");
  return parts.join("");
}

function blendHex(hexA: string, hexB: string, tRaw: number): string {
  const t = Math.max(0, Math.min(1, tRaw));
  const a = hexA.replace(/^#/, "");
  const b = hexB.replace(/^#/, "");
  const ra = parseInt(a.slice(0, 2), 16);
  const ga = parseInt(a.slice(2, 4), 16);
  const ba = parseInt(a.slice(4, 6), 16);
  const rb = parseInt(b.slice(0, 2), 16);
  const gb = parseInt(b.slice(2, 4), 16);
  const bb = parseInt(b.slice(4, 6), 16);
  const r = Math.round(ra + (rb - ra) * t);
  const g = Math.round(ga + (gb - ga) * t);
  const bl = Math.round(ba + (bb - ba) * t);
  return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${bl.toString(16).padStart(2, "0")}`;
}

function applyWeatherPalette(
  skyStops: string[],
  pal: Palette,
  weather: WeatherPreset,
  lighting: string,
  isNight: boolean,
): { skyStops: string[]; pal: Palette; atmo: Atmosphere } {
  const newPal: Palette = { ...pal };
  const atmo: Atmosphere = {
    horizonGlow: 0.48,
    mistMid: 0.46,
    mistBot: 0.74,
    starMult: 1.0,
    lampBoost: 1.0,
    cloudHiCount: 10,
    cloudLoCount: 13,
    cloudSpanScale: 1.0,
    cloudOpHi: isNight ? 0.42 : 0.76,
    cloudOpLo: isNight ? 0.34 : 0.72,
    cloudSlowS: 95,
    cloudFastS: 62,
  };

  if (weather === "clear") {
    return {
      skyStops: [...skyStops],
      pal: newPal,
      atmo: {
        ...atmo,
        horizonGlow: 0.54,
        mistMid: 0.34,
        mistBot: 0.62,
        starMult: 1.12,
        cloudHiCount: 4,
        cloudLoCount: 4,
        cloudSpanScale: 0.78,
        cloudOpHi: isNight ? 0.24 : 0.5,
        cloudOpLo: isNight ? 0.18 : 0.42,
        cloudSlowS: 120,
        cloudFastS: 82,
      },
    };
  }

  if (weather === "partly_cloudy") {
    return { skyStops: [...skyStops], pal: newPal, atmo };
  }

  const tints: Record<Exclude<WeatherPreset, "clear" | "partly_cloudy">, [string, number]> =
    isNight
      ? {
          overcast: ["#232b38", 0.48],
          fog: ["#2c3645", 0.44],
          rain: ["#161d29", 0.58],
          snow: ["#222c3c", 0.5],
          storm: ["#0c111b", 0.72],
        }
      : lighting === "chiaroscuro"
        ? {
            overcast: ["#5c586b", 0.46],
            fog: ["#8c8291", 0.44],
            rain: ["#3e4154", 0.58],
            snow: ["#727085", 0.48],
            storm: ["#262838", 0.7],
          }
        : {
            overcast: ["#939eaa", 0.48],
            fog: ["#cdd6df", 0.48],
            rain: ["#647385", 0.58],
            snow: ["#bcc9d8", 0.5],
            storm: ["#404b5c", 0.7],
          };

  const [tintHex, tintAmt] = tints[weather];
  const newSky = skyStops.map((c) => blendHex(c, tintHex, tintAmt));

  const mtnAmt = tintAmt * 0.52;
  const mtnKeys: (keyof Palette)[] = [
    "back_ridge_lit",
    "back_ridge_shadow",
    "mtn_rock_lit",
    "mtn_rock_shadow",
    "mtn_snow_bright",
    "mtn_snow_lit",
    "mtn_snow_shadow",
    "precord_lit",
    "precord_shadow",
    "foothill_lit",
    "foothill_shadow",
    "valley_haze",
  ];
  for (const k of mtnKeys) {
    newPal[k] = blendHex(newPal[k], tintHex, mtnAmt);
  }

  const cloudAmt = Math.min(0.78, tintAmt * 1.05);
  for (const k of ["cloud_top", "cloud_mid", "cloud_lit", "cloud_rim"] as const) {
    newPal[k] = blendHex(newPal[k], tintHex, cloudAmt);
  }

  if (weather === "overcast") {
    Object.assign(atmo, {
      horizonGlow: 0.24,
      mistMid: 0.54,
      mistBot: 0.8,
      starMult: 0.18,
      cloudHiCount: 15,
      cloudLoCount: 18,
      cloudSpanScale: 1.28,
      cloudOpHi: isNight ? 0.56 : 0.86,
      cloudOpLo: isNight ? 0.48 : 0.82,
      cloudSlowS: 82,
      cloudFastS: 54,
    });
  } else if (weather === "fog") {
    Object.assign(atmo, {
      horizonGlow: 0.28,
      mistMid: 0.72,
      mistBot: 0.92,
      starMult: 0.25,
      lampBoost: 1.15,
      cloudHiCount: 8,
      cloudLoCount: 14,
      cloudSpanScale: 1.18,
      cloudOpHi: isNight ? 0.44 : 0.74,
      cloudOpLo: isNight ? 0.42 : 0.76,
      cloudSlowS: 112,
      cloudFastS: 76,
    });
  } else if (weather === "rain") {
    Object.assign(atmo, {
      horizonGlow: 0.18,
      mistMid: 0.62,
      mistBot: 0.86,
      starMult: 0.08,
      lampBoost: 1.18,
      cloudHiCount: 16,
      cloudLoCount: 20,
      cloudSpanScale: 1.32,
      cloudOpHi: isNight ? 0.62 : 0.88,
      cloudOpLo: isNight ? 0.54 : 0.86,
      cloudSlowS: 58,
      cloudFastS: 38,
    });
  } else if (weather === "snow") {
    Object.assign(atmo, {
      horizonGlow: 0.26,
      mistMid: 0.58,
      mistBot: 0.82,
      starMult: 0.2,
      lampBoost: 1.1,
      cloudHiCount: 14,
      cloudLoCount: 16,
      cloudSpanScale: 1.22,
      cloudOpHi: isNight ? 0.52 : 0.82,
      cloudOpLo: isNight ? 0.46 : 0.78,
      cloudSlowS: 76,
      cloudFastS: 52,
    });
  } else if (weather === "storm") {
    Object.assign(atmo, {
      horizonGlow: 0.12,
      mistMid: 0.68,
      mistBot: 0.9,
      starMult: 0.0,
      lampBoost: 1.25,
      cloudHiCount: 18,
      cloudLoCount: 22,
      cloudSpanScale: 1.4,
      cloudOpHi: isNight ? 0.7 : 0.92,
      cloudOpLo: isNight ? 0.64 : 0.9,
      cloudSlowS: 42,
      cloudFastS: 28,
    });
  }

  return { skyStops: newSky, pal: newPal, atmo };
}

function buildAndesFacetsAndSnow(
  andesPts: [number, number][],
  mtnBottom: number,
  lighting: string,
  pal: Palette,
): [string, string] {
  const n = andesPts.length;
  if (n < 6) return ["", ""];
  const sunFromLeft = lighting !== "dawn";

  const slopes: number[] = [];
  for (let i = 0; i < n; i++) {
    const i0 = Math.max(0, i - 3);
    const i1 = Math.min(n - 1, i + 3);
    const dx = Math.max(1e-3, andesPts[i1]![0] - andesPts[i0]![0]);
    const dy = andesPts[i1]![1] - andesPts[i0]![1];
    slopes.push(dy / dx);
  }

  const facetPaths: string[] = [];
  let i = 0;
  while (i < n - 1) {
    const westFacing = slopes[i]! < 0;
    const lit = sunFromLeft ? westFacing : !westFacing;
    let j = i + 1;
    while (j < n - 1 && (slopes[j]! < 0) === westFacing) j++;
    if (lit && j - i >= 2) {
      const pts = andesPts.slice(i, j + 1);
      const peakPt = sunFromLeft ? pts[pts.length - 1]! : pts[0]!;
      const spurDx = (mtnBottom - peakPt[1]) * (sunFromLeft ? 0.34 : -0.34);
      const poly: [number, number][] = sunFromLeft
        ? [...pts, [peakPt[0] + spurDx, mtnBottom], [pts[0]![0], mtnBottom]]
        : [...pts, [pts[pts.length - 1]![0], mtnBottom], [peakPt[0] + spurDx, mtnBottom]];
      facetPaths.push(`<path d="${polyPath(poly)}" fill="url(#andes-facet-lit)" opacity="0.72"/>`);
    }
    i = j;
  }

  let maxH = 0;
  for (const [, y] of andesPts) {
    maxH = Math.max(maxH, mtnBottom - y);
  }
  const snowlineBase = mtnBottom - maxH * 0.62;

  const topPts: [number, number][] = [];
  const botPts: [number, number][] = [];
  const snowPaths: string[] = [];
  const flushBand = () => {
    if (topPts.length >= 3) {
      const d = polyPath([...topPts, ...botPts.slice().reverse()]);
      snowPaths.push(`<path d="${d}" fill="url(#snow-lit-grad)" opacity="0.95"/>`);
    }
    topPts.length = 0;
    botPts.length = 0;
  };

  for (let k = 0; k < n; k++) {
    const [x, y] = andesPts[k]!;
    const n1 = detFloat("sn_lo", Math.trunc(x * 0.14));
    const n2 = detFloat("sn_mid", Math.trunc(x * 0.45));
    const n3 = detFloat("sn_hi", Math.trunc(x * 1.15));
    const undul = (0.5 * n1 + 0.32 * n2 + 0.18 * n3 - 0.5) * 16.0;
    const westFacing = slopes[k]! < 0;
    const lit = sunFromLeft ? westFacing : !westFacing;
    const botY = snowlineBase + undul + (lit ? 5.5 : -2.0);
    if (y < botY - 1.2) {
      topPts.push([x, y]);
      botPts.push([x, botY]);
    } else {
      flushBand();
    }
  }
  flushBand();

  const shadowPaths: string[] = [];
  i = 0;
  while (i < n - 1) {
    const westFacing = slopes[i]! < 0;
    const isShadow = sunFromLeft ? !westFacing : westFacing;
    let j = i + 1;
    while (j < n - 1 && (sunFromLeft ? !(slopes[j]! < 0) : slopes[j]! < 0) === isShadow) j++;
    if (isShadow && j - i >= 2) {
      const pts = andesPts.slice(i, j + 1);
      const peakPt = sunFromLeft ? pts[0]! : pts[pts.length - 1]!;
      const spurDx = (mtnBottom - peakPt[1]) * (sunFromLeft ? 0.28 : -0.28);
      const poly: [number, number][] = sunFromLeft
        ? [...pts, [pts[pts.length - 1]![0], mtnBottom], [peakPt[0] + spurDx, mtnBottom]]
        : [...pts, [peakPt[0] + spurDx, mtnBottom], [pts[0]![0], mtnBottom]];
      shadowPaths.push(`<path d="${polyPath(poly)}" fill="url(#snow-shadow-grad)" opacity="0.62"/>`);
    }
    i = j;
  }

  const crestLines: string[] = [];
  for (let k = 3; k < n - 3; k++) {
    const y = andesPts[k]![1];
    if (y < andesPts[k - 2]![1] && y <= andesPts[k + 2]![1] && y < snowlineBase - 6.0) {
      const x = andesPts[k]![0];
      const spurDx = (mtnBottom - y) * (sunFromLeft ? 0.14 : -0.14);
      const dy = Math.min(20.0, (snowlineBase - y) * 0.9);
      crestLines.push(
        `<path d="M${f1(x)},${f1(y)}L${f1(x + spurDx * 0.55)},${f1(y + dy * 0.52)}L${f1(x + spurDx)},${f1(y + dy)}" ` +
          `stroke="${pal.mtn_rock_shadow}" stroke-width="1.2" fill="none" opacity="0.30"/>`,
      );
    }
  }

  return [facetPaths.join(""), snowPaths.join("") + shadowPaths.join("") + crestLines.join("")];
}

function buildPixelClouds(
  width: number,
  horizonY: number,
  palette: Palette,
  seed: string,
  lighting: string,
  atmo: Atmosphere,
): [string, string] {
  const px = Math.max(2, Math.round(width / 580));
  const cTop =
    lighting === "chiaroscuro"
      ? blendHex(palette.cloud_top, palette.cloud_mid, 0.45)
      : palette.cloud_top;
  const cMid = palette.cloud_mid;
  const cLit = palette.cloud_lit;
  const cRim = palette.cloud_rim;

  const makeRibbon = (
    cx: number,
    cy: number,
    spanCols: number,
    rows: number,
    sSeed: string,
  ): string[] => {
    const rects: string[] = [];
    const baseX = Math.round(cx / px);
    const baseY = Math.round(cy / px);
    for (let r = 0; r < rows; r++) {
      const frac = r / Math.max(1, rows - 1);
      const taper = 1.0 - Math.abs(frac - 0.65) * 0.9;
      const rowCols = Math.max(5, Math.round(spanCols * taper));
      const shift = Math.round((detFloat(sSeed, r * 19 + 1) - 0.5) * (spanCols * 0.3));
      const x0 = baseX - Math.floor(rowCols / 2) + shift;
      const y = (baseY + r) * px;
      const fill = frac < 0.24 ? cTop : frac < 0.54 ? cMid : frac < 0.82 ? cLit : cRim;

      let cursor = x0;
      let rem = rowCols;
      let segIdx = 0;
      while (rem > 0) {
        const segLen =
          rem <= 10
            ? rem
            : Math.max(5, Math.trunc(rem * (0.45 + detFloat(sSeed, r * 41 + segIdx) * 0.34)));
        rects.push(`<rect x="${cursor * px}" y="${y}" width="${segLen * px}" height="${px}" fill="${fill}"/>`);
        rem -= segLen;
        if (rem > 0) {
          const gap = 1 + Math.trunc(detFloat(sSeed, r * 53 + segIdx) * 3);
          cursor += segLen + gap;
          rem = Math.max(0, rem - gap);
        }
        segIdx++;
      }

      for (const side of [-1, 1] as const) {
        if (detFloat(sSeed, r * 71 + (side > 0 ? 2 : 5)) > 0.32) {
          const gap = 2 + Math.trunc(detFloat(sSeed, r * 73 + side) * 5);
          const fleck = 2 + Math.trunc(detFloat(sSeed, r * 79 + side) * 4);
          const fx = side > 0 ? x0 + rowCols + gap : x0 - gap - fleck;
          rects.push(`<rect x="${fx * px}" y="${y}" width="${fleck * px}" height="${px}" fill="${fill}"/>`);
        }
      }
    }
    return rects;
  };

  const hiElems: string[] = [];
  for (let i = 0; i < atmo.cloudHiCount; i++) {
    const cx = (i + 0.18 + detFloat(seed, i * 11) * 0.65) * (width / Math.max(1, atmo.cloudHiCount));
    const cy = horizonY * (0.1 + detFloat(seed, i * 11 + 1) * 0.32);
    const span = Math.trunc((34 + detFloat(seed, i * 11 + 2) * 44) * atmo.cloudSpanScale);
    const rows = 3 + Math.trunc(detFloat(seed, i * 11 + 3) * 2);
    hiElems.push(...makeRibbon(cx, cy, span, rows, `${seed}:hi:${i}`));
  }

  const loElems: string[] = [];
  for (let i = 0; i < atmo.cloudLoCount; i++) {
    const cx =
      (i + 0.12 + detFloat(seed, 500 + i * 13) * 0.78) * (width / Math.max(1, atmo.cloudLoCount));
    const cy = horizonY * (0.43 + detFloat(seed, 500 + i * 13 + 1) * 0.25);
    const span = Math.trunc((22 + detFloat(seed, 500 + i * 13 + 2) * 34) * atmo.cloudSpanScale);
    const rows = 2 + Math.trunc(detFloat(seed, 500 + i * 13 + 3) * 2);
    loElems.push(...makeRibbon(cx, cy, span, rows, `${seed}:lo:${i}`));
  }

  const defsSvg =
    `<g id="cloud-strip-hi">${hiElems.join("")}</g>` +
    `<g id="cloud-strip-lo">${loElems.join("")}</g>`;
  const layersSvg =
    `<g id="clouds-high" opacity="${f2(atmo.cloudOpHi)}" class="cloud-slow">` +
    `<use href="#cloud-strip-hi" x="${-width}" y="0"/>` +
    `<use href="#cloud-strip-hi" x="0" y="0"/>` +
    `<use href="#cloud-strip-hi" x="${width}" y="0"/>` +
    `<use href="#cloud-strip-hi" x="${width * 2}" y="0"/>` +
    `</g>` +
    `<g id="clouds-low" opacity="${f2(atmo.cloudOpLo)}" class="cloud-fast">` +
    `<use href="#cloud-strip-lo" x="${-width}" y="0"/>` +
    `<use href="#cloud-strip-lo" x="0" y="0"/>` +
    `<use href="#cloud-strip-lo" x="${width}" y="0"/>` +
    `<use href="#cloud-strip-lo" x="${width * 2}" y="0"/>` +
    `</g>`;
  return [defsSvg, layersSvg];
}

function buildStars(
  width: number,
  horizonY: number,
  isNight: boolean,
  lighting: string,
  starMult: number,
): string {
  if (starMult <= 0.02 || (!isNight && lighting !== "chiaroscuro")) return "";
  const count = isNight ? 58 : 16;
  const baseOp = Math.min(0.95, (isNight ? 0.84 : 0.36) * starMult);
  const maxY = horizonY * (isNight ? 0.64 : 0.32);
  const elems: string[] = [];
  for (let i = 0; i < count; i++) {
    const x = detFloat("stars", i * 5) * width;
    const y = 4.0 + detFloat("stars", i * 5 + 1) * Math.max(12.0, maxY - 4.0);
    const r = 0.5 + detFloat("stars", i * 5 + 2) * (isNight ? 0.85 : 0.55);
    const op = 0.45 + detFloat("stars", i * 5 + 3) * 0.55;
    elems.push(
      `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(r)}" fill="#eef4ff" opacity="${f2(op)}" class="star-${(i % 3) + 1}"/>`,
    );
  }
  return `<g id="stars" opacity="${f2(baseOp)}">${elems.join("")}</g>`;
}

function buildCelestial(
  width: number,
  horizonY: number,
  isNight: boolean,
  lighting: string,
  weather: WeatherPreset,
): [string, string] {
  if (weather !== "clear" && weather !== "partly_cloudy") return ["", '<g id="celestial"/>'];
  if (isNight) {
    const mx = width * 0.72;
    const my = horizonY * 0.24;
    const mr = Math.max(7.0, horizonY * 0.048);
    const op = weather === "clear" ? 0.92 : 0.72;
    const defs =
      '<radialGradient id="moon-glow" cx="50%" cy="50%" r="50%">' +
      '<stop offset="0%" stop-color="#e8f0ff" stop-opacity="0.34"/>' +
      '<stop offset="45%" stop-color="#b8ccf5" stop-opacity="0.12"/>' +
      '<stop offset="100%" stop-color="#88a4dc" stop-opacity="0"/>' +
      "</radialGradient>" +
      '<mask id="moon-crescent-mask">' +
      `<rect x="${f1(mx - mr * 2)}" y="${f1(my - mr * 2)}" width="${f1(mr * 4)}" height="${f1(mr * 4)}" fill="#ffffff"/>` +
      `<circle cx="${f1(mx + mr * 0.42)}" cy="${f1(my - mr * 0.14)}" r="${f1(mr * 0.88)}" fill="#000000"/>` +
      "</mask>";
    const layer =
      `<g id="celestial" opacity="${f2(op)}">` +
      `<circle cx="${f1(mx)}" cy="${f1(my)}" r="${f1(mr * 4.4)}" fill="url(#moon-glow)" class="celestial-breathe"/>` +
      `<circle cx="${f1(mx)}" cy="${f1(my)}" r="${f1(mr)}" fill="#f2f6ff" mask="url(#moon-crescent-mask)"/>` +
      "</g>";
    return [defs, layer];
  }
  if (lighting === "day" && weather === "clear") {
    const sx = width * 0.17;
    const sy = horizonY * 0.22;
    const sr = horizonY * 0.42;
    const defs =
      '<radialGradient id="sun-glow" cx="50%" cy="50%" r="50%">' +
      '<stop offset="0%" stop-color="#fff9e2" stop-opacity="0.48"/>' +
      '<stop offset="35%" stop-color="#ffe7ad" stop-opacity="0.18"/>' +
      '<stop offset="100%" stop-color="#ffd98a" stop-opacity="0"/>' +
      "</radialGradient>";
    const layer =
      '<g id="celestial">' +
      `<circle cx="${f1(sx)}" cy="${f1(sy)}" r="${f1(sr)}" fill="url(#sun-glow)" class="celestial-breathe"/>` +
      "</g>";
    return [defs, layer];
  }
  return ["", '<g id="celestial"/>'];
}

function buildWeatherEffects(
  width: number,
  height: number,
  horizonY: number,
  weather: WeatherPreset,
  isNight: boolean,
): [string, string, string] {
  if (weather === "clear" || weather === "partly_cloudy" || weather === "overcast") {
    return ["", '<g id="weather"/>', ""];
  }

  if (weather === "fog") {
    const fogColor = isNight ? "#9cb0c9" : "#e8eef5";
    const bandY1 = horizonY * 0.56;
    const bandY2 = horizonY * 0.74;
    const bandH1 = height * 0.26;
    const bandH2 = height * 0.24;
    const defs =
      '<radialGradient id="fog-ribbon-grad" cx="50%" cy="50%" r="50%">' +
      `<stop offset="0%" stop-color="${fogColor}" stop-opacity="${f2(isNight ? 0.26 : 0.4)}"/>` +
      `<stop offset="55%" stop-color="${fogColor}" stop-opacity="${f2(isNight ? 0.14 : 0.22)}"/>` +
      `<stop offset="100%" stop-color="${fogColor}" stop-opacity="0"/>` +
      "</radialGradient>" +
      '<g id="fog-ribbon-a">' +
      `<ellipse cx="${f1(width * 0.2)}" cy="${f1(bandY1 + bandH1 * 0.48)}" rx="${f1(width * 0.34)}" ry="${f1(bandH1 * 0.62)}" fill="url(#fog-ribbon-grad)"/>` +
      `<ellipse cx="${f1(width * 0.68)}" cy="${f1(bandY1 + bandH1 * 0.44)}" rx="${f1(width * 0.38)}" ry="${f1(bandH1 * 0.56)}" fill="url(#fog-ribbon-grad)"/>` +
      "</g>" +
      '<g id="fog-ribbon-b">' +
      `<ellipse cx="${f1(width * 0.42)}" cy="${f1(bandY2 + bandH2 * 0.5)}" rx="${f1(width * 0.4)}" ry="${f1(bandH2 * 0.58)}" fill="url(#fog-ribbon-grad)"/>` +
      `<ellipse cx="${f1(width * 0.9)}" cy="${f1(bandY2 + bandH2 * 0.48)}" rx="${f1(width * 0.32)}" ry="${f1(bandH2 * 0.52)}" fill="url(#fog-ribbon-grad)"/>` +
      "</g>";
    const layer =
      '<g id="weather" pointer-events="none">' +
      '<g class="fog-drift-a">' +
      `<use href="#fog-ribbon-a" x="${-width}" y="0"/>` +
      '<use href="#fog-ribbon-a" x="0" y="0"/>' +
      `<use href="#fog-ribbon-a" x="${width}" y="0"/>` +
      `<use href="#fog-ribbon-a" x="${width * 2}" y="0"/>` +
      "</g>" +
      '<g class="fog-drift-b">' +
      `<use href="#fog-ribbon-b" x="${-width * 2}" y="0"/>` +
      `<use href="#fog-ribbon-b" x="${-width}" y="0"/>` +
      '<use href="#fog-ribbon-b" x="0" y="0"/>' +
      `<use href="#fog-ribbon-b" x="${width}" y="0"/>` +
      "</g></g>";
    const css = `
    .fog-drift-a { animation: fog-left 72s linear infinite; }
    .fog-drift-b { animation: fog-right 96s linear infinite; }
    @keyframes fog-left { from { transform: translateX(0); } to { transform: translateX(-${width}px); } }
    @keyframes fog-right { from { transform: translateX(0); } to { transform: translateX(${width}px); } }`;
    return [defs, layer, css];
  }

  if (weather === "rain" || weather === "storm") {
    const isStorm = weather === "storm";
    const tileH = 180;
    const slantX = isStorm ? -26 : -16;
    const farCount = isStorm ? 72 : 48;
    const nearCount = isStorm ? 54 : 34;
    const dropColor = isNight ? "#c8dcff" : "#dbe7f5";
    const spanX = width + 240;

    const farLines: string[] = [];
    for (let i = 0; i < farCount; i++) {
      const x = detFloat("rain-far", i * 4) * spanX - 60;
      const y = detFloat("rain-far", i * 4 + 1) * tileH;
      const len = 14 + detFloat("rain-far", i * 4 + 2) * 10;
      const dx = len * (slantX / tileH);
      const op = 0.16 + detFloat("rain-far", i * 4 + 3) * 0.16;
      farLines.push(
        `<line x1="${f1(x)}" y1="${f1(y)}" x2="${f1(x + dx)}" y2="${f1(y + len)}" ` +
          `stroke="${dropColor}" stroke-width="0.9" stroke-linecap="round" opacity="${f2(op)}"/>`,
      );
    }

    const nearLines: string[] = [];
    for (let i = 0; i < nearCount; i++) {
      const x = detFloat("rain-near", i * 4) * spanX - 60;
      const y = detFloat("rain-near", i * 4 + 1) * tileH;
      const len = 20 + detFloat("rain-near", i * 4 + 2) * 14;
      const dx = len * (slantX / tileH);
      const op = 0.24 + detFloat("rain-near", i * 4 + 3) * 0.24;
      nearLines.push(
        `<line x1="${f1(x)}" y1="${f1(y)}" x2="${f1(x + dx)}" y2="${f1(y + len)}" ` +
          `stroke="${dropColor}" stroke-width="1.25" stroke-linecap="round" opacity="${f2(op)}"/>`,
      );
    }

    let defs =
      `<g id="rain-tile-far">${farLines.join("")}</g>` +
      `<g id="rain-tile-near">${nearLines.join("")}</g>`;
    if (isStorm) {
      defs +=
        '<radialGradient id="storm-flash-grad" cx="62%" cy="18%" r="58%">' +
        '<stop offset="0%" stop-color="#e8f1ff" stop-opacity="0.58"/>' +
        '<stop offset="55%" stop-color="#b8d0ff" stop-opacity="0.22"/>' +
        '<stop offset="100%" stop-color="#8ab0f8" stop-opacity="0"/>' +
        "</radialGradient>";
    }

    const nTiles = Math.floor(height / tileH) + 3;
    const farUses: string[] = [];
    const nearUses: string[] = [];
    for (let k = -1; k < nTiles; k++) {
      farUses.push(`<use href="#rain-tile-far" x="${k * slantX}" y="${k * tileH}"/>`);
      nearUses.push(`<use href="#rain-tile-near" x="${k * slantX}" y="${k * tileH}"/>`);
    }

    const flashRect = isStorm
      ? `<rect id="storm-flash" width="${width}" height="${f1(horizonY + 40)}" fill="url(#storm-flash-grad)" class="storm-flash"/>`
      : "";
    const layer =
      '<g id="weather" pointer-events="none">' +
      flashRect +
      `<g class="rain-far">${farUses.join("")}</g>` +
      `<g class="rain-near">${nearUses.join("")}</g>` +
      "</g>";

    let css = `
    .rain-far { animation: rain-fall ${isStorm ? "1.05" : "1.45"}s linear infinite; }
    .rain-near { animation: rain-fall ${isStorm ? "0.64" : "0.88"}s linear infinite; }
    @keyframes rain-fall {
      from { transform: translate(0, 0); }
      to { transform: translate(${slantX}px, ${tileH}px); }
    }`;
    if (isStorm) {
      css += `
    .storm-flash { opacity: 0; animation: storm-flash 11s linear infinite; }
    @keyframes storm-flash {
      0%, 88% { opacity: 0; }
      89.5% { opacity: 0.72; }
      90.8% { opacity: 0.10; }
      92.0% { opacity: 0.52; }
      95%, 100% { opacity: 0; }
    }`;
    }
    return [defs, layer, css];
  }

  // Snow
  const tileH = 200;
  const farDx = -18;
  const nearDx = -30;
  const spanX = width + 240;
  const farFlakes: string[] = [];
  for (let i = 0; i < 52; i++) {
    const x = detFloat("snow-far", i * 4) * spanX - 60;
    const y = detFloat("snow-far", i * 4 + 1) * tileH;
    const r = 0.9 + detFloat("snow-far", i * 4 + 2) * 0.8;
    const op = 0.3 + detFloat("snow-far", i * 4 + 3) * 0.3;
    farFlakes.push(`<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(r)}" fill="#f0f6ff" opacity="${f2(op)}"/>`);
  }
  const nearFlakes: string[] = [];
  for (let i = 0; i < 38; i++) {
    const x = detFloat("snow-near", i * 4) * spanX - 60;
    const y = detFloat("snow-near", i * 4 + 1) * tileH;
    const r = 1.4 + detFloat("snow-near", i * 4 + 2) * 1.1;
    const op = 0.45 + detFloat("snow-near", i * 4 + 3) * 0.35;
    nearFlakes.push(`<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(r)}" fill="#ffffff" opacity="${f2(op)}"/>`);
  }
  const defs =
    `<g id="snow-tile-far">${farFlakes.join("")}</g>` +
    `<g id="snow-tile-near">${nearFlakes.join("")}</g>`;
  const nTiles = Math.floor(height / tileH) + 3;
  const farUses: string[] = [];
  const nearUses: string[] = [];
  for (let k = -1; k < nTiles; k++) {
    farUses.push(`<use href="#snow-tile-far" x="${k * farDx}" y="${k * tileH}"/>`);
    nearUses.push(`<use href="#snow-tile-near" x="${k * nearDx}" y="${k * tileH}"/>`);
  }
  const layer =
    '<g id="weather" pointer-events="none">' +
    `<g class="snow-far">${farUses.join("")}</g>` +
    `<g class="snow-near">${nearUses.join("")}</g>` +
    "</g>";
  const css = `
    .snow-far { animation: snow-fall-far 9.5s linear infinite; }
    .snow-near { animation: snow-fall-near 6.2s linear infinite; }
    @keyframes snow-fall-far { from { transform: translate(0, 0); } to { transform: translate(${farDx}px, ${tileH}px); } }
    @keyframes snow-fall-near { from { transform: translate(0, 0); } to { transform: translate(${nearDx}px, ${tileH}px); } }`;
  return [defs, layer, css];
}

function buildLights(lights: LightDot[] | undefined, lightMult: number, lampBoost: number): string {
  if (lightMult <= 0.05 || !lights || lights.length === 0) return "";
  const strength = Math.min(0.58, (0.18 + lightMult * 0.09) * lampBoost);
  const elems = lights.map((l, idx) => {
    const r = Math.max(4.0, l.r * 2.0);
    return `<circle cx="${f1(l.x)}" cy="${f1(l.y)}" r="${f1(r)}" fill="url(#lamp-halo)" class="lamp-${(idx % 3) + 1}"/>`;
  });
  return `<g id="lights-glow" opacity="${f2(strength)}" style="mix-blend-mode:screen">${elems.join("")}</g>`;
}

function buildHud(width: number, height: number, hudLabel: string): string {
  const text = hudLabel.trim();
  if (!text) return '<g id="hud"/>';
  const safe = escapeXml(text);
  const fontSz = Math.max(11, Math.round(height * 0.026));
  const padX = 12;
  const pillH = Math.round(fontSz * 1.9);
  const pillW = Math.max(84, Math.round(text.length * fontSz * 0.58 + padX * 2));
  const rx = Number((width * 0.982 - pillW).toFixed(1));
  const ry = Number((height * 0.048).toFixed(1));
  const tx = Number((rx + pillW / 2.0).toFixed(1));
  const ty = Number((ry + pillH * 0.67).toFixed(1));
  return (
    '<g id="hud">' +
    `<rect x="${rx}" y="${ry}" width="${pillW}" height="${pillH}" rx="${f1(pillH / 2)}" ` +
    'fill="#090b12" fill-opacity="0.46" stroke="#ffffff" stroke-opacity="0.18" stroke-width="1"/>' +
    `<text x="${tx}" y="${ty}" text-anchor="middle" ` +
    `font-family="ui-sans-serif, system-ui, -apple-system, sans-serif" ` +
    `font-size="${fontSz}" font-weight="500" letter-spacing="0.3" ` +
    `fill="#f4f6fb" opacity="0.92">${safe}</text>` +
    "</g>"
  );
}

export async function assembleSvg(opts: {
  platePath: string;
  layersPath: string;
  outPath: string;
  signature?: string;
  animate?: boolean;
  weather?: WeatherPreset;
  hudLabel?: string;
}): Promise<{ out: string; svgBytes: number; plateBytes: number; width: number; height: number; weather: WeatherPreset }> {
  const weather = opts.weather ?? "partly_cloudy";
  const animate = opts.animate ?? true;
  const data = (await Bun.file(opts.layersPath).json()) as LayersData;
  const plateBytes = await Bun.file(opts.platePath).bytes();
  const mime = opts.platePath.toLowerCase().endsWith(".webp") ? "image/webp" : "image/png";
  const b64Plate = Buffer.from(plateBytes).toString("base64");

  const w = data.width;
  const h = data.height;
  const lighting = data.lighting;
  const isNight = data.is_night;
  const horizonY = data.horizon_y;
  const { skyStops, pal, atmo } = applyWeatherPalette(
    data.sky_stops,
    data.palette,
    weather,
    lighting,
    isNight,
  );
  const mtnBottom = horizonY + 28.0;

  const backD = ridgePath(data.mountains.back_ridges, mtnBottom);
  const andesD = ridgePath(data.mountains.andes, mtnBottom);
  const precordD = ridgePath(data.mountains.precordillera, mtnBottom);
  const foothillD = ridgePath(data.mountains.foothills, mtnBottom);
  const [facetsSvg, snowSvg] = buildAndesFacetsAndSnow(data.mountains.andes, mtnBottom, lighting, pal);

  const snowShadowTop =
    lighting === "chiaroscuro" || lighting === "night"
      ? blendHex(pal.mtn_snow_shadow, pal.mtn_snow_lit, 0.28)
      : pal.mtn_snow_shadow;
  const snowShadowBot = blendHex(pal.mtn_snow_shadow, pal.mtn_rock_shadow, 0.35);

  const starsSvg = buildStars(w, horizonY, isNight, lighting, atmo.starMult);
  const [celestialDefs, celestialSvg] = buildCelestial(w, horizonY, isNight, lighting, weather);
  const [cloudDefsSvg, cloudLayersSvg] = buildPixelClouds(
    w,
    horizonY,
    pal,
    `curico-${lighting}-${weather}`,
    lighting,
    atmo,
  );
  const lightsSvg = buildLights(data.lights, data.light_mult, atmo.lampBoost);
  const [weatherDefs, weatherSvg, weatherCss] = buildWeatherEffects(w, h, horizonY, weather, isNight);
  const hudSvg = buildHud(w, h, opts.hudLabel ?? "");

  let sigSvg = "";
  const sigTrimmed = (opts.signature ?? "").trim();
  if (sigTrimmed) {
    const sigText = escapeXml(sigTrimmed);
    const sigX = Number((w * 0.022).toFixed(1));
    const sigY = Number((h * 0.102).toFixed(1));
    const fontSz = Math.max(18, Math.round(h * 0.054));
    sigSvg =
      '<g id="signature">' +
      `<ellipse cx="${f1(sigX + fontSz * 1.9)}" cy="${f1(sigY - fontSz * 0.32)}" rx="${f1(fontSz * 3.1)}" ry="${f1(fontSz * 1.15)}" fill="url(#sig-scrim)"/>` +
      `<text x="${f1(sigX + 1.5)}" y="${f1(sigY + 1.8)}" font-family="Georgia, 'Times New Roman', serif" font-style="italic" font-size="${fontSz}" letter-spacing="0.7" fill="#090712" opacity="0.72">${sigText}</text>` +
      `<text x="${f1(sigX)}" y="${f1(sigY)}" font-family="Georgia, 'Times New Roman', serif" font-style="italic" font-size="${fontSz}" letter-spacing="0.7" fill="#fff3dc" opacity="0.96">${sigText}</text>` +
      "</g>";
  }

  const animCss = animate
    ? `
    .cloud-slow { animation: drift-slow ${atmo.cloudSlowS}s linear infinite; }
    .cloud-fast { animation: drift-fast ${atmo.cloudFastS}s linear infinite; }
    @keyframes drift-slow { from { transform: translateX(0); } to { transform: translateX(-${w}px); } }
    @keyframes drift-fast { from { transform: translateX(0); } to { transform: translateX(-${w}px); } }
    .star-1 { animation: twinkle 3.8s ease-in-out infinite; }
    .star-2 { animation: twinkle 5.1s ease-in-out 1.4s infinite; }
    .star-3 { animation: twinkle 4.4s ease-in-out 2.7s infinite; }
    @keyframes twinkle { 0%, 100% { opacity: 0.35; } 50% { opacity: 1.0; } }
    .celestial-breathe { animation: celestial-breathe 8s ease-in-out infinite; }
    @keyframes celestial-breathe { 0%, 100% { opacity: 0.78; } 50% { opacity: 1.0; } }
    .lamp-1 { animation: lamp-pulse 4.2s ease-in-out infinite; }
    .lamp-2 { animation: lamp-pulse 5.6s ease-in-out 1.2s infinite; }
    .lamp-3 { animation: lamp-pulse 4.9s ease-in-out 2.5s infinite; }
    @keyframes lamp-pulse { 0%, 100% { opacity: 0.55; } 50% { opacity: 1.0; } }${weatherCss}
    @media (prefers-reduced-motion: reduce) {
      .cloud-slow, .cloud-fast, .star-1, .star-2, .star-3, .celestial-breathe,
      .lamp-1, .lamp-2, .lamp-3, .fog-drift-a, .fog-drift-b,
      .rain-far, .rain-near, .storm-flash, .snow-far, .snow-near { animation: none; }
    }`
    : "";

  const horizonPct = Math.min(100, Math.max(10, (horizonY / h) * 100));
  const vigEdge = Math.min(
    0.46,
    Math.max(0, data.vignette_strength * (weather === "rain" || weather === "storm" ? 1.18 : 1.05)),
  );
  const mistTop = horizonY * 0.64;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Curicó, Chile — deterministic voxel panorama (${lighting}, ${weather})" data-lighting="${lighting}" data-weather="${weather}" style="--sky-0:${skyStops[0]};--sky-1:${skyStops[1]};--sky-2:${skyStops[2]};--sky-3:${skyStops[3]};--sky-4:${skyStops[4]};--sky-5:${skyStops[5]};--vignette-opacity:${vigEdge.toFixed(3)}">
  <title>Curicó, Chile — ${lighting} (${weather.replaceAll("_", " ")})</title>
  <defs>
    <clipPath id="frame-clip"><rect width="${w}" height="${h}"/></clipPath>
    <clipPath id="sky-clip"><rect width="${w}" height="${f1(mtnBottom)}"/></clipPath>
    <clipPath id="andes-clip"><path d="${andesD}"/></clipPath>
    <linearGradient id="sky-grad" x1="0" y1="0" x2="0" y2="${f1(horizonY)}" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="${skyStops[0]}"/>
      <stop offset="17%" stop-color="${skyStops[1]}"/>
      <stop offset="36%" stop-color="${skyStops[2]}"/>
      <stop offset="56%" stop-color="${skyStops[3]}"/>
      <stop offset="76%" stop-color="${skyStops[4]}"/>
      <stop offset="100%" stop-color="${skyStops[5]}"/>
    </linearGradient>
    <radialGradient id="horizon-glow" cx="56%" cy="${f1(horizonPct)}%" r="54%">
      <stop offset="0%" stop-color="${skyStops[5]}" stop-opacity="${f2(atmo.horizonGlow)}"/>
      <stop offset="60%" stop-color="${skyStops[4]}" stop-opacity="${f2(atmo.horizonGlow * 0.33)}"/>
      <stop offset="100%" stop-color="${skyStops[2]}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="back-ridge-grad" x1="0" y1="${f1(horizonY * 0.45)}" x2="0" y2="${f1(mtnBottom)}" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="${pal.back_ridge_lit}"/>
      <stop offset="65%" stop-color="${pal.back_ridge_shadow}"/>
      <stop offset="100%" stop-color="${pal.valley_haze}"/>
    </linearGradient>
    <linearGradient id="andes-rock-grad" x1="0" y1="${f1(horizonY * 0.3)}" x2="0" y2="${f1(mtnBottom)}" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="${pal.mtn_rock_shadow}"/>
      <stop offset="65%" stop-color="${pal.mtn_rock_shadow}"/>
      <stop offset="100%" stop-color="${pal.valley_haze}"/>
    </linearGradient>
    <linearGradient id="andes-facet-lit" x1="0" y1="${f1(horizonY * 0.32)}" x2="0" y2="${f1(mtnBottom)}" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="${pal.mtn_rock_lit}"/>
      <stop offset="75%" stop-color="${pal.mtn_rock_shadow}"/>
      <stop offset="100%" stop-color="${pal.valley_haze}"/>
    </linearGradient>
    <linearGradient id="snow-lit-grad" x1="0" y1="${f1(horizonY * 0.28)}" x2="0" y2="${f1(horizonY * 0.85)}" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="${pal.mtn_snow_bright}"/>
      <stop offset="100%" stop-color="${pal.mtn_snow_lit}"/>
    </linearGradient>
    <linearGradient id="snow-shadow-grad" x1="0" y1="${f1(horizonY * 0.28)}" x2="0" y2="${f1(horizonY * 0.85)}" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="${snowShadowTop}"/>
      <stop offset="100%" stop-color="${snowShadowBot}"/>
    </linearGradient>
    <linearGradient id="precord-grad" x1="0" y1="${f1(horizonY * 0.65)}" x2="0" y2="${f1(mtnBottom)}" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="${pal.precord_lit}"/>
      <stop offset="100%" stop-color="${pal.precord_shadow}"/>
    </linearGradient>
    <linearGradient id="foothill-grad" x1="0" y1="${f1(horizonY * 0.78)}" x2="0" y2="${f1(mtnBottom)}" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="${pal.foothill_lit}"/>
      <stop offset="100%" stop-color="${pal.foothill_shadow}"/>
    </linearGradient>
    <linearGradient id="valley-mist" x1="0" y1="${f1(mistTop)}" x2="0" y2="${f1(mtnBottom)}" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="${pal.valley_haze}" stop-opacity="0"/>
      <stop offset="72%" stop-color="${pal.valley_haze}" stop-opacity="${f2(atmo.mistMid)}"/>
      <stop offset="100%" stop-color="${pal.valley_haze}" stop-opacity="${f2(atmo.mistBot)}"/>
    </linearGradient>
    <radialGradient id="lamp-halo" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#ffe7a8" stop-opacity="0.95"/>
      <stop offset="40%" stop-color="#ffaa4c" stop-opacity="0.42"/>
      <stop offset="100%" stop-color="#ff7a20" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="sig-scrim" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#090712" stop-opacity="0.34"/>
      <stop offset="100%" stop-color="#090712" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="vignette-grad" cx="50%" cy="50%" r="74%">
      <stop offset="56%" stop-color="#000000" stop-opacity="0"/>
      <stop offset="100%" stop-color="#05040a" stop-opacity="${vigEdge.toFixed(3)}"/>
    </radialGradient>
    ${celestialDefs}
    ${cloudDefsSvg}
    ${weatherDefs}
    <style>${animCss}
    </style>
  </defs>
  <g clip-path="url(#frame-clip)">
    <g id="sky" clip-path="url(#sky-clip)">
      <rect width="${w}" height="${f1(mtnBottom)}" fill="url(#sky-grad)"/>
      <rect width="${w}" height="${f1(mtnBottom)}" fill="url(#horizon-glow)"/>
      ${starsSvg}
      ${celestialSvg}
      ${cloudLayersSvg}
    </g>
    <g id="mountains" clip-path="url(#sky-clip)">
      <path id="andes-back" d="${backD}" fill="url(#back-ridge-grad)"/>
      <path id="andes-main" d="${andesD}" fill="url(#andes-rock-grad)"/>
      <g id="andes-facets" clip-path="url(#andes-clip)">${facetsSvg}</g>
      <g id="andes-snow" clip-path="url(#andes-clip)">${snowSvg}</g>
      <path id="precordillera" d="${precordD}" fill="url(#precord-grad)"/>
      <path id="foothills" d="${foothillD}" fill="url(#foothill-grad)"/>
      <rect x="0" y="${f1(mistTop)}" width="${w}" height="${f1(mtnBottom - mistTop)}" fill="url(#valley-mist)"/>
    </g>
    <image id="city-plate" x="0" y="0" width="${w}" height="${h}" href="data:${mime};base64,${b64Plate}"/>
    ${lightsSvg}
    ${weatherSvg}
    <rect id="vignette" width="${w}" height="${h}" fill="url(#vignette-grad)" pointer-events="none"/>
    ${sigSvg}
    ${hudSvg}
  </g>
</svg>
`;

  await Bun.write(opts.outPath, svg);
  return {
    out: opts.outPath,
    svgBytes: Buffer.byteLength(svg, "utf8"),
    plateBytes: plateBytes.byteLength,
    width: w,
    height: h,
    weather,
  };
}

function parseCli(argv: string[]): Record<string, string | boolean> {
  const out: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (!arg.startsWith("--")) continue;
    const key = arg.slice(2);
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith("--")) {
      out[key] = next;
      i++;
    } else {
      out[key] = true;
    }
  }
  return out;
}

async function resolvePlatePath(dir: string, stem: string): Promise<string> {
  const webp = `${dir}/${stem}_plate.webp`;
  if (await Bun.file(webp).exists()) return webp;
  const png = `${dir}/${stem}_plate.png`;
  if (await Bun.file(png).exists()) return png;
  throw new Error(`Plate not found: expected ${webp} or ${png}`);
}

async function main() {
  const args = parseCli(Bun.argv.slice(2));
  const signature = typeof args.signature === "string" ? args.signature : "SkrOYC";
  const animate = args["no-animate"] !== true;

  if (args.daily === true) {
    const assetsDir = String(args["assets-dir"] ?? "assets/plates");
    const outDir = String(args["out-dir"] ?? "assets");
    const lightName = String(args["light-name"] ?? "day");
    const darkName = String(args["dark-name"] ?? "night");
    const showHud = args["show-hud"] === true;

    let weatherInfo: WeatherInfo;
    if (typeof args.weather === "string") {
      const preset = args.weather as WeatherPreset;
      if (!WEATHER_PRESETS.includes(preset)) {
        throw new Error(`Invalid --weather "${preset}". Expected one of: ${WEATHER_PRESETS.join(", ")}`);
      }
      const label = preset.replaceAll("_", " ").replace(/^\w/, (c) => c.toUpperCase());
      weatherInfo = {
        date: "manual",
        preset,
        label,
        hud: `Curicó · ${label}`,
        source: "manual",
      };
    } else if (typeof args["mock-code"] === "string") {
      const code = Number(args["mock-code"]);
      const preset = mapWmoToPreset(code);
      const label = WMO_LABELS[code] ?? preset.replaceAll("_", " ");
      weatherInfo = {
        date: "mock",
        wmo_code: code,
        preset,
        label,
        hud: `Curicó · 11°/24°C · ${label}`,
        source: "mock",
      };
    } else {
      weatherInfo = await fetchDailyWeather();
    }

    const hudLabel = showHud ? weatherInfo.hud : "";
    const outputs: Record<string, unknown> = {};
    for (const [mode, stem, outName] of [
      ["light", lightName, "banner-day.svg"],
      ["dark", darkName, "banner-night.svg"],
    ] as const) {
      outputs[mode] = await assembleSvg({
        platePath: await resolvePlatePath(assetsDir, stem),
        layersPath: `${assetsDir}/${stem}_layers.json`,
        outPath: `${outDir}/${outName}`,
        signature,
        animate,
        weather: weatherInfo.preset,
        hudLabel,
      });
    }
    console.log(JSON.stringify({ weather: weatherInfo, outputs }, null, 2));
    return;
  }

  const platePath = String(args.plate ?? "");
  const layersPath = String(args.layers ?? "");
  const outPath = String(args.out ?? "");
  if (!platePath || !layersPath || !outPath) {
    console.error(
      "Usage:\n" +
        "  bun scripts/build-banner.ts --plate <plate.webp|png> --layers <layers.json> --out <out.svg> [--weather rain] [--signature SkrOYC] [--hud '...']\n" +
        "  bun scripts/build-banner.ts --daily --assets-dir <dir> --out-dir <dir> [--weather ... | --mock-code 63] [--show-hud]",
    );
    process.exit(1);
  }

  const weather = (typeof args.weather === "string" ? args.weather : "partly_cloudy") as WeatherPreset;
  if (!WEATHER_PRESETS.includes(weather)) {
    throw new Error(`Invalid --weather "${weather}". Expected one of: ${WEATHER_PRESETS.join(", ")}`);
  }
  const hudLabel = typeof args.hud === "string" ? args.hud : "";
  const info = await assembleSvg({ platePath, layersPath, outPath, signature, animate, weather, hudLabel });
  console.log(
    `Assembled ${info.out} (${info.width}x${info.height}, weather=${info.weather}) | ` +
      `plate=${(info.plateBytes / 1024).toFixed(1)} KiB | total_svg=${(info.svgBytes / 1024).toFixed(1)} KiB`,
  );
}

if (import.meta.main) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
