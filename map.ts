// Hand-drawn SVG battle map, insignia and icons. Everything here is purely visual:
// terrain has no effect on the game rules.
// Index order matches FRONTS in config.ts: North, East, Center, West, South.

import { FRONTS } from "./config";
import terrainImg from "./assets/terrain.webp";
import cardBg1 from "./assets/cards/card-1.webp";
import cardBg2 from "./assets/cards/card-2.webp";
import cardBg3 from "./assets/cards/card-3.webp";
import cardBg4 from "./assets/cards/card-4.webp";
import fxFlash from "./assets/fx/flash.webp";
import fxShock from "./assets/fx/shockwave.webp";
import fxSmoke from "./assets/fx/smoke.webp";
import fxSparks from "./assets/fx/sparks.webp";
import emblemGreen from "./assets/emblems/green-chevrons.webp";
import emblemBlue from "./assets/emblems/blue-eye.webp";
import emblemSteel from "./assets/emblems/steel-chevrons.webp";
import emblemRed from "./assets/emblems/red-star.webp";
import rkRecruit from "./assets/ranks/recruit.webp";
import rkPrivate from "./assets/ranks/private.webp";
import rkCorporal from "./assets/ranks/corporal.webp";
import rkSergeant from "./assets/ranks/sergeant.webp";
import rkLieutenant from "./assets/ranks/lieutenant.webp";
import rkCaptain from "./assets/ranks/captain.webp";
import rkMajor from "./assets/ranks/major.webp";
import rkColonel from "./assets/ranks/colonel.webp";
import rkGeneral from "./assets/ranks/general.webp";

interface Region {
  path: string;
  cx: number;
  cy: number;
  grid: string;
  terrain: string;
}

// Theatre layout: a central plain framed by four sectors that run out to the
// map edges, separated by hand-drawn front lines (shared, so borders match).
type Pt = [number, number];
const TL: Pt = [154, 112], TR: Pt = [326, 105], BR: Pt = [337, 252], BL: Pt = [144, 256];
const OTL: Pt = [-8, -8], OTR: Pt = [488, -8], OBR: Pt = [488, 368], OBL: Pt = [-8, 368];

/** A slightly wavering line from a to b (deterministic, so it never changes). */
function wobble(a: Pt, b: Pt, seed: number, amp = 3.2, steps = 14): Pt[] {
  const r = rngLine(seed);
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len, ny = dx / len;
  const bow = (r() - 0.5) * amp * 2.2;
  const pts: Pt[] = [a];
  for (let k = 1; k < steps; k++) {
    const t = k / steps;
    const off = Math.sin(t * Math.PI) * bow + (r() - 0.5) * amp;
    pts.push([+(a[0] + dx * t + nx * off).toFixed(1), +(a[1] + dy * t + ny * off).toFixed(1)]);
  }
  pts.push(b);
  return pts;
}
function rngLine(seed: number) {
  let x = seed * 9301 + 49297;
  return () => ((x = (x * 9301 + 49297) % 233280) / 233280);
}
const L_TL = wobble(TL, OTL, 11), L_TR = wobble(TR, OTR, 23), L_BR = wobble(BR, OBR, 37), L_BL = wobble(BL, OBL, 41);
const C_T = wobble(TL, TR, 53, 2.6), C_R = wobble(TR, BR, 67, 2.6), C_B = wobble(BR, BL, 71, 2.6), C_L = wobble(BL, TL, 83, 2.6);
const rev = (l: Pt[]) => [...l].reverse();
const poly = (...lines: Pt[][]) => {
  const pts = lines.flatMap((l, i) => (i === 0 ? l : l.slice(1)));
  return "M" + pts.map((p) => p.join(",")).join(" L") + " Z";
};
const line = (l: Pt[]) => "M" + l.map((p) => p.join(",")).join(" L");
/** The drawn front lines (only the inner borders, never the map frame). */
const FRONT_LINES = [L_TL, L_TR, L_BR, L_BL, C_T, C_R, C_B, C_L].map(line);

