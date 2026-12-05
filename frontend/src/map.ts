// Hand-drawn SVG battle map, insignia and icons. Everything here is purely visual:
// terrain has no effect on the game rules.
// Index order matches FRONTS in config.ts: North, East, Center, West, South.

import { FRONTS } from "./config";

interface Region {
  path: string;
  cx: number;
  cy: number;
  grid: string;
  terrain: string;
}

const REGIONS: Region[] = [
  { path: "M150,18 L205,8 L262,16 L330,10 L336,58 L326,112 L262,120 L212,114 L158,118 L146,66 Z", cx: 240, cy: 64, grid: "GRID N-07 · 41°12′", terrain: "Snow peaks" },
  { path: "M340,104 L398,96 L462,110 L470,172 L460,246 L404,256 L344,248 L334,190 Z", cx: 402, cy: 176, grid: "GRID E-12 · 28°58′", terrain: "Rock hills" },
  { path: "M162,126 L214,120 L264,128 L326,120 L334,184 L328,242 L270,236 L214,244 L160,238 L154,182 Z", cx: 244, cy: 182, grid: "GRID C-00 · 40°00′", terrain: "Open plain" },
  { path: "M18,112 L84,98 L146,108 L150,178 L140,250 L80,258 L22,246 L12,180 Z", cx: 80, cy: 178, grid: "GRID W-03 · 27°41′", terrain: "Deep forest" },
  { path: "M158,248 L216,252 L270,244 L324,252 L332,300 L324,350 L262,344 L208,352 L150,346 L146,296 Z", cx: 240, cy: 298, grid: "GRID S-19 · 38°27′", terrain: "River marsh" },
];

// Deterministic pseudo-random numbers so the terrain looks identical on every render.
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function north() {
  const r = rng(7);
  let out = `<rect x="140" y="0" width="200" height="125" fill="#39424c"/>`;
  const peaks = [
    [168, 70, 30],
    [205, 52, 38],
    [252, 60, 34],
    [298, 48, 40],
    [322, 78, 22],
    [186, 104, 24],
    [232, 100, 28],
    [280, 104, 26],
  ];
  for (const [x, y, w] of peaks) {
    const h = w * (0.9 + r() * 0.3);
    out += `<path d="M${x - w},${y + h * 0.55} L${x},${y - h * 0.45} L${x + w},${y + h * 0.55} Z" fill="#4b5560" stroke="#2a3138" stroke-width="1"/>`;
    out += `<path d="M${x - w * 0.36},${y - h * 0.45 + h * 0.36} L${x},${y - h * 0.45} L${x + w * 0.36},${y - h * 0.45 + h * 0.36} L${x + w * 0.12},${y - h * 0.45 + h * 0.3} L${x - w * 0.08},${y - h * 0.45 + h * 0.4} Z" fill="#dfe6ec" opacity=".92"/>`;
    out += `<path d="M${x},${y - h * 0.45} L${x + w},${y + h * 0.55} L${x + w * 0.2},${y + h * 0.55} Z" fill="#000" opacity=".18"/>`;
  }
  return out;
}

function east() {
  const r = rng(11);
  let out = `<rect x="330" y="90" width="145" height="170" fill="#4a4438"/>`;
  for (let i = 0; i < 14; i++) {
    const x = 345 + r() * 115;
    const y = 108 + r() * 140;
    const s = 8 + r() * 14;
    out += `<path d="M${x - s},${y + s * 0.4} Q${x - s * 0.8},${y - s * 0.6} ${x - s * 0.1},${y - s * 0.7} Q${x + s * 0.9},${y - s * 0.5} ${x + s},${y + s * 0.4} Z" fill="#5c5546" stroke="#2f2b24" stroke-width="1"/>`;
    out += `<path d="M${x - s * 0.5},${y - s * 0.35} Q${x},${y - s * 0.7} ${x + s * 0.5},${y - s * 0.3}" fill="none" stroke="#7a705a" stroke-width="1.2"/>`;
  }
  return out;
}

function center() {
  const r = rng(5);
  let out = `<rect x="150" y="115" width="190" height="135" fill="#3d4a2c"/>`;
  out += `<path d="M150,200 C200,188 230,206 270,186 S320,170 340,178" fill="none" stroke="#5b5236" stroke-width="7" opacity=".8"/>`;
  out += `<path d="M150,200 C200,188 230,206 270,186 S320,170 340,178" fill="none" stroke="#6e6443" stroke-width="2" stroke-dasharray="4 6" opacity=".7"/>`;
  for (let i = 0; i < 70; i++) {
    const x = 158 + r() * 172;
    const y = 124 + r() * 116;
    out += `<path d="M${x},${y} l-2,-5 M${x},${y} l0,-6 M${x},${y} l2,-5" stroke="#55663b" stroke-width="1"/>`;
  }
  return out;
}

