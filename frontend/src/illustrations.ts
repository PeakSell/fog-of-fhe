// Cinematic SVG illustrations for the three "How to play" steps. Purely decorative.
// Motion is CSS-only (transform / opacity / stroke-dashoffset) and stops under reduced motion.

const defs = (id: string) => `
  <defs>
    <linearGradient id="${id}-sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#121b25"/><stop offset="1" stop-color="#070a0e"/>
    </linearGradient>
    <radialGradient id="${id}-glow" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="#d9aa46" stop-opacity=".55"/><stop offset="1" stop-color="#d9aa46" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="${id}-cold" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="#8fb0e8" stop-opacity=".45"/><stop offset="1" stop-color="#8fb0e8" stop-opacity="0"/>
    </radialGradient>
    <filter id="${id}-blur" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="6"/></filter>
  </defs>
  <rect width="320" height="180" fill="url(#${id}-sky)"/>`;

const fog = (id: string, y: number) => `
  <g class="il-fog" filter="url(#${id}-blur)">
    <ellipse cx="60" cy="${y}" rx="90" ry="14" fill="#b9c4cf" opacity=".12"/>
    <ellipse cx="230" cy="${y + 8}" rx="110" ry="16" fill="#b9c4cf" opacity=".1"/>
  </g>`;

export function illoEncrypt() {
  const id = "il-enc";
  const bars = [44, 18, 30, 12, 26];
  const hex = ["0x8F3A", "0x1B77", "0xC2E9", "0x5D04", "0xA61F"];
  return `<svg class="illo" viewBox="0 0 320 180" role="img" aria-label="Your army is encrypted in your browser">
    ${defs(id)}
    <g transform="translate(26,34)">
      <rect width="96" height="112" rx="8" fill="#0d141b" stroke="#33414e"/>
      <rect width="96" height="16" rx="8" fill="#16212b"/><circle cx="10" cy="8" r="2.5" fill="#d65346"/><circle cx="18" cy="8" r="2.5" fill="#d9aa46"/><circle cx="26" cy="8" r="2.5" fill="#65b88b"/>
      ${bars
        .map(
          (h, i) => `<rect class="il-bar" style="animation-delay:${i * 0.25}s" x="${10 + i * 16}" y="${96 - h * 1.4}" width="10" height="${h * 1.4}" rx="2" fill="#d9aa46"/>
        <text x="${15 + i * 16}" y="106" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="6" fill="#8b96a3">${"NECWS"[i]}</text>`,
        )
        .join("")}
    </g>
    <circle cx="160" cy="90" r="44" fill="url(#${id}-glow)" class="il-pulse"/>
    <g transform="translate(160,90)">
      <circle r="26" fill="none" stroke="#d9aa46" stroke-width="1.5" stroke-dasharray="4 5" class="il-spin"/>
      <rect x="-10" y="-3" width="20" height="16" rx="3" fill="#121a22" stroke="#d9aa46" stroke-width="1.6"/>
      <path d="M-6,-3 V-8 a6,6 0 0 1 12,0 V-3" fill="none" stroke="#d9aa46" stroke-width="1.6"/>
      <circle cy="5" r="2" fill="#d9aa46"/>
    </g>
    ${[0, 1, 2, 3, 4]
      .map(
        (i) =>
          `<circle class="il-flow" style="animation-delay:${i * 0.4}s" cx="126" cy="${60 + i * 15}" r="2" fill="#d9aa46"/>`,
      )
      .join("")}
    <g transform="translate(208,38)">
      ${hex
        .map(
          (h, i) => `<g class="il-hex" style="animation-delay:${0.3 + i * 0.35}s" transform="translate(0,${i * 21})">
        <rect width="88" height="16" rx="3" fill="#0f1922" stroke="#2c3e52"/>
        <text x="8" y="11" font-family="JetBrains Mono, monospace" font-size="8" fill="#8fb0e8" letter-spacing="1">${h}…</text>
        <path d="M76,5 h6 v7 h-6z M77,5 v-2 a2,2 0 0 1 4,0 v2" fill="none" stroke="#8fb0e8" stroke-width=".9"/>
      </g>`,
        )
        .join("")}
    </g>
    ${fog(id, 160)}
  </svg>`;
}