/** Watchtowers at the wall junctions and along the long outer walls. */
const at = (l: Pt[], t: number) => l[Math.round((l.length - 1) * t)];
const TOWERS: Pt[] = [TL, TR, BR, BL, at(L_TL, 0.55), at(L_TR, 0.55), at(L_BR, 0.55), at(L_BL, 0.55)];
function tower(x: number, y: number, k: number) {
  const big = k < 4;
  const h = big ? 8 : 6;
  const m = big ? 3.2 : 2.6;
  const merl = [-1, 1].flatMap((sx) => [-1, 1].map((sy) => `<rect x="${sx * h - (sx > 0 ? m : 0) + (sx < 0 ? -0.6 : 0.6)}" y="${sy * h - (sy > 0 ? m : 0) + (sy < 0 ? -0.6 : 0.6)}" width="${m}" height="${m}" class="t-merlon"/>`));
  return `<g class="tower" transform="translate(${x},${y}) rotate(${(k * 17) % 12 - 6})">
      <rect x="${-h - 1.5}" y="${-h + 1}" width="${2 * h + 3}" height="${2 * h + 3}" rx="1" class="t-shadow"/>
      <rect x="${-h}" y="${-h}" width="${2 * h}" height="${2 * h}" rx=".8" class="t-body"/>
      <rect x="${-h + 2.4}" y="${-h + 2.4}" width="${2 * h - 4.8}" height="${2 * h - 4.8}" class="t-roof"/>
      ${merl.join("")}
    </g>`;
}

const REGIONS: Region[] = [
  { path: poly(rev(L_TL), C_T, L_TR), cx: 240, cy: 50, grid: "GRID N-07 · 41°12′", terrain: "Snow peaks" },
  { path: poly(rev(L_TR), C_R, L_BR), cx: 410, cy: 180, grid: "GRID E-12 · 28°58′", terrain: "Rock hills" },
  { path: poly(C_T, C_R, C_B, C_L), cx: 240, cy: 182, grid: "GRID C-00 · 40°00′", terrain: "Open plain" },
  { path: poly(rev(L_BL), C_L, L_TL), cx: 72, cy: 184, grid: "GRID W-03 · 27°41′", terrain: "Deep forest" },
  { path: poly(rev(L_BR), C_B, L_BL), cx: 240, cy: 304, grid: "GRID S-19 · 38°27′", terrain: "River marsh" },
];

// Deterministic pseudo-random numbers so the terrain looks identical on every render.
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Topographic contour lines laid over the whole map.
const CONTOURS = (() => {
  let out = "";
  const centres = [
    [240, 60, 9],
    [402, 176, 7],
    [80, 178, 7],
    [244, 182, 5],
    [240, 300, 5],
  ];
  for (const [cx, cy, n] of centres) {
    for (let k = 1; k <= n; k++) {
      const rx = k * 13;
      const ry = k * 9;
      out += `<ellipse cx="${cx + k * 1.5}" cy="${cy - k}" rx="${rx}" ry="${ry}" />`;
    }
  }
  return out;
})();

export interface MapOptions {
  troops?: number[] | null;
  fog?: boolean[];
  highGround?: number | null;
  selected?: number | null;
  interactive?: boolean;
  className?: string;
  id: string;
  status?: ("held" | "fell" | null)[];
  clashFrom?: number;
  /** Hide grid coordinates and terrain names (small maps). */
  compact?: boolean;
}

export const CLASH_STEP_MS = 650;

function pips(troops: number, cx: number, top: number) {
  const n = Math.round(troops / 5);
  const perRow = 10;
  const gap = 9;
  let out = "";
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / perRow);
    const col = i % perRow;
    const inRow = Math.min(perRow, n - row * perRow);
    const x = cx - ((inRow - 1) * gap) / 2 + col * gap;
    const y = top + row * gap;
    out += `<rect x="${x - 3}" y="${y - 3}" width="6" height="6" rx="1" class="pip" style="animation-delay:${i * 25}ms"/>`;
  }
  return out;
}

const HEX = "0123456789ABCDEF";
function hexWord(seed: number) {
  const r = rng(seed);
  let s = "0x";
  for (let i = 0; i < 4; i++) s += HEX[Math.floor(r() * 16)];
  return s;
}

