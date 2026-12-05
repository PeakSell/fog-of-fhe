// Design-preview build only (VITE_PREVIEW=1): fills the arena with clearly labelled
// sample data, because the preview host cannot reach Sepolia. Never used on the live site.

const A = (n: number) => `0x${n.toString(16).padStart(40, "0")}`;
const H = (n: number) => `0x${(n * 2654435761).toString(16).padStart(8, "0")}${"ab12cd34ef56".repeat(4)}0aa36a70500`.slice(0, 66);

export function loadPreview(state: any) {
  const people = ["Night Owl", "Iron Duke", "Zama Fan", "Sergeant Pepper", "Ghostline", "Red Fox"];
  const addr = people.map((_, i) => A(i + 1));
  state.names = new Map(addr.map((a, i) => [a.toLowerCase(), people[i]]));
  state.armies = [
    { id: 0, owner: addr[1], name: "Iron Wall", active: true, defenses: 7, falls: 1, streak: 6, bestStreak: 6 },
    { id: 1, owner: addr[2], name: "Fog Bank", active: true, defenses: 3, falls: 0, streak: 3, bestStreak: 3 },
    { id: 2, owner: addr[3], name: "Phantom Line", active: true, defenses: 11, falls: 2, streak: 10, bestStreak: 10 },
    { id: 3, owner: addr[5], name: "Ember Ridge", active: true, defenses: 1, falls: 1, streak: 0, bestStreak: 1 },
  ];
  const now = Math.floor(Date.now() / 1000);
  state.battles = [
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
