// Achievements: purely cosmetic, computed in the browser from public on-chain data
// (armies, battles and their verdicts, the player registry). They grant no gameplay advantage.

import aIntoTheFog from "./assets/medals/into-the-fog.webp";
import aRaider from "./assets/medals/raider.webp";
import aGuardian from "./assets/medals/guardian.webp";
import aCipherCommander from "./assets/medals/cipher-commander.webp";
import aHallOfFame from "./assets/medals/hall-of-fame.webp";
import aWarMachine from "./assets/medals/war-machine.webp";
import aUnbreakable from "./assets/medals/unbreakable.webp";
import aBattleHardened from "./assets/medals/battle-hardened.webp";
import aGodOfWar from "./assets/medals/god-of-war.webp";
import aImmortalDefender from "./assets/medals/immortal-defender.webp";
import aCipherMaster from "./assets/medals/cipher-master.webp";
import aLordOfTheFog from "./assets/medals/lord-of-the-fog.webp";
import aPioneer from "./assets/medals/pioneer.webp";

export type Rarity = "Common" | "Uncommon" | "Rare" | "Epic" | "Legendary";

interface ArmyLike {
  id: number;
  owner: string;
  bestStreak: number;
}
interface BattleLike {
  id: number;
  attacker: string;
  armyId: number;
  resolved: boolean;
  attackerWon: boolean;
}
export interface AchievementInput {
  armies: ArmyLike[];
  battles: BattleLike[];
  /** Addresses in on-chain registration order (playerAt). */
  playerOrder: string[];
  named: (addr: string) => boolean;
  points: (addr: string) => number;
  /** Optional on-chain resolution order: battleId -> sortable key (block, log index). */
  resolveOrder?: Map<number, number>;
}

export interface PlayerStats {
  armies: number;
  attacks: number;
  attackWins: number;
  defensesHeld: number;
  battles: number;
  wins: number;
  bestAttackStreak: number;
  bestDefenseStreak: number;
  everTopOfBoard: boolean;
  registration: number; // 1-based, 0 if unknown
  points: number;
}

const same = (a: string, b: string) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

/** Replays resolved verdicts in on-chain order to find everyone who was ever alone at #1. */
function historicalLeaders(inp: AchievementInput) {
  const order = inp.battles
    .filter((b) => b.resolved)
    .sort((a, b) => (inp.resolveOrder?.get(a.id) ?? a.id) - (inp.resolveOrder?.get(b.id) ?? b.id));
  const pts = new Map<string, number>();
  const streak = new Map<number, number>();
  const leaders = new Set<string>();
  const add = (a: string, n: number) => pts.set(a.toLowerCase(), (pts.get(a.toLowerCase()) ?? 0) + n);
  for (const b of order) {
    const army = inp.armies[b.armyId];
    if (!army) continue;
    if (b.attackerWon) {
      add(b.attacker, 3 + (streak.get(b.armyId) ?? 0));
      streak.set(b.armyId, 0);
    } else {
      add(army.owner, 1);
      streak.set(b.armyId, (streak.get(b.armyId) ?? 0) + 1);
    }
    let best = 0;
    let who: string[] = [];
    for (const [a, p] of pts) {
      if (p > best) {
        best = p;
        who = [a];
      } else if (p === best) who.push(a);
    }
    if (best > 0 && who.length === 1) leaders.add(who[0]);
  }
  return leaders;
}

export function playerStats(addr: string, inp: AchievementInput, leaders = historicalLeaders(inp)): PlayerStats {
  // The current sole leader counts too (covers verdicts whose order is unknown).
  const top = inp.playerOrder.map((a) => [a, inp.points(a)] as const).sort((x, y) => y[1] - x[1]);
  if (top.length && top[0][1] > 0 && (top.length === 1 || top[1][1] < top[0][1])) leaders.add(top[0][0].toLowerCase());
  const owned = inp.armies.filter((a) => same(a.owner, addr));
  const ownedIds = new Set(owned.map((a) => a.id));
  const attacks = inp.battles.filter((b) => same(b.attacker, addr)).sort((a, b) => a.id - b.id);
  const defended = inp.battles.filter((b) => ownedIds.has(b.armyId));
  const attackWins = attacks.filter((b) => b.resolved && b.attackerWon).length;
  const defensesHeld = defended.filter((b) => b.resolved && !b.attackerWon).length;
  let run = 0;
  let bestAttackStreak = 0;
  for (const b of attacks) {
    if (!b.resolved) continue;
    run = b.attackerWon ? run + 1 : 0;
    bestAttackStreak = Math.max(bestAttackStreak, run);
  }
  const idx = inp.playerOrder.findIndex((a) => same(a, addr));
  return {
    armies: owned.length,
    attacks: attacks.length,
    attackWins,
    defensesHeld,
    battles: attacks.length + defended.length,
    wins: attackWins + defensesHeld,
    bestAttackStreak,
    bestDefenseStreak: Math.max(0, ...owned.map((a) => a.bestStreak)),
    everTopOfBoard: leaders.has(addr.toLowerCase()),
    registration: idx >= 0 ? idx + 1 : 0,
    points: inp.points(addr),
  };
}