function fogLayer(id: string, i: number, r: Region) {
  const blobs = [
    [-46, -18, 58, 30],
    [30, -8, 64, 34],
    [-10, 22, 70, 30],
    [52, 26, 44, 24],
    [-60, 20, 40, 22],
  ];
  // Cycling ciphertext fragments instead of a question mark.
  const words = [0, 1, 2].map((k) => hexWord(i * 31 + k * 7 + id.length));
  return `<g clip-path="url(#${id}-clip-${i})" class="fog">
      <rect x="0" y="0" width="480" height="360" class="fog-base"/>
      <g class="fog-drift d${i % 3}">
        ${blobs
          .map(([dx, dy, rx, ry]) => `<ellipse cx="${r.cx + dx}" cy="${r.cy + dy}" rx="${rx}" ry="${ry}" filter="url(#${id}-blur)"/>`)
          .join("")}
      </g>
      <g class="cipher-lock" transform="translate(${r.cx},${r.cy - 6})">
        <rect x="-7" y="-2" width="14" height="11" rx="2"/>
        <path d="M-4,-2 V-6 a4,4 0 0 1 8,0 V-2" fill="none"/>
      </g>
      ${words
        .map((w, k) => `<text x="${r.cx}" y="${r.cy + 20}" class="cipher-txt" style="animation-delay:${k * 1.2 + i * 0.3}s">${w}</text>`)
        .join("")}
    </g>`;
}

function mountain(cx: number, cy: number, delay = 400) {
  return `<g class="hg-mark" style="animation-delay:${delay}ms" transform="translate(${cx},${cy})">
      <path d="M-22,10 L-8,-10 L0,0 L8,-14 L24,10 Z" />
      <path d="M8,-14 L8,-30 L22,-25 L8,-20" class="flag"/>
      <g class="x2" transform="translate(34,-24)"><rect x="-13" y="-9" width="26" height="16" rx="3"/><text y="3">2×</text></g>
    </g>`;
}