function west() {
  const r = rng(3);
  let out = `<rect x="8" y="94" width="148" height="168" fill="#1c3323"/>`;
  for (let i = 0; i < 46; i++) {
    const x = 22 + r() * 120;
    const y = 112 + r() * 138;
    const s = 6 + r() * 6;
    const shade = ["#2b5236", "#244a30", "#326040"][Math.floor(r() * 3)];
    out += `<path d="M${x},${y - s * 1.6} L${x + s},${y + s * 0.4} L${x - s},${y + s * 0.4} Z" fill="${shade}"/>`;
    out += `<path d="M${x},${y - s * 1.6} L${x + s},${y + s * 0.4} L${x},${y + s * 0.4} Z" fill="#000" opacity=".2"/>`;
  }
  return out;
}

function south() {
  const r = rng(9);
  let out = `<rect x="140" y="240" width="200" height="120" fill="#2b3a31"/>`;
  out += `<path d="M140,282 C178,270 196,312 236,300 S292,262 340,292" fill="none" stroke="#2c5a72" stroke-width="12"/>`;
  out += `<path d="M140,282 C178,270 196,312 236,300 S292,262 340,292" fill="none" stroke="#4d88a3" stroke-width="2" opacity=".7" class="river-shine"/>`;
  for (let i = 0; i < 9; i++) {
    const x = 160 + r() * 160;
    const y = 318 + r() * 24;
    out += `<ellipse cx="${x}" cy="${y}" rx="${8 + r() * 10}" ry="${3 + r() * 2}" fill="#2f5468" opacity=".7"/>`;
  }
  for (let i = 0; i < 40; i++) {
    const x = 152 + r() * 176;
    const y = 252 + r() * 96;
    out += `<path d="M${x},${y} l0,-7 M${x + 2},${y} l1,-5" stroke="#5f7a52" stroke-width="1"/>`;
  }
  return out;
}

