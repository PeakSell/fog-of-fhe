// Hand-drawn SVG battle map: five fronts laid out like a compass.
// Index order matches FRONTS in config.ts: North, East, Center, West, South.

import { FRONTS } from "./config";

interface Region {
  path: string;
  cx: number;
  cy: number;
}

const REGIONS: Region[] = [
  // North
  { path: "M150,18 L205,8 L262,16 L330,10 L336,58 L326,112 L262,120 L212,114 L158,118 L146,66 Z", cx: 240, cy: 64 },
  // East
  { path: "M340,104 L398,96 L462,110 L470,172 L460,246 L404,256 L344,248 L334,190 Z", cx: 402, cy: 176 },
  // Center
  { path: "M162,126 L214,120 L264,128 L326,120 L334,184 L328,242 L270,236 L214,244 L160,238 L154,182 Z", cx: 244, cy: 182 },
  // West
  { path: "M18,112 L84,98 L146,108 L150,178 L140,250 L80,258 L22,246 L12,180 Z", cx: 80, cy: 178 },
  // South
  { path: "M158,248 L216,252 L270,244 L324,252 L332,300 L324,350 L262,344 L208,352 L150,346 L146,296 Z", cx: 240, cy: 298 },
];

export interface MapOptions {
  /** Troops to draw per front; null = unknown (show fog only). */
  troops?: number[] | null;
  /** Which fronts are covered by fog. */
  fog?: boolean[];
  highGround?: number | null;
  selected?: number | null;
  /** Make regions clickable (data-region attribute). */
  interactive?: boolean;
  className?: string;
  /** Unique id prefix so several maps can live on one page. */
  id: string;
  /** Defender war report: colour each front as held or fallen. */
  status?: ("held" | "fell" | null)[];
  /** Play the front-by-front clash animation (delay in ms before it starts). */
  clashFrom?: number;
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
    out += `<rect x="${x - 3}" y="${y - 3}" width="6" height="6" rx="1.5" class="pip" style="animation-delay:${i * 25}ms"/>`;
  }
  return out;
}

function fogLayer(id: string, i: number, r: Region) {
  const blobs = [
    [-46, -18, 58, 30],
    [30, -8, 64, 34],
    [-10, 22, 70, 30],
    [52, 26, 44, 24],
    [-60, 20, 40, 22],
  ];
  return `<g clip-path="url(#${id}-clip-${i})" class="fog">
      <rect x="${r.cx - 120}" y="${r.cy - 80}" width="240" height="160" class="fog-base"/>
      <g class="fog-drift d${i % 3}">
        ${blobs
          .map(([dx, dy, rx, ry]) => `<ellipse cx="${r.cx + dx}" cy="${r.cy + dy}" rx="${rx}" ry="${ry}" filter="url(#${id}-blur)"/>`)
          .join("")}
      </g>
      <text x="${r.cx}" y="${r.cy + 8}" class="fog-q">?</text>
    </g>`;
}

function mountain(cx: number, cy: number, delay = 400) {
  return `<g class="hg-mark" style="animation-delay:${delay}ms" transform="translate(${cx},${cy})">
      <path d="M-22,10 L-8,-10 L0,0 L8,-14 L24,10 Z" />
      <path d="M8,-14 L8,-30 L22,-25 L8,-20" class="flag"/>
    </g>`;
}

export function battleMap(o: MapOptions) {
  const fog = o.fog ?? [false, false, false, false, false];
  return `
  <svg class="map ${o.className ?? ""}" viewBox="0 0 480 360" role="img" aria-label="Battle map with five fronts">
    <defs>
      <pattern id="${o.id}-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
        <line x1="0" y1="0" x2="0" y2="8" class="hatch"/>
      </pattern>
      <filter id="${o.id}-blur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="9"/></filter>
      <radialGradient id="${o.id}-glow"><stop offset="0" stop-color="#d9a441" stop-opacity=".55"/><stop offset="1" stop-color="#d9a441" stop-opacity="0"/></radialGradient>
      ${REGIONS.map((r, i) => `<clipPath id="${o.id}-clip-${i}"><path d="${r.path}"/></clipPath>`).join("")}
    </defs>
    <rect width="480" height="360" class="sea"/>
    ${REGIONS.map((r, i) => {
      const t = o.troops?.[i];
      const isHg = o.highGround === i;
      const st = o.status?.[i] ?? "";
      const clash =
        o.clashFrom !== undefined
          ? `<g transform="translate(${r.cx},${r.cy})"><g class="clash" style="animation-delay:${o.clashFrom + i * CLASH_STEP_MS}ms">
               <circle r="34" class="ring"/><path d="M-14,-14 L14,14 M14,-14 L-14,14" class="swords"/>
             </g></g>`
          : "";
      return `
      <g class="region ${o.selected === i ? "selected" : ""} ${isHg ? "hg" : ""} ${st} ${o.interactive ? "clickable" : ""}" ${o.interactive ? `data-region="${i}"` : ""}>
        ${isHg ? `<circle cx="${r.cx}" cy="${r.cy}" r="90" fill="url(#${o.id}-glow)" class="hg-glow" style="animation-delay:${o.clashFrom !== undefined ? o.clashFrom + FRONTS.length * CLASH_STEP_MS : 0}ms"/>` : ""}
        <path d="${r.path}" class="land"/>
        <path d="${r.path}" fill="url(#${o.id}-hatch)" class="land-tex"/>
        <text x="${r.cx}" y="${r.cy - 30}" class="front-name">${FRONTS[i].toUpperCase()}</text>
        ${
          t !== undefined && t !== null && !fog[i]
            ? `<text x="${r.cx}" y="${r.cy + 4}" class="troop-num">${t}</text>${pips(t, r.cx, r.cy + 18)}`
            : ""
        }
        ${fog[i] ? fogLayer(o.id, i, r) : ""}
        ${isHg ? mountain(r.cx + 50, r.cy + 26, o.clashFrom !== undefined ? o.clashFrom + FRONTS.length * CLASH_STEP_MS : 400) : ""}
        ${st ? `<text x="${r.cx}" y="${r.cy + 44}" class="st-label">${st === "fell" ? "FELL" : "HELD"}</text>` : ""}
        <path d="${r.path}" class="edge"/>
        ${clash}
      </g>`;
    }).join("")}
    <g class="compass" transform="translate(440,322)">
      <circle r="16"/><path d="M0,-12 L4,0 L0,12 L-4,0 Z"/><text y="-19">N</text>
    </g>
  </svg>`;
}