export function battleMap(o: MapOptions) {
  const fog = o.fog ?? [false, false, false, false, false];
  const hgDelay = o.clashFrom !== undefined ? o.clashFrom + FRONTS.length * CLASH_STEP_MS : 400;
  return `
  <svg class="map ${o.className ?? ""} ${o.compact ? "compact" : ""}" viewBox="0 0 480 360" role="img" aria-label="Battle map with five fronts">
    <defs>
      <filter id="${o.id}-blur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="9"/></filter>
      <radialGradient id="${o.id}-glow"><stop offset="0" stop-color="#D9AA46" stop-opacity=".6"/><stop offset="1" stop-color="#D9AA46" stop-opacity="0"/></radialGradient>
      <radialGradient id="${o.id}-vig" cx="50%" cy="50%" r="70%"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></radialGradient>
      ${REGIONS.map((r, i) => `<clipPath id="${o.id}-clip-${i}"><path d="${r.path}"/></clipPath>`).join("")}
    </defs>
    <rect width="480" height="360" class="sea"/>
    <image href="${terrainImg}" x="0" y="0" width="480" height="360" preserveAspectRatio="xMidYMid slice" class="terrain"/>
    <g class="sea-grid">${Array.from({ length: 11 }, (_, k) => `<line x1="${k * 48}" y1="0" x2="${k * 48}" y2="360"/>`).join("")}${Array.from({ length: 8 }, (_, k) => `<line x1="0" y1="${k * 48}" x2="480" y2="${k * 48}"/>`).join("")}</g>
    <g class="walls">
      ${FRONT_LINES.map((d) => `<path d="${d}" class="w-shadow"/>`).join("")}
      ${FRONT_LINES.map((d) => `<path d="${d}" class="w-merlons"/>`).join("")}
      ${FRONT_LINES.map((d) => `<path d="${d}" class="w-body"/>`).join("")}
      ${FRONT_LINES.map((d) => `<path d="${d}" class="w-walk"/>`).join("")}
      ${FRONT_LINES.map((d) => `<path d="${d}" class="w-joints"/>`).join("")}
      ${TOWERS.map(([x, y], k) => tower(x, y, k)).join("")}
    </g>
    ${REGIONS.map((r, i) => {
      const t = o.troops?.[i];
      const isHg = o.highGround === i;
      const st = o.status?.[i] ?? "";
      const showTroops = t !== undefined && t !== null && !fog[i];
      const clash =
        o.clashFrom !== undefined
          ? `<g transform="translate(${r.cx},${r.cy})" class="clash-fx" style="--t:${o.clashFrom + i * CLASH_STEP_MS}ms">
               <image href="${fxSmoke}" x="-80" y="-80" width="160" height="160" class="fx smoke"/>
               <image href="${fxShock}" x="-70" y="-70" width="140" height="140" class="fx shock"/>
               <image href="${fxSparks}" x="-70" y="-70" width="140" height="140" class="fx sparks"/>
               <image href="${fxFlash}" x="-66" y="-66" width="132" height="132" class="fx flash"/>
               <image href="${fxFlash}" x="-40" y="-40" width="80" height="80" class="fx flash core"/>
             </g>`
          : "";
      return `
      <g class="region ${o.selected === i ? "selected" : ""} ${isHg ? "hg" : ""} ${st} ${o.interactive ? "clickable" : ""}" ${o.interactive ? `data-region="${i}"` : ""} ${isHg ? `style="--hg-delay:${hgDelay}ms"` : ""}>
        ${isHg ? `<circle cx="${r.cx}" cy="${r.cy}" r="95" fill="url(#${o.id}-glow)" class="hg-glow" style="animation-delay:${hgDelay}ms"/>` : ""}
        <g clip-path="url(#${o.id}-clip-${i})">
          <g class="contours">${CONTOURS}</g>
          <path d="${r.path}" class="tint"/>
        </g>
        <rect x="${r.cx - 34}" y="${r.cy - 41}" width="68" height="15" rx="3" class="label-plate"/>
        <text x="${r.cx}" y="${r.cy - 30}" class="front-name">${FRONTS[i].toUpperCase()}</text>
        ${o.compact ? "" : `<text x="${r.cx}" y="${r.cy + 48}" class="grid-txt">${r.grid}</text>`}
        ${
          showTroops
            ? `<rect x="${r.cx - 26}" y="${r.cy - 20}" width="52" height="${t! > 0 ? 34 + Math.ceil(Math.round(t! / 5) / 10) * 9 : 30}" rx="6" class="troop-plate"/>
               <text x="${r.cx}" y="${r.cy + 4}" class="troop-num">${t}</text>${pips(t!, r.cx, r.cy + 16)}`
            : ""
        }
        ${fog[i] ? fogLayer(o.id, i, r) : ""}
        ${isHg ? mountain(r.cx + 97 > 474 ? r.cx - 58 : r.cx + 50, r.cy + 26, hgDelay) : ""}
        ${st ? `<rect x="${r.cx - 22}" y="${r.cy + 30}" width="44" height="14" rx="3" class="st-plate"/><text x="${r.cx}" y="${r.cy + 40}" class="st-label">${st === "fell" ? "FELL" : "HELD"}</text>` : ""}
        <path d="${r.path}" class="edge"/>
        ${clash}
      </g>`;
    }).join("")}
    <rect width="480" height="360" fill="url(#${o.id}-vig)" pointer-events="none"/>
    <g class="compass" transform="translate(446,326)">
      <circle r="16"/><path d="M0,-12 L4,0 L0,12 L-4,0 Z"/><text y="-19">N</text>
    </g>
    <text x="12" y="350" class="map-legend">FOG OF FHE · THEATRE MAP</text>
  </svg>`;
}

// ---------------------------------------------------------------------------
// Procedural army emblem (shield) derived from the army id and owner.
// ---------------------------------------------------------------------------


const EMBLEMS = [
  { src: emblemRed, name: "Red star" },
  { src: emblemGreen, name: "Green chevrons" },
  { src: emblemBlue, name: "Blue eye" },
  { src: emblemSteel, name: "Steel chevrons" },
];

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

const CARD_BGS = [cardBg1, cardBg2, cardBg3, cardBg4];

/** Background photo for an army card, picked deterministically (independent of the crest). */
export function cardBg(seed: string) {
  return CARD_BGS[hash(`bg:${seed}`) % CARD_BGS.length];
}

/** One of the four crests, picked deterministically from the seed (same army → same crest everywhere). */
export function emblem(seed: string, size = 44) {
  const e = EMBLEMS[hash(seed) % EMBLEMS.length];
  return `<img class="emblem" src="${e.src}" width="${size}" height="${size}" alt="" title="${e.name}" loading="lazy" decoding="async" />`;
}

// ---------------------------------------------------------------------------
// Ranks, insignia and medals
// ---------------------------------------------------------------------------