const TERRAIN = [north(), east(), center(), west(), south()];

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
      <rect x="${r.cx - 120}" y="${r.cy - 80}" width="240" height="160" class="fog-base"/>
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
    <g class="sea-grid">${Array.from({ length: 11 }, (_, k) => `<line x1="${k * 48}" y1="0" x2="${k * 48}" y2="360"/>`).join("")}${Array.from({ length: 8 }, (_, k) => `<line x1="0" y1="${k * 48}" x2="480" y2="${k * 48}"/>`).join("")}</g>
    ${REGIONS.map((r, i) => {
      const t = o.troops?.[i];
      const isHg = o.highGround === i;
      const st = o.status?.[i] ?? "";
      const showTroops = t !== undefined && t !== null && !fog[i];
      const clash =
        o.clashFrom !== undefined
          ? `<g transform="translate(${r.cx},${r.cy})"><g class="clash" style="animation-delay:${o.clashFrom + i * CLASH_STEP_MS}ms">
               <circle r="20" class="radar r1"/><circle r="20" class="radar r2"/>
               <path d="M-12,-12 L12,12 M12,-12 L-12,12" class="swords"/>
             </g></g>`
          : "";
      return `
      <g class="region ${o.selected === i ? "selected" : ""} ${isHg ? "hg" : ""} ${st} ${o.interactive ? "clickable" : ""}" ${o.interactive ? `data-region="${i}"` : ""} ${isHg ? `style="--hg-delay:${hgDelay}ms"` : ""}>
        ${isHg ? `<circle cx="${r.cx}" cy="${r.cy}" r="95" fill="url(#${o.id}-glow)" class="hg-glow" style="animation-delay:${hgDelay}ms"/>` : ""}
        <g clip-path="url(#${o.id}-clip-${i})">
          ${TERRAIN[i]}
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
        ${isHg ? mountain(r.cx + 50, r.cy + 26, hgDelay) : ""}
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

const PALETTE = [
  ["#6e2a22", "#D65346"],
  ["#1d4434", "#65B88B"],
  ["#22385f", "#7fa8ff"],
  ["#5a4416", "#D9AA46"],
  ["#40284d", "#b98bd6"],
  ["#2b363c", "#9fb4bd"],
];
const GLYPHS = [
  `<path d="M-9,10 L-9,-6 L-12,-6 L-12,-12 L-7,-12 L-7,-9 L-2,-9 L-2,-12 L2,-12 L2,-9 L7,-9 L7,-12 L12,-12 L12,-6 L9,-6 L9,10 Z"/>`,
  `<path d="M-1.5,-14 L1.5,-14 L1.5,6 L6,6 L6,8.5 L1.5,8.5 L1.5,13 L-1.5,13 L-1.5,8.5 L-6,8.5 L-6,6 L-1.5,6 Z"/>`,
  `<path d="M0,-13 L3.8,-4 L13,-4 L5.6,2 L8.4,11.5 L0,6 L-8.4,11.5 L-5.6,2 L-13,-4 L-3.8,-4 Z"/>`,
  `<path d="M-12,-2 L0,-12 L12,-2 L12,3 L0,-7 L-12,3 Z M-12,8 L0,-2 L12,8 L12,13 L0,3 L-12,13 Z"/>`,
  `<path d="M-13,0 Q0,-12 13,0 Q0,12 -13,0 Z"/><circle r="4.5" class="eye"/>`,
  `<path d="M-13,-4 Q-6.5,-11 0,-4 T13,-4 L13,1 Q6.5,-6 0,1 T-13,1 Z M-13,6 Q-6.5,-1 0,6 T13,6 L13,11 Q6.5,4 0,11 T-13,11 Z"/>`,
];

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function emblem(seed: string, size = 44) {
  const h = hash(seed);
  const [dark, light] = PALETTE[h % PALETTE.length];
  const glyph = GLYPHS[(h >>> 8) % GLYPHS.length];
  const split = (h >>> 16) % 3;
  const field =
    split === 0
      ? `<path d="M0,-24 L20,-17 L20,2 Q20,18 0,26 Z" fill="${light}" opacity=".16"/>`
      : split === 1
        ? `<path d="M-20,-4 L20,-4 L20,4 L-20,4 Z" fill="${light}" opacity=".16"/>`
        : "";
  return `<svg class="emblem" width="${size}" height="${size}" viewBox="-26 -28 52 58" aria-hidden="true">
    <path d="M0,-25 L21,-18 L21,2 Q21,19 0,27 Q-21,19 -21,2 L-21,-18 Z" fill="${dark}" stroke="${light}" stroke-width="2"/>
    <path d="M0,-21 L17,-15 L17,2 Q17,15 0,22 Q-17,15 -17,2 L-17,-15 Z" fill="none" stroke="${light}" stroke-width=".6" opacity=".5"/>
    ${field}
    <g fill="${light}" transform="translate(0,1)">${glyph}</g>
  </svg>`;
}

// ---------------------------------------------------------------------------
// Ranks, insignia and medals
// ---------------------------------------------------------------------------

export const RANKS = [
  { min: 0, name: "Recruit", stripes: 0, stars: 0 },
  { min: 1, name: "Private", stripes: 1, stars: 0 },
  { min: 3, name: "Corporal", stripes: 2, stars: 0 },
  { min: 6, name: "Sergeant", stripes: 3, stars: 0 },
  { min: 10, name: "Lieutenant", stripes: 0, stars: 1 },
  { min: 15, name: "Captain", stripes: 0, stars: 2 },
  { min: 22, name: "Major", stripes: 0, stars: 3 },
  { min: 30, name: "Colonel", stripes: 1, stars: 3 },
  { min: 40, name: "General", stripes: 2, stars: 4 },
];

export function rankOf(points: number) {
  let r = RANKS[0];
  for (const k of RANKS) if (points >= k.min) r = k;
  const next = RANKS[RANKS.indexOf(r) + 1];
  return { ...r, next };
}

const STAR = "M0,-10 L2.9,-3 L10,-3 L4.3,1.5 L6.5,9 L0,4.5 L-6.5,9 L-4.3,1.5 L-10,-3 L-2.9,-3 Z";

/** Shoulder-board style insignia: chevrons for enlisted, stars for officers, laurels for General. */
export function rankBadge(points: number, size = 22) {
  const r = rankOf(points);
  const officer = r.stars > 0;
  let inner = "";
  const stripeTop = officer ? 25 : 12;
  for (let i = 0; i < r.stripes; i++) {
    const y = stripeTop + i * 6;
    inner += `<path d="M7,${y} L16,${y + 5} L25,${y} L25,${y + 3.5} L16,${y + 8.5} L7,${y + 3.5} Z" class="rk-stripe"/>`;
  }
  for (let i = 0; i < r.stars; i++) {
    const cols = r.stars > 2 ? 2 : r.stars;
    const row = Math.floor(i / 2);
    const col = i % 2;
    const inRow = Math.min(cols, r.stars - row * 2);
    const x = 16 - ((inRow - 1) * 8) / 2 + col * 8;
    const y = (r.stripes ? 9 : 12) + row * 8 + (r.stars <= 2 ? 4 : 0);
    inner += `<path transform="translate(${x},${y}) scale(.36)" d="${STAR}" class="rk-star"/>`;
  }
  if (!inner) inner = `<circle cx="16" cy="17" r="3.2" class="rk-dot"/>`;
  const laurel =
    r.name === "General"
      ? `<path d="M5,28 Q2,18 6,8 M27,28 Q30,18 26,8" class="rk-laurel"/>`
      : "";
  return `<svg class="rank-badge ${officer ? "officer" : ""}" width="${size}" height="${size}" viewBox="0 0 32 34" aria-label="${r.name}">
    <path d="M4,5 Q16,-1 28,5 L28,27 Q16,35 4,27 Z" class="rk-bg"/>
    <path d="M6,7 Q16,2 26,7 L26,26 Q16,32 6,26 Z" class="rk-inner"/>
    ${laurel}${inner}
  </svg>`;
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