export interface Achievement {
  id: string;
  name: string;
  rarity: Rarity;
  img: string;
  condition: string;
  /** Returns [current, target] for the progress bar. */
  progress: (s: PlayerStats) => [number, number];
}

const GENERAL_POINTS = 500; // keep in sync with RANKS in map.ts

export const ACHIEVEMENTS: Achievement[] = [
  { id: "into-the-fog", name: "Into the Fog", rarity: "Common", img: aIntoTheFog, condition: "Deploy your first army.", progress: (s) => [s.armies, 1] },
  { id: "raider", name: "Raider", rarity: "Uncommon", img: aRaider, condition: "Win 5 attacks.", progress: (s) => [s.attackWins, 5] },
  { id: "guardian", name: "Guardian", rarity: "Uncommon", img: aGuardian, condition: "Hold off 5 attacks.", progress: (s) => [s.defensesHeld, 5] },
  { id: "cipher-commander", name: "Cipher Commander", rarity: "Rare", img: aCipherCommander, condition: "Take part in 25 on-chain battles (attacking or defending).", progress: (s) => [s.battles, 25] },
  { id: "hall-of-fame", name: "Hall of Fame", rarity: "Rare", img: aHallOfFame, condition: "Reach #1 on the leaderboard at least once.", progress: (s) => [s.everTopOfBoard ? 1 : 0, 1] },
  { id: "war-machine", name: "War Machine", rarity: "Epic", img: aWarMachine, condition: "Win 10 attacks in a row.", progress: (s) => [s.bestAttackStreak, 10] },
  { id: "unbreakable", name: "Unbreakable", rarity: "Epic", img: aUnbreakable, condition: "Hold off 10 attacks in a row with one army.", progress: (s) => [s.bestDefenseStreak, 10] },
  { id: "battle-hardened", name: "Battle Hardened", rarity: "Epic", img: aBattleHardened, condition: "Take part in 100 on-chain battles.", progress: (s) => [s.battles, 100] },
  { id: "god-of-war", name: "God of War", rarity: "Legendary", img: aGodOfWar, condition: "Win 100 attacks.", progress: (s) => [s.attackWins, 100] },
  { id: "immortal-defender", name: "Immortal Defender", rarity: "Legendary", img: aImmortalDefender, condition: "Hold off 100 attacks.", progress: (s) => [s.defensesHeld, 100] },
  { id: "cipher-master", name: "Cipher Master", rarity: "Legendary", img: aCipherMaster, condition: "Win 100 on-chain battles (attacks won + defenses held).", progress: (s) => [s.wins, 100] },
  {
    id: "lord-of-the-fog",
    name: "Lord of the Fog",
    rarity: "Legendary",
    img: aLordOfTheFog,
    condition: "Reach the rank of General and win 50 battles in total.",
    progress: (s) => [Math.min(s.points, GENERAL_POINTS) / GENERAL_POINTS * 50 * 0.5 + Math.min(s.wins, 50) * 0.5, 50],
  },
  {
    id: "pioneer",
    name: "Pioneer",
    rarity: "Legendary",
    img: aPioneer,
    condition: "Be one of the first 100 commanders to enlist.",
    progress: (s) => [s.registration > 0 && s.registration <= 100 ? 1 : 0, 1],
  },
];

export function evaluate(addr: string, inp: AchievementInput) {
  const stats = playerStats(addr, inp);
  const list = ACHIEVEMENTS.map((a) => {
    const [cur, target] = a.progress(stats);
    let unlocked = cur >= target;
    if (a.id === "lord-of-the-fog") unlocked = stats.points >= GENERAL_POINTS && stats.wins >= 50;
    return { ...a, cur: Math.min(cur, target), target, unlocked };
  });
  return { stats, list, unlocked: list.filter((a) => a.unlocked).length };
}

/** Human-readable progress line for the tooltip. */
export function progressText(a: ReturnType<typeof evaluate>["list"][number], s: PlayerStats) {
  if (a.unlocked) return "Unlocked";
  switch (a.id) {
    case "hall-of-fame":
      return "Not yet reached #1";
    case "pioneer":
      return s.registration ? `Enlisted as commander #${s.registration}` : "Not enlisted yet";
    case "lord-of-the-fog":
      return `${Math.min(s.points, GENERAL_POINTS)}/${GENERAL_POINTS} pts to General · ${Math.min(s.wins, 50)}/50 wins`;
    default:
      return `${Math.floor(a.cur)} / ${a.target}`;
  }
}