export const RANKS = [
  { min: 0, name: "Recruit" },
  { min: 3, name: "Private" },
  { min: 10, name: "Corporal" },
  { min: 25, name: "Sergeant" },
  { min: 50, name: "Lieutenant" },
  { min: 100, name: "Captain" },
  { min: 200, name: "Major" },
  { min: 350, name: "Colonel" },
  { min: 500, name: "General" },
];

export function rankOf(points: number) {
  let r = RANKS[0];
  for (const k of RANKS) if (points >= k.min) r = k;
  const next = RANKS[RANKS.indexOf(r) + 1];
  return { ...r, next };
}


const RANK_ICONS: Record<string, string> = {
  Recruit: rkRecruit,
  Private: rkPrivate,
  Corporal: rkCorporal,
  Sergeant: rkSergeant,
  Lieutenant: rkLieutenant,
  Captain: rkCaptain,
  Major: rkMajor,
  Colonel: rkColonel,
  General: rkGeneral,
};

/** Rank insignia for a points total. */
/** Rank insignia by rank name (for legends). */
export function rankIcon(name: string, size = 22) {
  return `<img class="rank-badge" src="${RANK_ICONS[name]}" width="${size}" height="${size}" alt="${name}" decoding="async" />`;
}

export function rankBadge(points: number, size = 22) {
  const r = rankOf(points);
  return `<img class="rank-badge" src="${RANK_ICONS[r.name]}" width="${size}" height="${size}" alt="${r.name}" title="${r.name}" decoding="async" />`;
}

export function medal(place: number, size = 22) {
  const colors = [
    ["#D9AA46", "#7a5a1c"],
    ["#c5ccd3", "#6b737b"],
    ["#c07a44", "#6b3f1f"],
  ][place];
  if (!colors) return `<span class="pos-num">${place + 1}</span>`;
  return `<svg class="medal" width="${size}" height="${size}" viewBox="0 0 24 28" aria-label="#${place + 1}">
    <path d="M7,0 L12,9 L17,0 Z" fill="#8a2e26"/><path d="M9.5,0 L12,5 L14.5,0 Z" fill="#b8473c"/>
    <circle cx="12" cy="17" r="9" fill="${colors[0]}" stroke="${colors[1]}" stroke-width="1.5"/>
    <circle cx="12" cy="17" r="6.2" fill="none" stroke="${colors[1]}" stroke-width=".8" opacity=".7"/>
    <text x="12" y="20.5" text-anchor="middle" font-size="9" font-weight="800" fill="${colors[1]}">${place + 1}</text>
  </svg>`;
}

// ---------------------------------------------------------------------------
// Small line icons (replace emoji)
// ---------------------------------------------------------------------------

const ICONS: Record<string, string> = {
  sword: `<path d="M14.5 3.5 20.5 3.5 20.5 9.5 9 21 6 21 3 18 3 15Z M12 12 6 18 M5 13 11 19"/>`,
  shield: `<path d="M12 3 20 6v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>`,
  lock: `<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>`,
  unlock: `<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.5-2"/>`,
  eye: `<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>`,
  fog: `<path d="M3 9h13M6 13h15M3 17h12"/>`,
  trophy: `<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 20h8"/>`,
  peak: `<path d="M3 19 10 7l3 5 2-3 6 10z"/>`,
  fire: `<path d="M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-3 2-4 2-6 2 1 3 2 3 4 1-2 1-5 0-8z"/>`,
  search: `<circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5"/>`,
  sound: `<path d="M4 10v4h4l5 4V6L8 10zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>`,
  mute: `<path d="M4 10v4h4l5 4V6L8 10zM17 9l5 6M22 9l-5 6"/>`,
  radar: `<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="M12 12 18 6"/>`,
  key: `<circle cx="8" cy="12" r="4"/><path d="M12 12h9M18 12v3M21 12v2"/>`,
  check: `<path d="M5 12l4 4 10-10"/>`,
};

export function icon(name: keyof typeof ICONS | string, size = 16) {
  return `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] ?? ""}</svg>`;
}

/** Card frame tier from the defense streak. */
export function streakTier(streak: number) {
  if (streak >= 10) return "gold";
  if (streak >= 6) return "silver";
  if (streak >= 3) return "bronze";
  return "steel";
}
