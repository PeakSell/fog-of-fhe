// Design-preview build only (VITE_PREVIEW=1): fills the arena with clearly labelled
// sample data, because the preview host cannot reach Sepolia. Never used on the live site.

const A = (n: number) => `0x${n.toString(16).padStart(40, "0")}`;
const H = (n: number) => `0x${(n * 2654435761).toString(16).padStart(8, "0")}${"ab12cd34ef56".repeat(4)}0aa36a70500`.slice(0, 66);

export function loadPreview(state: any) {
  const people = ["Night Owl", "Iron Duke", "Zama Fan", "Sergeant Pepper", "Ghostline", "Red Fox"];
  const addr = people.map((_, i) => A(i + 1));
  state.names = new Map(addr.map((a, i) => [a.toLowerCase(), people[i]]));
  const trainer = A(99);
  state.trainer = trainer;
  const real = [
    [1, "Iron Wall", 7, 1, 6, 6], [2, "Fog Bank", 3, 0, 3, 3], [3, "Phantom Line", 11, 2, 10, 10], [5, "Ember Ridge", 1, 1, 0, 1],
    [0, "Night Watch", 2, 0, 2, 2], [4, "Ghost Pass", 0, 1, 0, 0], [2, "Cipher Gate", 4, 2, 1, 3], [5, "Red Dawn", 0, 0, 0, 0],
    [1, "Stone Choir", 5, 3, 2, 4], [3, "Quiet Storm", 1, 0, 1, 1], [0, "Owl's Rest", 0, 2, 0, 0], [4, "Shade Fort", 2, 1, 0, 2],
  ] as const;
  state.armies = real.map(([o, name, defenses, falls, streak, bestStreak], i) => ({
    id: i, owner: addr[o], name, active: true, defenses, falls, streak, bestStreak, training: false,
  }));
  ["Drill Alpha", "Drill Bravo", "Drill Charlie", "Drill Delta", "Drill Echo"].forEach((name, k) =>
    state.armies.push({ id: state.armies.length, owner: trainer, name, active: true, defenses: 0, falls: 0, streak: 0, bestStreak: 0, training: true }),
  );
  const now = Math.floor(Date.now() / 1000);
  state.battles = [
    { id: 7, attacker: addr[3], armyId: 16, resolved: true, attackerWon: true, highGround: 1 },
    { id: 6, attacker: addr[0], armyId: 14, resolved: true, attackerWon: false, highGround: 2 },
    { id: 5, attacker: addr[4], armyId: 2, resolved: false, attackerWon: false, highGround: 0 },
    { id: 4, attacker: addr[1], armyId: 2, resolved: true, attackerWon: false, highGround: 2 },
    { id: 3, attacker: addr[4], armyId: 1, resolved: true, attackerWon: false, highGround: 0 },
    { id: 2, attacker: addr[5], armyId: 0, resolved: true, attackerWon: true, highGround: 4 },
    { id: 1, attacker: addr[2], armyId: 0, resolved: true, attackerWon: false, highGround: 1 },
    { id: 0, attacker: addr[0], armyId: 3, resolved: true, attackerWon: true, highGround: 3 },
  ].map((b, i) => ({
    ...b,
    attackerWonHandle: H(i * 3 + 1),
    highGroundHandle: H(i * 3 + 2),
    reportHandle: H(i * 3 + 3),
    createdAt: now - i * 2400,
  }));
  state.players = [
    { address: addr[3], points: 24, wins: 3, losses: 1 },
    { address: addr[1], points: 15, wins: 2, losses: 2 },
    { address: addr[5], points: 9, wins: 2, losses: 0 },
    { address: addr[2], points: 4, wins: 0, losses: 1 },
    { address: addr[0], points: 3, wins: 1, losses: 0 },
    { address: addr[4], points: 0, wins: 0, losses: 2 },
  ];
  state.playerOrder = addr;
  state.hidden = new Set([addr[1].toLowerCase()]); // "Iron Duke" hides their profile in the preview
  // Pretend to be "Sergeant Pepper" so the profile card and own-profile view can be previewed.
  state.account = addr[3];
  state.loading = false;
}