// ---------------------------------------------------------------------------
// Procedural army emblem (shield) derived from the army id and owner.
// ---------------------------------------------------------------------------

const PALETTE = [
  ["#7a2e22", "#e0563b"],
  ["#1f4a3a", "#6fbf73"],
  ["#22385f", "#7fa8ff"],
  ["#5a4416", "#d9a441"],
  ["#4a2a55", "#c08be0"],
  ["#2f3b40", "#9fb4bd"],
];
const GLYPHS = [
  // tower
  `<path d="M-9,10 L-9,-6 L-12,-6 L-12,-12 L-7,-12 L-7,-9 L-2,-9 L-2,-12 L2,-12 L2,-9 L7,-9 L7,-12 L12,-12 L12,-6 L9,-6 L9,10 Z"/>`,
  // sword
  `<path d="M-1.5,-14 L1.5,-14 L1.5,6 L6,6 L6,8.5 L1.5,8.5 L1.5,13 L-1.5,13 L-1.5,8.5 L-6,8.5 L-6,6 L-1.5,6 Z"/>`,
  // star
  `<path d="M0,-13 L3.8,-4 L13,-4 L5.6,2 L8.4,11.5 L0,6 L-8.4,11.5 L-5.6,2 L-13,-4 L-3.8,-4 Z"/>`,
  // chevrons
  `<path d="M-12,-2 L0,-12 L12,-2 L12,3 L0,-7 L-12,3 Z M-12,8 L0,-2 L12,8 L12,13 L0,3 L-12,13 Z"/>`,
  // eye (the fog sees you)
  `<path d="M-13,0 Q0,-12 13,0 Q0,12 -13,0 Z"/><circle r="4.5" class="eye"/>`,
  // wave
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
      ? `<path d="M0,-24 L20,-17 L20,2 Q20,18 0,26 Z" fill="${light}" opacity=".18"/>`
      : split === 1
        ? `<path d="M-20,-4 L20,-4 L20,4 L-20,4 Z" fill="${light}" opacity=".18"/>`
        : "";
  return `<svg class="emblem" width="${size}" height="${size}" viewBox="-26 -28 52 58" aria-hidden="true">
    <path d="M0,-25 L21,-18 L21,2 Q21,19 0,27 Q-21,19 -21,2 L-21,-18 Z" fill="${dark}" stroke="${light}" stroke-width="2"/>
    ${field}
    <g fill="${light}" transform="translate(0,1)">${glyph}</g>
  </svg>`;
}

// ---------------------------------------------------------------------------
// Ranks earned from points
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

export function rankBadge(points: number, size = 22) {
  const r = rankOf(points);
  let inner = "";
  for (let i = 0; i < r.stripes; i++) {
    const y = 4 + i * 5 + (r.stars ? 6 : 0);
    inner += `<path d="M3,${y} L11,${y + 4} L19,${y} L19,${y + 3} L11,${y + 7} L3,${y + 3} Z" class="rk-stripe"/>`;
  }
  const starW = 5;
  for (let i = 0; i < r.stars; i++) {
    const x = 11 - ((r.stars - 1) * starW) / 2 + i * starW;
    inner += `<path transform="translate(${x},${r.stripes ? 4 : 11}) scale(.32)" d="M0,-10 L2.9,-3 L10,-3 L4.3,1.5 L6.5,9 L0,4.5 L-6.5,9 L-4.3,1.5 L-10,-3 L-2.9,-3 Z" class="rk-star"/>`;
  }
  if (!inner) inner = `<circle cx="11" cy="11" r="3" class="rk-dot"/>`;
  return `<svg class="rank-badge" width="${size}" height="${size}" viewBox="0 0 22 22" aria-label="${r.name}"><rect x="1" y="1" width="20" height="20" rx="5" class="rk-bg"/>${inner}</svg>`;
}