export function illoBattle() {
  const id = "il-bat";
  const shield = (fill: string, stroke: string) =>
    `<path d="M0,-30 L24,-21 L24,2 Q24,22 0,32 Q-24,22 -24,2 L-24,-21 Z" fill="${fill}" stroke="${stroke}" stroke-width="2"/>`;
  return `<svg class="illo" viewBox="0 0 320 180" role="img" aria-label="The battle is computed on encrypted data">
    ${defs(id)}
    <path d="M0,150 L40,128 L78,140 L120,118 L160,136 L205,114 L250,134 L290,120 L320,132 L320,180 L0,180 Z" fill="#0b1117"/>
    <circle cx="160" cy="86" r="58" fill="url(#${id}-glow)" class="il-pulse"/>
    <g transform="translate(56,86)">${shield("#3a2f16", "#d9aa46")}<path d="M-9,-6 L0,-14 L9,-6 M-9,4 L0,-4 L9,4" fill="none" stroke="#d9aa46" stroke-width="2.4"/></g>
    <g transform="translate(264,86)">${shield("#16253a", "#8fb0e8")}<path d="M-11,0 Q0,-9 11,0 Q0,9 -11,0 Z" fill="none" stroke="#8fb0e8" stroke-width="1.8"/><circle r="3" fill="#8fb0e8"/></g>
    <path d="M84,86 C112,70 124,80 136,86" class="il-stream gold"/>
    <path d="M84,96 C110,104 124,96 136,92" class="il-stream gold d2"/>
    <path d="M236,86 C208,70 196,80 184,86" class="il-stream cold"/>
    <path d="M236,96 C210,104 196,96 184,92" class="il-stream cold d2"/>
    <g transform="translate(160,88)">
      <polygon points="0,-24 21,-12 21,12 0,24 -21,12 -21,-12" fill="#0f151c" stroke="#d9aa46" stroke-width="1.6"/>
      <polygon points="0,-31 27,-15.5 27,15.5 0,31 -27,15.5 -27,-15.5" fill="none" stroke="#d9aa46" stroke-width=".8" stroke-dasharray="3 4" class="il-spin"/>
      <text y="3" text-anchor="middle" font-family="Rajdhani, sans-serif" font-weight="700" font-size="12" fill="#e5e7eb" letter-spacing="1">FHE</text>
    </g>
    <text x="160" y="140" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="8" fill="#8b96a3">gt(atk, def) · select · add</text>
    ${[0, 1, 2, 3, 4, 5]
      .map(
        (i) =>
          `<circle class="il-spark" style="animation-delay:${i * 0.33}s;--dx:${[-18, 14, -8, 20, -22, 6][i]}px;--dy:${[-20, -16, -26, -10, -6, -24][i]}px" cx="160" cy="88" r="1.6" fill="#ffb15a"/>`,
      )
      .join("")}
    ${fog(id, 150)}
  </svg>`;
}

export function illoReveal() {
  const id = "il-rev";
  return `<svg class="illo" viewBox="0 0 320 180" role="img" aria-label="Only the winner and the High Ground are revealed">
    ${defs(id)}
    <path d="M160,0 L118,150 L202,150 Z" fill="#e8d9a8" opacity=".09" class="il-beam"/>
    <path d="M160,0 L136,150 L184,150 Z" fill="#f5e6b8" opacity=".1" class="il-beam d2"/>
    <path d="M0,152 L60,132 L110,142 L160,104 L210,140 L262,128 L320,146 L320,180 L0,180 Z" fill="#1a232c" stroke="#3a4754" stroke-width="1"/>
    <path d="M128,132 L160,104 L190,128 L174,126 L160,114 L146,128 Z" fill="#2a3540" opacity=".8"/>
    <path d="M120,138 L160,104 L200,136" fill="none" stroke="#d9aa46" stroke-width="1.2" opacity=".6"/>
    <g transform="translate(160,104)"><g class="il-flag">
      <line x1="0" y1="0" x2="0" y2="-40" stroke="#cdb684" stroke-width="2"/>
      <path d="M0,-40 L26,-33 L0,-25 Z" fill="#d9aa46"/>
      <text x="9" y="-31" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="5" font-weight="700" fill="#1a1306">WIN</text>
    </g></g>
    <g transform="translate(214,52)"><rect x="-13" y="-8" width="26" height="15" rx="3" fill="#d9aa46"/><text y="3" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="9" font-weight="800" fill="#1a1306">2×</text></g>
    ${[
      [52, 120],
      [92, 132],
      [234, 124],
      [276, 136],
    ]
      .map(
        ([x, y], i) => `<g transform="translate(${x},${y})" class="il-locked" style="animation-delay:${i * 0.6}s">
        <rect x="-11" y="-9" width="22" height="18" rx="3" fill="#0f1922" stroke="#2c3e52"/>
        <rect x="-4" y="-2" width="8" height="7" rx="1.5" fill="none" stroke="#8fb0e8" stroke-width="1"/>
        <path d="M-2.5,-2 v-2 a2.5,2.5 0 0 1 5,0 v2" fill="none" stroke="#8fb0e8" stroke-width="1"/>
      </g>`,
      )
      .join("")}
    <g class="il-fog strong" filter="url(#${id}-blur)">
      <ellipse cx="60" cy="128" rx="80" ry="22" fill="#b9c4cf" opacity=".22"/>
      <ellipse cx="262" cy="132" rx="84" ry="22" fill="#b9c4cf" opacity=".2"/>
    </g>
    ${fog(id, 166)}
  </svg>`;
}
