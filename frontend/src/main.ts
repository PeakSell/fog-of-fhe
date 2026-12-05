import "@fontsource/rajdhani/latin-500.css";
import "@fontsource/rajdhani/latin-600.css";
import "@fontsource/rajdhani/latin-700.css";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-500.css";
import "@fontsource/inter/latin-600.css";
import "@fontsource/inter/latin-700.css";
import "@fontsource/jetbrains-mono/latin-400.css";
import "@fontsource/jetbrains-mono/latin-600.css";
import "./style.css";
import { BrowserProvider, Contract, ContractFactory, JsonRpcProvider, getAddress, type Signer } from "ethers";
import artifact from "./FogOfFHE.json";
import { CONTRACT_ADDRESS as CONFIG_ADDRESS, DEPLOY_BLOCK, ZAMA_ACL, ZAMA_COPROCESSOR, EXPLORER, FRONTS, SEPOLIA_CHAIN_ID, SEPOLIA_HEX, TOTAL } from "./config";
import { encryptArmy, publicDecryptBattle, userDecrypt } from "./fhe";
import { battleMap, cardBg, emblem, icon, medal, rankBadge, rankIcon, RANKS, rankOf, streakTier, CLASH_STEP_MS } from "./map";
import { play, soundOn, toggleSound } from "./sound";
import heroImg from "./assets/hero.webp";
import battleBg from "./assets/battle-bg.webp";
import logoImg from "./assets/logo.webp";
import { illoBattle, illoEncrypt, illoReveal } from "./illustrations";
import { evaluate, progressText } from "./achievements";

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

type Tab = "arena" | "mine" | "battles";

interface ArmyView {
  id: number;
  owner: string;
  name: string;
  active: boolean;
  defenses: number;
  falls: number;
  streak: number;
  bestStreak: number;
  training: boolean; // practice bot posted by the trainer: no points, unlimited attacks
}

interface BattleView {
  id: number;
  attacker: string;
  armyId: number;
  resolved: boolean;
  attackerWon: boolean;
  highGround: number;
  attackerWonHandle: string;
  highGroundHandle: string;
  reportHandle: string;
  createdAt: number;
}

const readProvider = new JsonRpcProvider("https://ethereum-sepolia-rpc.publicnode.com", SEPOLIA_CHAIN_ID, {
  staticNetwork: true,
});

const state = {
  tab: "arena" as Tab,
  account: "" as string,
  signer: null as Signer | null,
  armies: [] as ArmyView[],
  battles: [] as BattleView[],
  players: [] as { address: string; points: number; wins: number; losses: number }[],
  attacked: new Set<number>(),
  names: new Map<string, string>(), // lowercase address -> public name
  playerOrder: [] as string[], // on-chain registration order
  hidden: new Set<string>(), // lowercase addresses with a hidden profile
  resolveOrder: new Map<number, number>(), // battleId -> block*1e5 + logIndex of its verdict
  postsLeft: 3,
  trainer: "" as string, // deployer address: the only one allowed to post training bots
  page: 1, // arena page (16 cards per page)
  showBots: (() => {
    try {
      return localStorage.getItem("fof:showBots") !== "0";
    } catch {
      return true;
    }
  })(), // arena "Training" switch: show or hide BOT cards
  logMine: false, // war log filter: false = all battles, true = only battles I fought in
  // Transaction hashes found in the contract's event history, for Etherscan links.
  txs: { army: new Map<number, string>(), attack: new Map<number, string>(), verdict: new Map<number, string>() },
  loading: true,
};

const app = document.getElementById("app")!;
// Design-preview build: sample data, no chain access, wallet actions off.
const PREVIEW = import.meta.env.VITE_PREVIEW === "1";

// The address in config.ts wins. Before it is filled in, the address deployed
// from this browser's deploy screen is used, so the game can be tried right away.
function storedAddress() {
  try {
    return localStorage.getItem("fof6:deployed") ?? "";
  } catch {
    return "";
  }
}
const CONTRACT_ADDRESS = (() => {
  const a = CONFIG_ADDRESS || storedAddress();
  return a ? getAddress(a) : "";
})();
const ethereum = (window as any).ethereum;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const same = (a: string, b: string) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
const pointsOf = (a: string) => state.players.find((p) => same(p.address, a))?.points ?? 0;
const nameOf = (a: string) => state.names.get(a.toLowerCase()) ?? "";
const displayName = (a: string) => esc(nameOf(a) || "Unnamed soldier");
const TRAINER_NAME = "Training Command";
const MAX_ACTIVE = 9;
/** Active real armies of the connected player (training bots don't count toward the cap). */
const myActive = () => state.armies.filter((a) => a.active && !a.training && same(a.owner, state.account)).length;
const isTrainer = () => same(state.trainer, state.account);
const isBotBattle = (b: BattleView) => !!state.armies[b.armyId]?.training;
/** Commander line for an army: bots belong to "Training Command", never to a player profile. */
const commanderOf = (a: ArmyView) => (a.training ? `<b>${TRAINER_NAME}</b> · <span class="tag bot">BOT</span>` : "");
/** Practice record of a bot, counted from its public verdicts (the contract keeps no stats for bots). */
function botRecord(a: ArmyView) {
  const done = state.battles.filter((b) => b.armyId === a.id && b.resolved);
  return { spars: state.battles.filter((b) => b.armyId === a.id).length, held: done.filter((b) => !b.attackerWon).length, fell: done.filter((b) => b.attackerWon).length };
}
/** Data for ranks and medals: battles against training bots are left out, bots belong to nobody. */
function rankedInput() {
  return {
    armies: state.armies.map((a) => (a.training ? { ...a, owner: "0x0000000000000000000000000000000000000000" } : a)),
    battles: state.battles.filter((b) => !isBotBattle(b)),
    playerOrder: state.playerOrder,
    named: (a: string) => !!nameOf(a),
    points: pointsOf,
    resolveOrder: state.resolveOrder,
  };
}
// Addresses are never shown to other players: names only.
const who = (a: string) =>
  `<span class="who" data-profile="${a}" role="button" tabindex="0" title="View commander profile">${rankBadge(pointsOf(a), 18)}<b class="pname">${displayName(a)}</b>${same(a, state.account) ? ` <span class="you">you</span>` : ""}</span>`;
function ago(ts: number) {
  const d = Math.max(0, Date.now() / 1000 - ts);
  if (d < 60) return "just now";
  if (d < 3600) return `${Math.floor(d / 60)}m ago`;
  if (d < 86400) return `${Math.floor(d / 3600)}h ago`;
  return `${Math.floor(d / 86400)}d ago`;
}
const txLink = (hash: string | undefined, label: string) =>
  hash ? `<a class="tx-link" href="${EXPLORER}/tx/${hash}" target="_blank" rel="noopener">${label} ↗</a>` : "";
const addrLink = (a: string, label: string) =>
  `<a class="tx-link" href="${EXPLORER}/address/${a}" target="_blank" rel="noopener">${label} ↗</a>`;
const shortHandle = (h: string) => `${h.slice(0, 22)}…`;

/** Reads the contract's events in chunks (public RPCs limit log ranges). */
async function loadTxHashes() {
  const c = readContract();
  const provider = c.runner?.provider ?? readProvider;
  const latest = await provider!.getBlockNumber();
  const STEP = 9000;
  for (let from = DEPLOY_BLOCK; from <= latest; from += STEP + 1) {
    const to = Math.min(latest, from + STEP);
    const [posted, started, resolved] = await Promise.all([
      c.queryFilter(c.filters.ArmyPosted(), from, to),
      c.queryFilter(c.filters.BattleStarted(), from, to),
      c.queryFilter(c.filters.BattleResolved(), from, to),
    ]);
    for (const e of posted as any[]) state.txs.army.set(Number(e.args.armyId), e.transactionHash);
    for (const e of started as any[]) state.txs.attack.set(Number(e.args.battleId), e.transactionHash);
    for (const e of resolved as any[]) {
      state.txs.verdict.set(Number(e.args.battleId), e.transactionHash);
      state.resolveOrder.set(Number(e.args.battleId), e.blockNumber * 1e5 + (e.index ?? e.logIndex ?? 0));
    }
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Once a wallet is connected, read through it: it is at least as up to date as the
// node that just mined our own transactions. The public RPC can lag a few blocks.
function readContract() {
  return new Contract(CONTRACT_ADDRESS, artifact.abi, state.signer?.provider ?? readProvider);
}
function writeContract() {
  if (!state.signer) throw new Error("Connect your wallet first.");
  return new Contract(CONTRACT_ADDRESS, artifact.abi, state.signer);
}

/**
 * Sends a transaction without depending on the wallet's own node: gas is estimated on a public
 * Sepolia RPC (which also returns clear revert reasons), the wallet only signs and broadcasts,
 * and the receipt is awaited on the public RPC too. Works the same with MetaMask, Rabby, etc.
 */
async function send(method: string, ...args: unknown[]) {
  const c = writeContract();
  const data = c.interface.encodeFunctionData(method, args);
  const gas = await readProvider.estimateGas({ from: state.account, to: CONTRACT_ADDRESS, data });
  const tx = await c[method](...args, { gasLimit: (gas * 13n) / 10n });
  return { tx, wait: async () => (await readProvider.waitForTransaction(tx.hash, 1, 300_000)) ?? (await tx.wait()) };
}

function toast(msg: string) {
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.classList.add("out"), 3600);
  setTimeout(() => el.remove(), 4100);
}

const ERRORS: Record<string, string> = {
  NameLength: "The army name must be 1–24 characters.",
  UnknownArmy: "That army does not exist.",
  ArmyInactive: "That army has been retired.",
  OwnArmy: "You cannot attack your own army.",
  AlreadyAttacked: "You have already attacked this army. Each player gets one shot per army.",
  NotOwner: "Only the owner can do that.",
  AlreadyResolved: "This battle already has a verdict.",
  NoName: "Choose a name first.",
  InvalidName: "Names are 3–16 characters: letters, digits, spaces, _ and -.",
  NameTaken: "That name is already taken.",
  DailyLimit: "You've posted 3 defenses today. The limit resets at 00:00 UTC.",
  TooManyArmies: "You already command 9 active armies — the maximum. Retire one in “My armies” to make room for a new one.",
};

const WALLET_RPC_HELP =
  "Your wallet's connection to the Sepolia network didn't respond correctly, so the transaction couldn't be prepared. " +
  "This usually comes from the wallet's built-in Sepolia node (it's common with Rabby). " +
  "To fix it, open your wallet's network settings and set the Sepolia RPC URL to https://ethereum-sepolia-rpc.publicnode.com, then refresh this page and try again. " +
  "If the problem continues, please contact the developers by opening an issue at github.com/peaksell/fog-of-fhe/issues.";

function friendlyError(e: any): string {
  const iface = readContract().interface;
  const data = e?.data ?? e?.info?.error?.data ?? e?.error?.data;
  if (data) {
    try {
      const parsed = iface.parseError(data);
      if (parsed && ERRORS[parsed.name]) return ERRORS[parsed.name];
    } catch {}
  }
  if (e?.code === "ACTION_REJECTED" || e?.code === 4001) return "You rejected the request in your wallet.";
  const msg = e?.shortMessage || e?.reason || e?.message || String(e);
  for (const k of Object.keys(ERRORS)) if (msg.includes(k)) return ERRORS[k];
  if (/missing revert data|could not coalesce|network changed|underlying network changed/i.test(msg))
    return WALLET_RPC_HELP;
  return msg;
}

// Attack troops are never stored on-chain in a way the attacker can read back,
// so we keep a local copy in this browser to show the battlefield afterwards.
function saveAttackTroops(battleId: number, troops: number[]) {
  try {
    localStorage.setItem(`fof:${CONTRACT_ADDRESS}:battle:${battleId}`, JSON.stringify(troops));
  } catch {}
}
function loadAttackTroops(battleId: number): number[] | null {
  try {
    const v = localStorage.getItem(`fof:${CONTRACT_ADDRESS}:battle:${battleId}`);
    return v ? JSON.parse(v) : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Wallet
// ---------------------------------------------------------------------------

async function connect() {
  if (!ethereum) {
    alert("No wallet found. Install MetaMask and reload this page.");
    return;
  }
  try {
    localStorage.removeItem("fof:disconnected");
  } catch {}
  const accounts: string[] = await ethereum.request({ method: "eth_requestAccounts" });
  await ensureSepolia();
  const provider = new BrowserProvider(ethereum);
  state.signer = await provider.getSigner();
  // The Zama SDK requires checksummed addresses; wallets often return lowercase.
  state.account = getAddress(accounts[0]);
  if (CONTRACT_ADDRESS) await loadAll();
  render();
  if (CONTRACT_ADDRESS && !nameOf(state.account)) openNameModal();
}

// ---------------------------------------------------------------------------
// Public name (shown instead of the wallet address everywhere)
// ---------------------------------------------------------------------------

const NAME_RE = /^[A-Za-z0-9 _-]{3,16}$/;

function openNameModal(then?: () => void) {
  const current = nameOf(state.account);
  const backdrop = document.createElement("div");
  backdrop.className = "backdrop";
  backdrop.innerHTML = `
  <div class="modal name-modal">
    <div class="name-emblem">${rankBadge(pointsOf(state.account), 48)}</div>
    <h2>${current ? "Change your name" : "Choose your commander name"}</h2>
    <p class="muted">This name is shown on the leaderboard, in the war log, in battles and on your armies.
    <b>Fog of FHE never shows your wallet address</b> to other players.</p>
    <label class="field">
      <input id="pname" maxlength="16" placeholder="e.g. Night Owl" value="${esc(current)}" autocomplete="off" />
      <span class="name-hint muted small" id="name-hint">3–16 characters · letters, digits, spaces, _ and -</span>
    </label>
    <p class="muted small">Like any blockchain app, transactions are still public on block explorers.</p>
    <div class="modal-actions">
      <button class="btn ghost" data-close>${current ? "Cancel" : "Later"}</button>
      <button class="btn" data-save disabled>Save name</button>
    </div>
  </div>`;
  document.body.appendChild(backdrop);
  const input = backdrop.querySelector<HTMLInputElement>("#pname")!;
  const hint = backdrop.querySelector<HTMLElement>("#name-hint")!;
  const save = backdrop.querySelector<HTMLButtonElement>("[data-save]")!;
  let seq = 0;
  const check = async () => {
    const v = input.value.trim();
    const my = ++seq;
    save.disabled = true;
    if (!NAME_RE.test(v)) {
      hint.textContent = "3–16 characters · letters, digits, spaces, _ and -";
      hint.className = "name-hint muted small";
      return;
    }
    if (v === current) return;
    hint.textContent = "Checking…";
    try {
      const ok: boolean = await readContract().isNameAvailable(v, state.account);
      if (my !== seq) return;
      hint.textContent = ok ? "✓ Available" : "✗ Taken — try another";
      hint.className = `name-hint small ${ok ? "win" : "loss"}`;
      save.disabled = !ok;
    } catch {
      hint.textContent = "";
      save.disabled = false;
    }
  };
  let timer: number | undefined;
  input.addEventListener("input", () => {
    clearTimeout(timer);
    timer = window.setTimeout(check, 300);
  });
  input.focus();
  backdrop.querySelector("[data-close]")!.addEventListener("click", () => backdrop.remove());
  save.addEventListener("click", async () => {
    save.disabled = true;
    save.textContent = "Confirm in wallet…";
    try {
      await (await send("setName", input.value.trim())).wait();
      backdrop.remove();
      await loadAll();
      render();
      toast(`Welcome to the fog, ${input.value.trim()}.`);
      then?.();
    } catch (e) {
      hint.textContent = friendlyError(e);
      hint.className = "name-hint small loss";
      save.textContent = "Save name";
      save.disabled = false;
    }
  });
}

async function ensureSepolia() {
  const chainId = String(await ethereum.request({ method: "eth_chainId" })).toLowerCase();
  if (chainId === SEPOLIA_HEX.toLowerCase()) return;
  try {
    await ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: SEPOLIA_HEX }] });
  } catch (e: any) {
    throw new Error("Please switch your wallet to the Sepolia test network.");
  }
}

if (ethereum) {
  ethereum.on?.("accountsChanged", () => {
    if (!wasDisconnected()) location.reload();
  });
  ethereum.on?.("chainChanged", () => location.reload());
}

// ---------------------------------------------------------------------------
// Data
// ---------------------------------------------------------------------------

async function loadAll() {
  const c = readContract();
  const [armyCount, battleCount, playerCount] = (await Promise.all([
    c.armyCount(),
    c.battleCount(),
    c.playerCount(),
  ])) as bigint[];

  const armies = await Promise.all(
    Array.from({ length: Number(armyCount) }, (_, i) =>
      c.getArmy(i).then((a: any) => ({
        id: i,
        owner: a.owner,
        name: a.name,
        active: a.active,
        defenses: Number(a.defenses),
        falls: Number(a.falls),
        streak: Number(a.streak),
        bestStreak: Number(a.bestStreak),
        training: !!a.training,
      })),
    ),
  );

  const battles = await Promise.all(
    Array.from({ length: Number(battleCount) }, (_, i) =>
      c.getBattle(i).then((b: any) => ({
        id: i,
        attacker: b.attacker,
        armyId: Number(b.armyId),
        resolved: b.resolved,
        attackerWon: b.attackerWonClear,
        highGround: Number(b.highGroundClear),
        attackerWonHandle: b.attackerWon,
        highGroundHandle: b.highGround,
        reportHandle: b.report,
        createdAt: Number(b.createdAt),
      })),
    ),
  );

  const addresses: string[] = await Promise.all(
    Array.from({ length: Number(playerCount) }, (_, i) => c.playerAt(i)),
  );
  const players = await Promise.all(
    addresses.map(async (address) => {
      const [p, w, l] = await Promise.all([c.points(address), c.attackWins(address), c.attackLosses(address)]);
      return { address, points: Number(p), wins: Number(w), losses: Number(l) };
    }),
  );
  players.sort((a, b) => b.points - a.points);

  const names = new Map<string, string>();
  const everyone = new Set<string>([...addresses, ...armies.map((a) => a.owner), ...battles.map((b) => b.attacker)]);
  if (state.account) everyone.add(state.account);
  await Promise.all(
    [...everyone].map(async (a) => {
      const n: string = await c.nameOf(a);
      if (n) names.set(a.toLowerCase(), n);
    }),
  );
  state.names = names;
  state.playerOrder = addresses;
  // Older deployments have no profileHidden(): treat every profile as visible there.
  const hidden = new Set<string>();
  await Promise.all(
    addresses.map(async (a) => {
      try {
        if (await c.profileHidden(a)) hidden.add(a.toLowerCase());
      } catch {}
    }),
  );
  state.hidden = hidden;
  if (state.account) state.postsLeft = Number(await c.postsLeftToday(state.account));
  try {
    state.trainer = await c.trainer();
  } catch {
    state.trainer = "";
  }

  state.armies = armies;
  state.battles = battles.reverse();
  state.players = players;
  // Training bots can be attacked again and again, so they never count as "already attacked".
  state.attacked = new Set(
    battles.filter((b) => same(b.attacker, state.account) && !armies[b.armyId]?.training).map((b) => b.armyId),
  );
  state.loading = false;
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

function render() {
  if (!CONTRACT_ADDRESS && !PREVIEW) return renderDeploy();
  const active = state.armies.filter((a) => a.active).length;
  const commanders = state.players.filter((p) => nameOf(p.address)).length;

  app.innerHTML = `
  ${header()}
  <section class="hero">
    <div class="hero-bg" aria-hidden="true"><img src="${heroImg}" alt="" width="1672" height="941" fetchpriority="high" decoding="async" /></div>
    <div class="hero-fog" aria-hidden="true"><i class="hf1"></i><i class="hf2"></i><i class="hf3"></i></div>
    <div class="hero-shade" aria-hidden="true"></div>
    <div class="wrap hero-inner">
      <div class="kicker">${icon("radar", 14)} The encrypted battlefield</div>
      <h1 class="hero-title">Every army is <em>secret.</em></h1>
      <p class="hero-sub">Only the winner is revealed.</p>
      <p class="hero-line">100 troops. 5 fronts. No intelligence.</p>
      <div class="hero-ctas">
        <button class="btn gold lg" data-act="post">${icon("shield", 18)} Deploy army</button>
        <a class="btn ghost lg" href="#how">How to play</a>
      </div>
      <div class="powered">Powered by <b>Zama FHE</b> · Sepolia testnet</div>
      <div class="hero-stats">
        <div><b>${String(active).padStart(2, "0")}</b><span>Active armies</span></div>
        <div><b>${String(state.battles.length).padStart(2, "0")}</b><span>Battles</span></div>
        <div><b>${String(commanders).padStart(2, "0")}</b><span>Commanders</span></div>
      </div>
    </div>
  </section>
  <div class="wrap">
    <div class="layout" id="arena">
      <div class="main-col">
        <nav class="tabs">
          ${tabBtn("arena", `Arena <i>${active}</i>`)}
          ${tabBtn("mine", "My armies")}
          ${tabBtn("battles", `War log <i>${state.battles.length}</i>`)}
        </nav>
        <main id="view">${state.loading ? `<div class="empty">Scanning the fog…</div>` : view()}</main>
      </div>
      <aside class="sidebar">${myRankCard()}${leaderboardView()}</aside>
    </div>
    ${howToPlay()}
    <footer>
      <span>Built on the <a href="https://www.zama.org" target="_blank" rel="noopener">Zama Protocol</a> · Sepolia testnet</span>
      <span>Game contract ${addrLink(`${CONTRACT_ADDRESS}#code`, short(CONTRACT_ADDRESS))}</span>
    </footer>
  </div>`;
  bind();
}

function header() {
  return `
  <header class="topbar">
    <div class="wrap topbar-inner">
      <a class="brand" href="#"><img class="brand-logo" src="${logoImg}" width="34" height="34" alt="" /><span>Fog of <b>FHE</b></span></a>
      <nav class="top-nav">
        <a href="#arena">Arena</a>
        <a href="#how">How to play</a>
      </nav>
      <div class="top-right">
        <button class="icon-btn" data-sound title="${soundOn() ? "Sound on" : "Sound off"}" aria-label="Toggle sound">${icon(soundOn() ? "sound" : "mute", 18)}</button>
        <span class="net-pill"><i></i>Sepolia</span>
        ${
          state.account
            ? `<div class="wallet">
            <button class="wallet-btn" data-wallet>${rankBadge(pointsOf(state.account), 20)} <span>${
              nameOf(state.account) ? displayName(state.account) : "Choose a name"
            }</span> <small>${rankOf(pointsOf(state.account)).name}</small> ▾</button>
            <div class="wallet-menu" hidden>
              <div class="wm-addr" title="Only you see this">${short(state.account)} · only visible to you</div>
              <button data-wmenu="name">${nameOf(state.account) ? "Change name" : "Choose a name"}</button>
              <button data-wmenu="copy">Copy address</button>
              <a href="${EXPLORER}/address/${state.account}" target="_blank" rel="noopener">View on Etherscan ↗</a>
              <button data-wmenu="disconnect" class="danger">Disconnect</button>
            </div>
          </div>`
            : `<button class="btn gold" data-act="connect">Connect wallet</button>`
        }
      </div>
    </div>
  </header>`;
}

function tabBtn(t: Tab, label: string) {
  return `<button class="${state.tab === t ? "active" : ""}" data-tab="${t}">${label}</button>`;
}

function view() {
  switch (state.tab) {
    case "arena":
      return arenaView();
    case "mine":
      return mineView();
    case "battles":
      return battlesView();
  }
}

function lockedFronts() {
  return `<div class="locked-fronts">${FRONTS.map((f) => `<span title="${f}: encrypted"><b>${f[0]}</b>${icon("lock", 12)}</span>`).join("")}</div>`;
}

function armyCard(a: ArmyView, mine: boolean) {
  const attacked = state.attacked.has(a.id);
  const tier = streakTier(a.streak);
  let action = "";
  if (mine) action = `<button class="btn small ghost" data-open="${a.id}">Open file</button>`;
  else if (!a.active) action = `<span class="muted small">Retired</span>`;
  else if (a.training) action = `<button class="btn small red" data-act="attack" data-id="${a.id}">${icon("sword", 14)} Train</button>`;
  else if (attacked) action = `<button class="btn small" disabled>Already attacked</button>`;
  else action = `<button class="btn small red" data-act="attack" data-id="${a.id}">${icon("sword", 14)} Attack</button>`;
  return `
  <div class="card army-card tier-${tier} ${a.training ? "training" : ""}" data-open-army="${a.id}" tabindex="0" role="button" aria-label="Open ${esc(a.name)}">
    <div class="card-bg" aria-hidden="true" style="background-image:url(${cardBg(`${a.id}:${a.owner}`)})"></div>
    <div class="dossier-top">
      ${a.training ? `<span class="classified bot">BOT · Training</span>` : `<span class="classified">Classified</span>`}
      <span class="status ${a.active ? "on" : "off"}"><i></i>${a.active ? "Active" : "Retired"}</span>
    </div>
    <div class="card-head">
      ${emblem(`${a.id}:${a.owner}`, 48)}
      <div class="ch-text">
        <h3>${esc(a.name)}${mine ? `<span class="tag mine">yours</span>` : ""}</h3>
        <div class="owner">Commander: ${a.training ? `<b>${TRAINER_NAME}</b>` : `<b>${displayName(a.owner)}</b> · ${rankOf(pointsOf(a.owner)).name}`}</div>
      </div>
      ${a.streak >= 3 ? `<div class="fire" title="Unbeaten streak">${icon("fire", 14)}${a.streak}</div>` : ""}
    </div>
    ${
      a.training
        ? (() => {
            const r = botRecord(a);
            return `<div class="stats"><div><b>${r.spars}</b>drills</div><div><b>${r.held}</b>held</div><div><b>${r.fell}</b>fell</div><div><b>∞</b>retries</div></div>`;
          })()
        : `<div class="stats">
      <div><b>${a.streak}</b>streak</div>
      <div><b>${a.defenses}</b>held</div>
      <div><b>${a.falls}</b>fell</div>
      <div><b>${a.bestStreak}</b>best</div>
    </div>`
    }
    <div class="card-foot"><span class="enc">${icon("lock", 12)} Fully encrypted</span>${action}</div>
  </div>`;
}

// ---------------------------------------------------------------------------
// Commander profile
// ---------------------------------------------------------------------------

const SCRAMBLE = "0123456789ABCDEF#$%&@";

/** The view others get when a commander has hidden their profile. */
function openHiddenProfile(addr: string) {
  const pts = pointsOf(addr);
  const backdrop = document.createElement("div");
  backdrop.className = "backdrop";
  const cols = Array.from({ length: 14 }, (_, i) => {
    let t = "";
    for (let k = 0; k < 28; k++) t += SCRAMBLE[Math.floor(Math.random() * 16)] + SCRAMBLE[Math.floor(Math.random() * 16)] + "\n";
    return `<pre class="hx-col" style="left:${(i / 14) * 100 + 2}%;animation-duration:${8 + (i % 5) * 2}s;animation-delay:-${i * 0.7}s">${t}</pre>`;
  }).join("");
  backdrop.innerHTML = `
  <div class="modal profile hidden-profile">
    <button class="close-x" data-close aria-label="Close">✕</button>
    <div class="hx-rain" aria-hidden="true">${cols}</div>
    <div class="hx-fog" aria-hidden="true"><i></i><i></i></div>
    <div class="hx-body">
      <div class="hx-vault" aria-hidden="true">
        <svg viewBox="-60 -60 120 120" width="150" height="150">
          <circle r="54" class="ring r1"/><circle r="44" class="ring r2"/><circle r="34" class="ring r3"/>
          <g class="hx-lock"><rect x="-12" y="-4" width="24" height="20" rx="4"/><path d="M-7,-4 V-11 a7,7 0 0 1 14,0 V-4"/><circle cy="5" r="2.6" class="kh"/></g>
        </svg>
      </div>
      <span class="kicker">${icon("lock", 13)} Commander profile</span>
      <h2 class="hx-title" data-text="PROFILE ENCRYPTED">PROFILE ENCRYPTED</h2>
      <div class="hx-name">${rankBadge(pts, 22)} ${displayName(addr)} <span class="muted">· ${rankOf(pts).name}</span></div>
      <p class="hx-copy">This commander has chosen to keep their profile page private. Achievements, stats and battle history aren't shown here.</p>
      <div class="hx-note">
        <b>${icon("eye", 13)} What hiding a profile does — and doesn't do</b>
        <span>Hiding is a display preference on this page only. Like everything on a public blockchain, this commander's armies, battles and verdicts remain on Sepolia, so they still appear in the Arena, the War Log and the leaderboard.</span>
        <span>What FHE keeps secret is the same for everyone, hidden profile or not: troop numbers and per-front results stay encrypted, forever.</span>
      </div>
      <div class="hx-handle mono">0x${Array.from({ length: 24 }, () => SCRAMBLE[Math.floor(Math.random() * 16)]).join("")}… <span class="cipher">${icon("lock", 11)} access denied</span></div>
    </div>
  </div>`;
  document.body.appendChild(backdrop);
  // Decode-in effect on the title.
  const title = backdrop.querySelector<HTMLElement>(".hx-title")!;
  const final = title.dataset.text!;
  // One fixed-width slot per letter, locked to the final letter's width, so the scrambled
  // glyphs (which are wider) can never push the title onto two lines or resize the popup.
  title.innerHTML = final
    .split("")
    .map((ch) => `<span class="hx-ch">${ch === " " ? "&nbsp;" : esc(ch)}</span>`)
    .join("");
  const slots = Array.from(title.querySelectorAll<HTMLElement>(".hx-ch"));
  slots.forEach((el) => (el.style.width = `${el.getBoundingClientRect().width}px`));
  let frame = 0;
  const timer = window.setInterval(() => {
    frame++;
    slots.forEach((el, i) => {
      if (final[i] === " ") return;
      el.textContent = i < frame / 2 ? final[i] : SCRAMBLE[Math.floor(Math.random() * SCRAMBLE.length)];
    });
    if (frame / 2 > final.length) {
      clearInterval(timer);
      slots.forEach((el, i) => (el.textContent = final[i] === " " ? "\u00a0" : final[i]));
    }
  }, 40);
  const close = () => {
    clearInterval(timer);
    backdrop.remove();
  };
  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) close();
  });
  backdrop.querySelector("[data-close]")!.addEventListener("click", close);
}

function openProfile(addr: string) {
  const me = same(addr, state.account);
  if (!me && state.hidden.has(addr.toLowerCase())) return openHiddenProfile(addr);
  const res = evaluate(addr, rankedInput());
  const st = res.stats;
  const pts = pointsOf(addr);
  const r = rankOf(pts);
  const pct = r.next ? Math.round(((pts - r.min) / (r.next.min - r.min)) * 100) : 100;
  const isHidden = state.hidden.has(addr.toLowerCase());
  const armies = state.armies.filter((a) => same(a.owner, addr) && !a.training && a.active).sort((a, b) => Number(b.active) - Number(a.active) || b.id - a.id);
  const recent = state.battles
    .filter((b) => same(b.attacker, addr) || (!isBotBattle(b) && same(state.armies[b.armyId]?.owner ?? "", addr)))
    .slice(0, 6);

  const medals = res.list
    .map(
      (a) => `
      <div class="medal-cell ${a.unlocked ? "on" : "off"} r-${a.rarity.toLowerCase()}" tabindex="0">
        <img src="${a.img}" width="76" height="76" alt="" loading="lazy" />
        ${a.unlocked ? "" : `<span class="medal-lock">${icon("lock", 12)}</span>`}
        <span class="medal-name">${a.name}</span>
        <div class="medal-tip" role="tooltip">
          <b>${a.name}</b>
          <span class="rar r-${a.rarity.toLowerCase()}">${a.rarity}</span>
          <p>${a.condition}</p>
          <div class="tip-prog"><i style="width:${Math.round((a.cur / a.target) * 100)}%"></i></div>
          <small>${progressText(a, st)}</small>
        </div>
      </div>`,
    )
    .join("");

  const battleRow = (b: BattleView) => {
    const attacking = same(b.attacker, addr);
    const army = state.armies[b.armyId];
    const won = attacking ? b.attackerWon : !b.attackerWon;
    const tag = !b.resolved ? `<span class="pill-tag fog">In the fog</span>` : won ? `<span class="pill-tag win">Victory</span>` : `<span class="pill-tag loss">Defeat</span>`;
    return `<div class="pb-row" ${b.resolved ? `data-replay-id="${b.id}" role="button" tabindex="0"` : ""}>
      <span class="pb-ic">${icon(attacking ? "sword" : "shield", 18)}</span>
      <span class="pb-main"><b>${attacking ? `Attacked ${esc(army?.name ?? "")}` : `Defended ${esc(army?.name ?? "")}`}</b>
        <small>${attacking ? (army?.training ? `vs ${TRAINER_NAME} · training, no points` : `vs ${displayName(army?.owner ?? "")}`) : `vs ${displayName(b.attacker)}`}${b.resolved ? ` · High Ground: ${FRONTS[b.highGround]}` : ""}</small></span>
      ${tag}
      <span class="pb-date">${new Date(b.createdAt * 1000).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
    </div>`;
  };

  const backdrop = document.createElement("div");
  backdrop.className = "backdrop";
  backdrop.innerHTML = `
  <div class="modal profile">
    <button class="close-x" data-close aria-label="Close">✕</button>
    <header class="pf-head" style="background-image:url(${heroImg})">
      <div class="pf-badge">${rankBadge(pts, 112)}</div>
      <div class="pf-id">
        <span class="kicker">${me ? "Your commander profile" : "Commander profile"}</span>
        <h2 class="pf-name">${displayName(addr)}</h2>
        <span class="pf-rank">${rankBadge(pts, 22)} ${r.name}</span>
        ${
          me
            ? `<button class="btn small ghost pf-vis" data-visibility>${icon(isHidden ? "eye" : "lock", 14)} ${isHidden ? "Show my profile" : "Hide my profile"}</button>
               ${isHidden ? `<span class="pf-hidden-note">${icon("lock", 12)} Hidden from other commanders</span>` : ""}`
            : ""
        }
      </div>
      <div class="pf-progress">
        <div class="pf-pl"><span class="lbl">Rank progress</span><span class="lbl">${r.next ? `${r.name} → ${r.next.name}` : "Highest rank"}</span></div>
        <div class="progress big"><i style="width:${pct}%"></i></div>
        <span class="mono small muted">${r.next ? `${pts} / ${r.next.min} pts (${pct}%)` : `${pts} pts`}</span>
      </div>
    </header>
    <section class="pf-section">
      <div class="pf-sec-head"><h3>Achievements</h3><span class="pf-count"><b>${res.unlocked} / ${res.list.length}</b> unlocked</span></div>
      <div class="medals">${medals}</div>
      <p class="muted small">Cosmetic only — computed from public on-chain battles and verdicts. They give no advantage in battle.</p>
    </section>
    <div class="pf-stats">
      <div>${icon("trophy", 22)}<span><span class="lbl">Points</span><b>${pts}</b></span></div>
      <div>${icon("sword", 22)}<span><span class="lbl">Attack wins</span><b>${st.attackWins}</b></span></div>
      <div>${icon("shield", 22)}<span><span class="lbl">Defenses held</span><b>${st.defensesHeld}</b></span></div>
      <div>${icon("radar", 22)}<span><span class="lbl">Battles</span><b>${st.battles}</b></span></div>
    </div>
    <div class="pf-cols">
      <section class="pf-section">
        <div class="pf-sec-head"><h3>Armies</h3><span class="muted small">${armies.filter((a) => a.active).length} active</span></div>
        ${
          armies.length
            ? armies
                .map(
                  (a) => `<div class="pa-row" data-open-army-p="${a.id}" role="button" tabindex="0">
            ${emblem(`${a.id}:${a.owner}`, 46)}
            <span class="pa-main"><b>${esc(a.name)}</b><small>${icon("lock", 11)} Troops encrypted · streak ${a.streak} · held ${a.defenses} · fell ${a.falls}</small></span>
            <span class="pill-tag ${a.active ? "win" : ""}">${a.active ? "Active" : "Retired"}</span>
          </div>`,
                )
                .join("")
            : `<p class="muted small">No armies deployed yet.</p>`
        }
      </section>
      <section class="pf-section">
        <div class="pf-sec-head"><h3>Recent battles</h3></div>
        ${recent.length ? recent.map(battleRow).join("") : `<p class="muted small">No battles yet.</p>`}
      </section>
    </div>
  </div>`;
  document.body.appendChild(backdrop);
  // Keep medal tooltips inside the window at the left and right edges.
  const modalEl = backdrop.querySelector<HTMLElement>(".profile")!;
  backdrop.querySelectorAll<HTMLElement>(".medal-cell").forEach((cell) => {
    const place = () => {
      const tip = cell.querySelector<HTMLElement>(".medal-tip")!;
      tip.style.setProperty("--shift", "0px");
      const m = modalEl.getBoundingClientRect();
      const t = tip.getBoundingClientRect();
      let shift = 0;
      if (t.left < m.left + 12) shift = m.left + 12 - t.left;
      else if (t.right > m.right - 12) shift = m.right - 12 - t.right;
      tip.style.setProperty("--shift", `${shift}px`);
    };
    cell.addEventListener("mouseenter", place);
    cell.addEventListener("focus", place);
  });
  const close = () => backdrop.remove();
  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) close();
  });
  backdrop.querySelector("[data-close]")!.addEventListener("click", close);
  backdrop.querySelector<HTMLButtonElement>("[data-visibility]")?.addEventListener("click", async (ev) => {
    const btn = ev.currentTarget as HTMLButtonElement;
    if (PREVIEW) return toast("Design preview: transactions are off.");
    btn.disabled = true;
    btn.textContent = "Confirm in wallet…";
    try {
      await (await send("setProfileHidden", !isHidden)).wait();
      await loadAll();
      close();
      render();
      toast(!isHidden ? "Your profile is now hidden." : "Your profile is visible again.");
    } catch (e) {
      toast(friendlyError(e));
      btn.disabled = false;
    }
  });
  backdrop.querySelectorAll<HTMLElement>("[data-open-army-p]").forEach((el) =>
    el.addEventListener("click", () => {
      close();
      openArmyDetail(Number(el.dataset.openArmyP));
    }),
  );
  backdrop.querySelectorAll<HTMLElement>("[data-replay-id]").forEach((el) =>
    el.addEventListener("click", () => {
      close();
      const bd = document.createElement("div");
      bd.className = "backdrop";
      document.body.appendChild(bd);
      showVerdict(bd, Number(el.dataset.replayId));
    }),
  );
}

// Any commander name (leaderboard, war log, cards, battles) opens that commander's profile.
document.addEventListener(
  "click",
  (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-profile]");
    if (!el || el.closest(".profile")) return;
    e.preventDefault();
    e.stopPropagation();
    openProfile(el.dataset.profile!);
  },
  true,
);
document.addEventListener("keydown", (e) => {
  const el = (e.target as HTMLElement).closest?.<HTMLElement>("[data-profile]");
  if (el && (e.key === "Enter" || e.key === " ")) {
    e.preventDefault();
    openProfile(el.dataset.profile!);
  }
});

async function fillArmyUnderTheHood(a: ArmyView) {
  const box = document.getElementById(`uth-army-${a.id}`);
  if (!box) return;
  try {
    const c = readContract();
    const [troops, validity] = await Promise.all([c.getTroops(a.id), c.getValidity(a.id)]);
    box.innerHTML = `
      <table class="uth-table">
        <thead><tr><th>Front</th><th>Stored on-chain (euint8 handle)</th><th>Clear value</th></tr></thead>
        <tbody>
          ${FRONTS.map(
            (f, i) => `<tr><td>${f}</td><td class="mono cipher" title="${troops[i]}">${shortHandle(troops[i])}</td><td>${icon("lock", 12)} owner only</td></tr>`,
          ).join("")}
          <tr><td>Totals 100?</td><td class="mono cipher" title="${validity}">${shortHandle(validity)}</td><td>${icon("lock", 12)} owner only (ebool)</td></tr>
        </tbody>
      </table>
      <p class="muted small">These handles point to ciphertexts held by Zama's coprocessors. Anyone can read them; Zama's KMS only decrypts them for the address the ACL allows — here, the owner.
      ${txLink(state.txs.army.get(a.id), "Posting transaction")} ${addrLink(`${CONTRACT_ADDRESS}#readContract`, `Check getTroops(${a.id}) yourself`)}</p>`;
  } catch {
    box.innerHTML = `<span class="muted small">Could not read the handles right now.</span>`;
  }
}

/** Full-size view of one army: big map, actions, battle history and (for the owner) war reports. */
function openArmyDetail(id: number) {
  const a = state.armies[id];
  if (!a) return;
  const mine = same(a.owner, state.account);
  const attacked = state.attacked.has(a.id);
  const history = state.battles.filter((b) => b.armyId === a.id);

  let actions = "";
  if (mine) {
    actions = `<button class="btn" data-act="reveal" data-id="${a.id}">${icon("unlock", 16)} Show my troops</button>
      ${a.active ? `<button class="btn ghost" data-act="retire" data-id="${a.id}">Retire</button>` : ""}`;
  } else if (!a.active) actions = `<span class="muted">This army is retired.</span>`;
  else if (a.training) actions = `<button class="btn red" data-act="attack" data-id="${a.id}">${icon("sword", 16)} Train against this bot</button>`;
  else if (attacked) actions = `<button class="btn" disabled>Already attacked</button>`;
  else actions = `<button class="btn red" data-act="attack" data-id="${a.id}">${icon("sword", 16)} Attack this army</button>`;

  const backdrop = document.createElement("div");
  backdrop.className = "backdrop";
  backdrop.innerHTML = `
  <div class="modal wide detail">
    <button class="close-x" data-close aria-label="Close">✕</button>
    <div class="detail-head">
      ${emblem(`${a.id}:${a.owner}`, 64)}
      <div>
        <h2>${esc(a.name)}${mine ? `<span class="tag mine">yours</span>` : ""}${!a.active ? `<span class="tag dead">retired</span>` : ""}</h2>
        <div class="owner">by ${a.training ? commanderOf(a) : who(a.owner)} · army #${a.id}</div>
      </div>
    </div>
    <div class="detail-body">
      <div class="detail-map" id="reveal-${a.id}">
        ${battleMap({ id: `detail-${a.id}`, fog: [true, true, true, true, true] })}
        <p class="muted small center">${mine ? "Your troops are encrypted. Only you can lift the fog — tap “Show my troops”." : "Encrypted forever. Nobody can see these troops — not even the game."}</p>
      </div>
      <div class="detail-side">
        ${
          a.training
            ? (() => {
                const r = botRecord(a);
                return `<div class="stats big"><div><b>${r.spars}</b>drills</div><div><b>${r.held}</b>held</div><div><b>${r.fell}</b>fell</div><div><b>∞</b>retries</div></div>`;
              })()
            : `<div class="stats big">
          <div><b>${a.streak}</b>streak</div>
          <div><b>${a.defenses}</b>held</div>
          <div><b>${a.falls}</b>fell</div>
          <div><b>${a.bestStreak}</b>best</div>
        </div>`
        }
        <div class="actions col">${actions}</div>
        ${a.training ? `<div class="bot-note">${icon("shield", 14)}<span><b>Training army · BOT.</b> Battles against it earn and cost no points, change no stats, and you can attack it as often as you like. Its troops are still fully encrypted.</span></div>` : ""}
        ${
          !mine && a.active && !attacked && !a.training
            ? `<p class="muted small">Win 4 of 6 points. One random front is the High Ground and counts double. Ties go to the defender.${a.streak ? ` Breaking this streak pays <b>${3 + a.streak}</b> points.` : ""}</p>`
            : ""
        }
      </div>
    </div>
    <details class="uth">
      <summary>${icon("search", 15)} Under the hood <span class="muted">— what the chain actually stores for this army</span></summary>
      <div id="uth-army-${a.id}" class="uth-body"><span class="muted small">Reading ciphertext handles…</span></div>
    </details>
    <h3 class="detail-sub">${mine ? `${icon("lock", 15)} Battle history & private war reports` : "Battle history"}</h3>
    ${
      history.length
        ? `<div class="history">${history
            .map(
              (b) => `<div class="report-row">
          <span>#${b.id} · ${who(b.attacker)} · ${
            b.resolved ? (b.attackerWon ? `<span class="loss">fell</span>` : `<span class="win">held</span>`) : `<span class="cipher">in the fog</span>`
          }${b.resolved ? ` · ${icon("peak", 12)} ${FRONTS[b.highGround]}` : ""}</span>
          <span class="row-actions">
            ${txLink(state.txs.attack.get(b.id), "tx")}
            ${mine ? `<button class="btn small" data-act="report" data-id="${b.id}">Read report</button>` : ""}
            ${b.resolved ? `<button class="btn small ghost" data-act="view" data-id="${b.id}">Replay</button>` : `<button class="btn small ghost" data-act="resolve" data-id="${b.id}">Reveal verdict</button>`}
          </span>
        </div>
        <div class="report-slot" id="report-${b.id}"></div>`,
            )
            .join("")}</div>
          ${mine ? `<p class="muted small">War reports show which fronts each attacker took. Only you can decrypt them; the attacker learns nothing but win or lose.</p>` : ""}`
        : `<p class="muted small">No attacks yet.</p>`
    }
  </div>`;
  document.body.appendChild(backdrop);
  fillArmyUnderTheHood(a);
  const close = () => backdrop.remove();
  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) close();
  });
  backdrop.querySelector("[data-close]")!.addEventListener("click", close);
  backdrop.querySelectorAll<HTMLButtonElement>("[data-act]").forEach((b) =>
    b.addEventListener("click", () => {
      const act = b.dataset.act!;
      if (act === "attack" || act === "retire" || act === "view" || act === "resolve") close();
      handle(act, Number(b.dataset.id), b);
    }),
  );
}

const PER_PAGE = 16; // 4 rows of 4 cards

function arenaView() {
  // Newest first; bots and players share one grid (bots carry a BOT tag).
  // (a freshly posted army is always the highest id, so it lands first without a reload)
  const all = state.armies.filter((a) => a.active && (state.showBots || !a.training)).sort((a, b) => b.id - a.id);
  const bots = state.armies.filter((a) => a.active && a.training).length;
  const pages = Math.max(1, Math.ceil(all.length / PER_PAGE));
  state.page = Math.min(Math.max(1, state.page), pages);
  const list = all.slice((state.page - 1) * PER_PAGE, state.page * PER_PAGE);
  return `
  <div class="section-head">
    <div><h2>Defenses in the arena</h2><p class="muted small">Choose your target. Every army hides in the fog — outthink the commander, because you'll never see the numbers.</p></div>
    <div class="head-actions">
      <button class="switch ${state.showBots ? "on" : ""}" data-toggle="bots" role="switch" aria-checked="${state.showBots}" title="Show or hide training bots (no points)">
        <span class="sw-track"><span class="sw-knob"></span></span>
        <span class="sw-label">Training <small>${bots} BOT</small></span>
      </button>
      <button class="btn gold" data-act="post">${icon("shield", 16)} Deploy army</button>
    </div>
  </div>
  ${
    list.length
      ? `<div class="grid arena-grid">${list.map((a) => armyCard(a, same(a.owner, state.account))).join("")}</div>${pager(state.page, pages)}`
      : `<div class="empty">${!state.showBots && bots ? "No player armies yet. Switch on Training to practice against the bots." : "No armies yet. Be the first to deploy a defense."}</div>`
  }
`;
}

function pager(page: number, pages: number) {
  if (pages <= 1) return "";
  const nums = Array.from({ length: pages }, (_, i) => i + 1);
  return `<nav class="pager" aria-label="Arena pages">
    <button class="pg-btn" data-page="${page - 1}" ${page === 1 ? "disabled" : ""} aria-label="Previous page">‹</button>
    ${nums.map((n) => `<button class="pg-btn ${n === page ? "on" : ""}" data-page="${n}" ${n === page ? 'aria-current="page"' : ""}>${n}</button>`).join("")}
    <button class="pg-btn" data-page="${page + 1}" ${page === pages ? "disabled" : ""} aria-label="Next page">›</button>
  </nav>`;
}

function mineView() {
  if (!state.account) return `<div class="empty">Connect your wallet to see your armies.</div>`;
  // Retired armies leave the game entirely: they are hidden here too.
  const list = state.armies.filter((a) => same(a.owner, state.account) && a.active).sort((a, b) => b.id - a.id);
  return `
  <div class="section-head">
    <div><h2>My armies <span class="army-cap ${myActive() >= MAX_ACTIVE ? "full" : ""}" title="Active armies — retire one to post more when full">${myActive()} / ${MAX_ACTIVE}</span></h2><p class="muted small">Only you can see your troops — your wallet signs a request, and Zama's KMS re-encrypts the numbers for your browser alone.</p></div>
    <button class="btn gold" data-act="post">${icon("shield", 16)} Deploy army</button>
  </div>
  ${
    list.length
      ? `<div class="grid arena-grid">${list.map((a) => armyCard(a, true)).join("")}</div>`
      : `<div class="empty">You have no armies yet.</div>`
  }`;
}

function battlesView() {
  if (!state.battles.length) return `<div class="empty">No battles yet. The fog is quiet.</div>`;
  const mine = (b: BattleView) => same(b.attacker, state.account) || same(state.armies[b.armyId]?.owner ?? "", state.account);
  const shown = state.logMine && state.account ? state.battles.filter(mine) : state.battles;
  const filter = `<div class="seg" role="tablist" aria-label="Filter battles">
    <button class="seg-btn ${!state.logMine ? "on" : ""}" data-logfilter="all" role="tab" aria-selected="${!state.logMine}">All battles <small>${state.battles.length}</small></button>
    <button class="seg-btn ${state.logMine ? "on" : ""}" data-logfilter="mine" role="tab" aria-selected="${state.logMine}" ${state.account ? "" : 'disabled title="Connect your wallet to see your battles"'}>My battles <small>${state.account ? state.battles.filter(mine).length : 0}</small></button>
  </div>`;
  const armyName = (id: number) => {
    const a = state.armies[id];
    return a ? `<span class="inline-emblem">${emblem(`${a.id}:${a.owner}`, 22)}<b>${esc(a.name)}</b></span>` : `#${id}`;
  };
  if (!shown.length) return `${filter}<div class="empty">You haven't fought any battles yet. Pick a target in the arena.</div>`;
  return `
  ${filter}
  <div class="war-log">
    ${shown
      .map((b) => {
        const army = state.armies[b.armyId];
        const iDefend = army && same(army.owner, state.account);
        const outcome = b.resolved
          ? b.attackerWon
            ? `<span class="badge win">${icon("sword", 12)} Defense broken</span>`
            : `<span class="badge loss">${icon("shield", 12)} Defense held</span>`
          : `<span class="badge fog">${icon("fog", 12)} In the fog</span>`;
        return `
        <div class="log-entry ${b.resolved ? (b.attackerWon ? "w" : "l") : "p"}">
          <div class="log-main">
            <div class="log-line">${who(b.attacker)} ${army?.training ? "trained against" : "attacked"} ${armyName(b.armyId)} ${army?.training ? `<span class="tag bot">BOT · no points</span>` : ""} ${outcome}</div>
            <div class="log-sub">
              Battle #${b.id} · ${ago(b.createdAt)} ·
              ${b.resolved ? `High Ground: <b class="hgtxt">${icon("peak", 12)} ${FRONTS[b.highGround]}</b>` : "verdict not revealed yet"}
              ${iDefend ? ` · <span class="private">${icon("lock", 12)} private war report for you in “My armies”</span>` : ""}
              ${state.txs.attack.has(b.id) ? ` · ${txLink(state.txs.attack.get(b.id), "attack tx")}` : ""}
              ${state.txs.verdict.has(b.id) ? ` · ${txLink(state.txs.verdict.get(b.id), "verdict tx")}` : ""}
            </div>
          </div>
          <div>${
            b.resolved
              ? `<button class="btn small ghost" data-act="view" data-id="${b.id}">Replay</button>`
              : `<button class="btn small" data-act="resolve" data-id="${b.id}">Reveal verdict</button>`
          }</div>
        </div>`;
      })
      .join("")}
  </div>
  <p class="muted" style="font-size:13px;margin-top:12px">Public record: who attacked whom, the High Ground and the winner. Troops, per-front results and scores never leave the fog. "Reveal verdict" asks Zama's KMS to decrypt just those two facts, with a signature the contract checks — anyone can do it, nobody can fake it.</p>`;
}

function myRankCard() {
  if (!state.account || !nameOf(state.account)) return "";
  const pts = pointsOf(state.account);
  return `
  <button class="card my-rank" data-profile="${state.account}" title="Open your commander profile">
    ${rankBadge(pts, 48)}
    <span class="mr-text">
      <span class="mr-name">${displayName(state.account)}</span>
      <span class="mr-rank">${rankOf(pts).name}</span>
    </span>
    <span class="mr-go">${icon("search", 14)} Profile</span>
  </button>`;
}

function leaderboardView() {
  const ranked = state.players.filter((p) => nameOf(p.address));
  const list = ranked.slice(0, 5);
  const myPos = ranked.findIndex((p) => same(p.address, state.account));
  const me = myPos >= 5 ? ranked[myPos] : null;
  const row = (p: (typeof ranked)[number], i: number) => `
    <li class="${same(p.address, state.account) ? "me" : ""} ${i === 0 ? "leader" : ""}">
      <span class="pos">${medal(i)}</span>
      ${rankBadge(p.points, 26)}
      <span class="pl" data-profile="${p.address}" role="button" tabindex="0"><b class="pname">${displayName(p.address)}${state.hidden.has(p.address.toLowerCase()) ? `<span class="lb-lock" title="Profile hidden">${icon("lock", 11)}</span>` : ""}</b><small>${rankOf(p.points).name}</small></span>
      <b class="pts">${p.points}</b>
    </li>`;
  return `
  <div class="card board">
    <div class="board-head"><h2>${icon("trophy", 18)} Leaderboard</h2><span class="muted small">Top 5</span></div>
    ${
      list.length
        ? `<ol class="board-list">${list.map(row).join("")}${me ? `<li class="gap">⋯</li>${row(me, myPos)}` : ""}</ol>`
        : `<p class="muted small">No commanders yet. Choose a name and deploy the first defense.</p>`
    }
  </div>`;
}

function howToPlay() {
  const steps = [
    ["lock", "01", "Encrypt", "Split 100 troops across 5 fronts. Your army is encrypted in your browser before it ever leaves your device."],
    ["radar", "02", "Battle", "Anyone can attack your defense — even while you sleep. The contract fights on ciphertexts: nothing is decrypted."],
    ["eye", "03", "Reveal", "Only the winner and the High Ground leave the fog. Troops, per-front results and the score stay encrypted forever."],
  ];
  return `
  <section class="howto" id="how">
    <div class="kicker">${icon("key", 14)} How to play</div>
    <h2 class="section-title">Three steps. Zero intelligence leaks.</h2>
    <div class="steps3">
      ${steps
        .map(
          ([ic, n, t, d]) => `<div class="step3">
        <div class="step3-art">${n === "01" ? illoEncrypt() : n === "02" ? illoBattle() : illoReveal()}</div>
        <div class="step3-head"><div class="step3-icon">${icon(ic, 20)}</div><div class="step3-n">${n}</div></div>
        <h3>${t}</h3>
        <p>${d}</p>
      </div>`,
        )
        .join("")}
    </div>
    <div class="rules">
      <div><b>Win a front</b><span>Deploy more troops than your opponent on that front.</span></div>
      <div><b>High Ground</b><span>One random front counts double, for a total of 6 points.</span></div>
      <div><b>Victory</b><span>The attacker must earn at least 4 of 6 points. Ties favor the defender.</span></div>
      <div><b>War reports</b><span>Only the defender can see which fronts were lost.</span></div>
    </div>
    <div class="scoring" id="scoring">
      <div class="sc-title">${icon("trophy", 16)} Scoring</div>
      <div class="sc-item"><b>+3</b><span>Break an enemy defense</span></div>
      <div class="sc-item"><b>+1</b><span>For each defense in the broken streak</span></div>
      <div class="sc-item"><b>+1</b><span>For each successful defense</span></div>
      <div class="sc-frames">
        <span class="lbl">Card frames by defense streak</span>
        <div><i class="fr bronze"></i>3+</div><div><i class="fr silver"></i>6+</div><div><i class="fr gold"></i>10+</div>
      </div>
    </div>
    <div class="ranks-ladder">
      <div class="sc-title">${icon("shield", 16)} Ranks</div>
      <ol>
        ${RANKS.map((r) => `<li>${rankIcon(r.name, 52)}<b>${r.name}</b><span>${r.min} pts</span></li>`).join("")}
      </ol>
    </div>
    <details class="tech">
      <summary>${icon("search", 16)} Technical details & proof — for the curious</summary>
      ${secretTable()}
      ${verifySection()}
      ${howItWorks()}
    </details>
  </section>`;
}

function secretTable() {
  return `
  <section class="secret-section">
    <div>
      <h2>What the fog hides</h2>
      <p class="muted">The contract fights on ciphertexts. Zama's KMS only ever decrypts two facts per battle, and signs them so the contract can check they are real.</p>
    </div>
      <div class="secret-card">
        <div class="row"><span>Your troops</span><span class="cipher">0x8f3a…e21c 🔒</span></div>
        <div class="row"><span>Enemy troops</span><span class="cipher">0x1b77…90af 🔒</span></div>
        <div class="row"><span>Per-front results</span><span class="cipher">encrypted 🔒</span></div>
        <div class="row"><span>Score</span><span class="cipher">encrypted 🔒</span></div>
        <div class="row"><span>High ground</span><span class="clear">revealed after battle</span></div>
        <div class="row"><span>Winner</span><span class="clear">revealed after battle</span></div>
      </div>
  </section>`;
}

function verifySection() {
  return `
  <section class="verify card">
    <div class="verify-head">
      <h2>${icon("search", 18)} Under the hood — don't trust us, verify</h2>
      <p class="muted">Everything below is public on Sepolia. Open any army or battle in the game to see its real ciphertexts and transactions.</p>
    </div>
    <div class="verify-grid">
      <div>
        <h4>1 · The game contract</h4>
        <p>Source code verified on Etherscan. Troops are stored as <code>euint8</code> — encrypted integers — never as numbers.</p>
        ${addrLink(`${CONTRACT_ADDRESS}#code`, "Read the verified code")}
      </div>
      <div>
        <h4>2 · Ciphertexts on-chain</h4>
        <p>Call <code>getTroops(id)</code> yourself: you get five 32-byte handles, not troop counts. Anyone can read them; only the owner can decrypt.</p>
        ${addrLink(`${CONTRACT_ADDRESS}#readContract`, "Read Contract")}
      </div>
      <div>
        <h4>3 · Zama's coprocessor</h4>
        <p>Every battle emits dozens of events from Zama's FHE coprocessor — one per encrypted comparison, addition or random draw.</p>
        ${addrLink(ZAMA_COPROCESSOR, "Coprocessor")}
      </div>
      <div>
        <h4>4 · Access control</h4>
        <p>Zama's ACL records who may decrypt what: owners for their troops, defenders for their war reports, everyone for the verdict.</p>
        ${addrLink(ZAMA_ACL, "ACL contract")}
      </div>
    </div>
  </section>`;
}

function howItWorks() {
  const items = [
    ["01", "Encrypted in your browser", "Your five troop counts are encrypted with Zama's FHE before they leave your device. The chain only ever stores ciphertexts."],
    ["02", "Fought on ciphertexts", "The contract compares every front, applies the random High Ground and checks that both armies total 100 — all without decrypting anything."],
    ["03", "Only the verdict comes out", "Zama's KMS decrypts just two values — who won and the High Ground — with a signature the contract verifies. Troop counts are never revealed."],
    ["04", "Why it needs FHE", "If armies were public, every attacker would compute the perfect counter and win every time. Hidden armies make Blotto a game of reading people."],
    ["05", "Fair randomness", "The High Ground is drawn on-chain as an encrypted random number, so nobody — not even the attacker — knows which front counts double until the verdict."],
    ["06", "No cheating, no copying", "Armies that don't total 100 are caught while still encrypted and lose automatically. Winning strategies can't be copied because they are never shown."],
  ];
  return `<section class="how">${items
    .map(([n, t, d]) => `<div class="card"><div class="num">${n}</div><h3>${t}</h3><p>${d}</p></div>`)
    .join("")}</section>`;
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------

function bind() {
  app.querySelectorAll<HTMLButtonElement>("[data-tab]").forEach((b) =>
    b.addEventListener("click", () => {
      state.tab = b.dataset.tab as Tab;
      render();
    }),
  );
  app.querySelectorAll<HTMLButtonElement>("[data-act]").forEach((b) =>
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      handle(b.dataset.act!, Number(b.dataset.id), b);
    }),
  );
  app.querySelector<HTMLButtonElement>("[data-toggle='bots']")?.addEventListener("click", () => {
    state.showBots = !state.showBots;
    state.page = 1;
    try {
      localStorage.setItem("fof:showBots", state.showBots ? "1" : "0");
    } catch {}
    render();
  });
  app.querySelectorAll<HTMLButtonElement>("[data-logfilter]").forEach((b) =>
    b.addEventListener("click", () => {
      state.logMine = b.dataset.logfilter === "mine";
      render();
    }),
  );
  app.querySelectorAll<HTMLButtonElement>("[data-page]").forEach((b) =>
    b.addEventListener("click", () => {
      state.page = Number(b.dataset.page);
      render();
      app.querySelector(".arena-grid")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }),
  );
  app.querySelectorAll<HTMLElement>("[data-open-army]").forEach((card) => {
    const open = () => openArmyDetail(Number(card.dataset.openArmy));
    card.addEventListener("click", open);
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        open();
      }
    });
  });

  app.querySelector("[data-sound]")?.addEventListener("click", () => {
    const on = toggleSound();
    toast(on ? "Sound on" : "Sound off");
    render();
  });

  const walletBtn = app.querySelector<HTMLButtonElement>("[data-wallet]");
  const menu = app.querySelector<HTMLDivElement>(".wallet-menu");
  if (walletBtn && menu) {
    walletBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      menu.hidden = !menu.hidden;
    });
    document.addEventListener("click", () => (menu.hidden = true), { once: true });
    menu.querySelector('[data-wmenu="copy"]')!.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(state.account);
        toast("Address copied.");
      } catch {
        toast(state.account);
      }
    });
    menu.querySelector('[data-wmenu="disconnect"]')!.addEventListener("click", disconnect);
    menu.querySelector('[data-wmenu="name"]')!.addEventListener("click", () => openNameModal());
  }
}

async function disconnect() {
  try {
    localStorage.setItem("fof:disconnected", "1");
  } catch {}
  state.account = "";
  state.signer = null;
  state.attacked = new Set();
  render();
  toast("Wallet disconnected.");
  // MetaMask supports revoking the site's permission; other wallets may not.
  try {
    await ethereum?.request({ method: "wallet_revokePermissions", params: [{ eth_accounts: {} }] });
  } catch {}
}

async function handle(act: string, id: number, btn: HTMLButtonElement) {
  if (PREVIEW) {
    if (act === "post") return openBuilder({ mode: "post" });
    if (act === "attack") return openBuilder({ mode: "attack", armyId: id });
    if (act === "view") {
      const bd = document.createElement("div");
      bd.className = "backdrop";
      document.body.appendChild(bd);
      return showVerdict(bd, id);
    }
    return toast("Design preview: wallet actions are off.");
  }
  try {
    if (act === "connect") return await connect();
    if (act === "view") {
      const bd = document.createElement("div");
      bd.className = "backdrop";
      document.body.appendChild(bd);
      return showVerdict(bd, id);
    }
    if (!state.signer) await connect();
    if (!state.signer) return;
    if ((act === "post" || act === "attack") && !nameOf(state.account)) {
      return openNameModal(() => handle(act, id, btn));
    }
    if (act === "post" && !isTrainer() && myActive() >= MAX_ACTIVE) return toast(ERRORS.TooManyArmies);
    if (act === "post" && state.postsLeft <= 0 && !isTrainer()) return toast(ERRORS.DailyLimit);
    if (act === "post") return openBuilder({ mode: "post" });
    if (act === "attack") return openBuilder({ mode: "attack", armyId: id });
    if (act === "resolve") return await resolveFlow(id);
    if (act === "retire") {
      if (!confirm("Retire this army? It will be removed from the arena for good and can no longer be attacked. Past battles stay in the war log.")) return;
      btn.disabled = true;
      await (await send("retireArmy", id)).wait();
      toast("Army retired · removed from the arena.");
      await loadAll();
      // The RPC can lag a block behind: make sure the retired card disappears right away.
      const gone = state.armies[id];
      if (gone) gone.active = false;
      return render();
    }
    if (act === "reveal") return await revealMine(id, btn);
    if (act === "report") return await readReport(id, btn);
  } catch (e) {
    toast(friendlyError(e));
    btn.disabled = false;
  }
}

async function readReport(battleId: number, btn: HTMLButtonElement) {
  btn.disabled = true;
  btn.textContent = "Sign in wallet…";
  const b = state.battles.find((x) => x.id === battleId)!;
  const c = readContract();
  const troopHandles: string[] = [...(await c.getTroops(b.armyId))];
  const values = await userDecrypt(CONTRACT_ADDRESS, state.signer!, [...troopHandles, b.reportHandle]);
  const troops = values.slice(0, 5).map((v) => Number(v));
  const mask = Number(values[5]);
  const status = FRONTS.map((_, i) => ((mask >> i) & 1 ? "fell" : "held")) as ("held" | "fell")[];
  const fell = status.filter((x) => x === "fell");
  const box = document.getElementById(`report-${battleId}`)!;
  box.innerHTML = `
    ${battleMap({ id: `rep-${battleId}`, troops, status, highGround: b.resolved ? b.highGround : null, className: "report-map" })}
    <p class="muted" style="font-size:12px">${
      mask & 32 ? "" : "⚠ The attacker's army did not total 100 — it lost automatically. "
    }The attacker out-numbered you on ${fell.length} front${fell.length === 1 ? "" : "s"}${
      fell.length ? ": " + status.map((s, i) => (s === "fell" ? FRONTS[i] : "")).filter(Boolean).join(", ") : ""
    }. Ties go to you. Nobody else can see this report.</p>`;
  btn.textContent = "Decrypted for you";
}

async function revealMine(id: number, btn: HTMLButtonElement) {
  btn.disabled = true;
  btn.textContent = "Sign in wallet…";
  const c = readContract();
  const handles: string[] = [...(await c.getTroops(id))];
  const validity: string = await c.getValidity(id);
  const values = await userDecrypt(CONTRACT_ADDRESS, state.signer!, [...handles, validity]);
  const troops = values.slice(0, 5).map((v) => Number(v));
  const valid = Boolean(values[5]);
  const box = document.getElementById(`reveal-${id}`)!;
  box.innerHTML = `
    ${battleMap({ id: `mine-${id}`, troops })}
    <p class="muted" style="font-size:12px">${valid ? "Valid army (totals 100). Visible only to you." : "⚠ This army does not total 100 and will lose every battle."}</p>`;
  btn.textContent = "Decrypted for you";
}

// ---------------------------------------------------------------------------
// Army builder modal
// ---------------------------------------------------------------------------

type BuilderOpts = { mode: "post" } | { mode: "attack"; armyId: number };

function openBuilder(opts: BuilderOpts) {
  let troops = [20, 20, 20, 20, 20];
  let selected: number | null = null;
  let armyName = "";
  const target = opts.mode === "attack" ? state.armies[opts.armyId] : null;
  const canTrain = !target && isTrainer();
  let asBot = canTrain && state.postsLeft <= 0;

  const backdrop = document.createElement("div");
  backdrop.className = "backdrop";
  document.body.appendChild(backdrop);
  const close = () => backdrop.remove();
  const sum = () => troops.reduce((a, b) => a + b, 0);

  const mapHtml = () =>
    battleMap({
      id: "builder",
      troops,
      selected,
      interactive: true,
      fog: [false, false, false, false, false],
      className: "builder-map",
    });

  // Update numbers, totals and the map without rebuilding the sliders (keeps dragging smooth).
  const refresh = () => {
    const total = sum();
    backdrop.querySelector<HTMLElement>("#alloc")!.textContent = String(total);
    const rem = backdrop.querySelector<HTMLElement>("#remain")!;
    rem.textContent = String(TOTAL - total);
    rem.className = total === TOTAL ? "ok" : "bad";
    backdrop.querySelector<HTMLElement>(".alloc-bar i")!.style.width = `${Math.min(100, total)}%`;
    backdrop.querySelector<HTMLElement>(".alloc-bar")!.classList.toggle("over", total > TOTAL);
    troops.forEach((t, i) => {
      const n = backdrop.querySelector<HTMLInputElement>(`[data-num="${i}"]`)!;
      if (document.activeElement !== n) n.value = String(t);
      backdrop.querySelector<HTMLInputElement>(`[data-range="${i}"]`)!.value = String(t);
      backdrop.querySelector(`[data-row="${i}"]`)!.classList.toggle("sel", selected === i);
    });
    backdrop.querySelector<HTMLButtonElement>("[data-go]")!.disabled = total !== TOTAL;
    backdrop.querySelector<HTMLElement>("#bmap")!.innerHTML = mapHtml();
    bindMap();
  };

  const bindMap = () =>
    backdrop.querySelectorAll<SVGGElement>("[data-region]").forEach((g) =>
      g.addEventListener("click", () => {
        selected = Number(g.dataset.region);
        play("click");
        refresh();
        backdrop.querySelector<HTMLInputElement>(`[data-range="${selected}"]`)?.focus();
      }),
    );

  backdrop.innerHTML = `
  <div class="modal deploy">
    <button class="close-x" data-close aria-label="Close">✕</button>
    <div class="kicker">${icon("radar", 14)} Tactical deployment</div>
    <h2 class="deploy-title">${target ? `Attack: ${esc(target.name)}` : "Deploy your troops"}</h2>
    <p class="muted small">${
      target
        ? target.training
          ? `Commander ${TRAINER_NAME} · BOT. Win 4 of 6 points — one random front is the High Ground and counts double. Ties go to the defender.`
          : `Commander ${displayName(target.owner)} · streak ${target.streak}. Win 4 of 6 points — one random front is the High Ground and counts double. Ties go to the defender.`
        : `Your army waits in the arena and fights anyone who attacks it, even while you're offline. <span class="posts-left">${state.postsLeft} of 3 defenses left today · ${myActive()} / ${MAX_ACTIVE} active armies</span>`
    }</p>
    ${
      target?.training
        ? `<div class="bot-note">${icon("shield", 14)}<span><b>Training army · BOT.</b> This is a practice battle: you earn no points and lose none, your stats and medals don't change, and you can attack this bot as often as you like. The battle is still fought fully encrypted.</span></div>`
        : ""
    }
    ${
      canTrain
        ? `<label class="bot-toggle"><input type="checkbox" id="as-bot" ${asBot ? "checked" : ""}/><span><b>Training army (BOT)</b> — visible only to you as the trainer. Battles against it give no points, players can retry it freely, and it doesn't use your daily limit.</span></label>`
        : ""
    }
    <div class="deploy-body">
      <div id="bmap" class="deploy-map"></div>
      <div class="deploy-panel">
        ${
          target
            ? ""
            : `<label class="field"><span class="lbl">Army name · public</span><input id="army-name" maxlength="24" placeholder="e.g. Iron Wall" /></label>`
        }
        <div class="alloc">
          <div><span class="lbl">Troops allocated</span><b><span id="alloc">100</span> / ${TOTAL}</b></div>
          <div><span class="lbl">Remaining</span><b id="remain" class="ok">0</b></div>
        </div>
        <div class="alloc-bar"><i></i></div>
        <div class="front-rows">
          ${FRONTS.map(
            (f, i) => `
            <div class="front-row" data-row="${i}">
              <span class="fr-name">${f.toUpperCase()}</span>
              <input type="range" min="0" max="100" step="1" value="${troops[i]}" data-range="${i}" aria-label="${f} troops" />
              <input type="number" min="0" max="100" value="${troops[i]}" data-num="${i}" aria-label="${f} troops" />
            </div>`,
          ).join("")}
        </div>
        <div class="presets">
          <button class="btn small ghost" data-preset="even">Equal distribution</button>
          <button class="btn small ghost" data-preset="random">Random</button>
          <button class="btn small ghost" data-preset="flank">Flank</button>
          <button class="btn small ghost" data-preset="fill">Fill the rest</button>
        </div>
      </div>
    </div>
    <div class="deploy-foot">
      <span class="muted small">${icon("lock", 13)} Your strategy never leaves the fog.</span>
      <div class="modal-actions" style="margin:0">
        <button class="btn ghost" data-cancel>Cancel</button>
        <button class="btn ${target ? "red" : "gold"}" data-go>${target ? `${icon("sword", 16)} Encrypt & attack` : `${icon("shield", 16)} Encrypt & deploy`}</button>
      </div>
    </div>
  </div>`;

  backdrop.querySelector<HTMLInputElement>("#as-bot")?.addEventListener("change", (e) => (asBot = (e.target as HTMLInputElement).checked));
  const nameInput = backdrop.querySelector<HTMLInputElement>("#army-name");
  nameInput?.addEventListener("input", () => (armyName = nameInput.value));
  backdrop.querySelectorAll<HTMLInputElement>("[data-range]").forEach((r) =>
    r.addEventListener("input", () => {
      const i = Number(r.dataset.range);
      troops[i] = Number(r.value);
      selected = i;
      refresh();
    }),
  );
  backdrop.querySelectorAll<HTMLInputElement>("[data-num]").forEach((n) =>
    n.addEventListener("input", () => {
      const i = Number(n.dataset.num);
      troops[i] = Math.max(0, Math.min(100, Math.floor(Number(n.value) || 0)));
      selected = i;
      refresh();
    }),
  );
  backdrop.querySelectorAll<HTMLButtonElement>("[data-preset]").forEach((b) =>
    b.addEventListener("click", () => {
      const p = b.dataset.preset;
      if (p === "even") troops = [20, 20, 20, 20, 20];
      if (p === "flank") troops = [35, 5, 5, 20, 35];
      if (p === "random") troops = randomArmy();
      if (p === "fill") {
        const rest = TOTAL - sum();
        const i = selected ?? troops.indexOf(Math.min(...troops));
        troops[i] = Math.max(0, Math.min(100, troops[i] + rest));
      }
      play("click");
      refresh();
    }),
  );
  backdrop.querySelector("[data-close]")!.addEventListener("click", close);
  backdrop.querySelector("[data-cancel]")!.addEventListener("click", close);
  backdrop.querySelector("[data-go]")!.addEventListener("click", () => {
    const name = armyName.trim();
    if (!target && (name.length < 1 || name.length > 24)) {
      toast("Give your army a name (1–24 characters).");
      nameInput?.focus();
      return;
    }
    play("encrypt");
    if (PREVIEW) return toast("Design preview: encryption and transactions are off.");
    if (target) attackFlow(backdrop, target, troops);
    else if (!asBot && myActive() >= MAX_ACTIVE) toast(ERRORS.TooManyArmies);
    else if (!asBot && state.postsLeft <= 0) toast(ERRORS.DailyLimit);
    else postFlow(backdrop, name, troops, asBot);
  });
  refresh();
}

function randomArmy() {
  const cuts = Array.from({ length: 4 }, () => Math.floor(Math.random() * (TOTAL + 1))).sort((a, b) => a - b);
  return [cuts[0], cuts[1] - cuts[0], cuts[2] - cuts[1], cuts[3] - cuts[2], TOTAL - cuts[3]];
}

function progress(backdrop: HTMLElement, title: string, steps: string[]) {
  let current = 0;
  const draw = (error?: string) => {
    backdrop.innerHTML = `
    <div class="modal">
      <h2>${title}</h2>
      <ul class="steps-log">
        ${steps.map((s, i) => `<li class="${i < current ? "done" : i === current ? "now" : ""}">${s}</li>`).join("")}
      </ul>
      ${error ? `<div class="error ${error.startsWith("Temporary ceasefire") ? "ceasefire" : ""}">${esc(error)}</div><div class="modal-actions"><button class="btn ghost" data-close>Close</button></div>` : ""}
    </div>`;
    backdrop.querySelector("[data-close]")?.addEventListener("click", () => backdrop.remove());
  };
  draw();
  return {
    next: () => {
      current++;
      draw();
    },
    fail: (e: unknown) => draw(friendlyError(e)),
  };
}

async function postFlow(backdrop: HTMLElement, name: string, troops: number[], asBot = false) {
  const p = progress(backdrop, asBot ? "Posting a training bot" : "Posting your defense", [
    "Encrypting your army in this browser",
    "Confirm the transaction in your wallet",
    "Waiting for Sepolia to include it",
  ]);
  try {
    await ensureSepolia();
    const { handles, proof } = await encryptArmy(CONTRACT_ADDRESS, state.account, troops);
    p.next();
    const tx = asBot ? await send("postTrainingArmy", name, handles, proof) : await send("postArmy", name, handles, proof);
    p.next();
    await tx.wait();
    backdrop.remove();
    await loadAll();
    state.tab = "mine";
    render();
    const left = state.postsLeft;
    if (asBot) return toast("Training bot posted · it gives no points and can be attacked freely");
    toast(
      left > 0
        ? `Defense posted · you can post ${left} more ${left === 1 ? "army" : "armies"} today`
        : "Defense posted · that was your last one for today (resets 00:00 UTC)",
    );
  } catch (e) {
    p.fail(e);
  }
}

async function attackFlow(backdrop: HTMLElement, target: ArmyView, troops: number[]) {
  const p = progress(backdrop, `Attacking “${esc(target.name)}”`, [
    "Encrypting your army in this browser",
    "Confirm the attack in your wallet",
    "Battle computed on encrypted data",
    "Asking Zama's KMS for the verdict (only winner + high ground)",
    "Confirm publishing the verdict in your wallet",
  ]);
  let battleId = -1; // set once the battle exists on-chain
  try {
    await ensureSepolia();
    const { handles, proof } = await encryptArmy(CONTRACT_ADDRESS, state.account, troops);
    p.next();
    const c = writeContract();
    const tx = await send("attack", target.id, handles, proof);
    p.next();
    const receipt = await tx.wait();
    const log = receipt.logs
      .map((l: any) => {
        try {
          return c.interface.parseLog(l);
        } catch {
          return null;
        }
      })
      .find((l: any) => l?.name === "BattleStarted");
    battleId = Number(log.args.battleId);
    saveAttackTroops(battleId, troops);
    p.next();
    const verdict = await decryptWithRetry(battleId);
    p.next();
    await (await send("resolveBattle", battleId, verdict.abiEncodedClearValues, verdict.decryptionProof)).wait();
    await loadAll();
    showVerdict(backdrop, battleId);
  } catch (e) {
    if (battleId >= 0) {
      // The battle itself happened; only fetching or publishing the verdict hiccuped.
      if (friendlyError(e) === ERRORS.AlreadyResolved) {
        await loadAll().catch(() => {});
        return showVerdict(backdrop, battleId);
      }
      p.fail(new Error(CEASEFIRE));
    } else p.fail(e);
    loadAll().then(render).catch(() => {});
  }
}

const CEASEFIRE =
  "Temporary ceasefire. Your attack was fought on-chain and its result is sealed, but the verdict couldn't be fetched just now. " +
  "Open the War Log and press “Reveal verdict” on this battle to see the final outcome — nothing is lost.";

async function decryptWithRetry(battleId: number) {
  let b: any = null;
  let lastErr: unknown;
  // Nodes can lag a block behind (the battle may look "unknown" for a moment), and the
  // coprocessors need a few seconds to finish the FHE computation: retry both.
  for (let i = 0; i < 30; i++) {
    try {
      if (!b) {
        try {
          b = await readContract().getBattle(battleId);
        } catch {
          b = await new Contract(CONTRACT_ADDRESS, artifact.abi, readProvider).getBattle(battleId);
        }
      }
      return await publicDecryptBattle([b.attackerWon, b.highGround]);
    } catch (e) {
      lastErr = e;
      await sleep(4000);
    }
  }
  throw lastErr;
}

async function resolveFlow(battleId: number) {
  const backdrop = document.createElement("div");
  backdrop.className = "backdrop";
  document.body.appendChild(backdrop);
  const p = progress(backdrop, `Revealing battle #${battleId}`, [
    "Asking Zama's KMS for the verdict",
    "Confirm publishing the verdict in your wallet",
  ]);
  try {
    // Someone (maybe you, a moment ago) may already have published it.
    if ((await readContract().getBattle(battleId)).resolved) {
      await loadAll();
      return showVerdict(backdrop, battleId);
    }
    const verdict = await decryptWithRetry(battleId);
    p.next();
    await (await send("resolveBattle", battleId, verdict.abiEncodedClearValues, verdict.decryptionProof)).wait();
    await loadAll();
    showVerdict(backdrop, battleId);
  } catch (e) {
    if (friendlyError(e) === ERRORS.AlreadyResolved) {
      await loadAll();
      return showVerdict(backdrop, battleId);
    }
    p.fail(e);
  }
}

/** Rising embers for the battle window (pure CSS animation, positions randomised per open). */
function sparks(n: number) {
  let out = "";
  for (let i = 0; i < n; i++) {
    const left = Math.random() * 100;
    const warm = left < 55 || Math.random() < 0.5;
    out += `<i class="spark ${warm ? "warm" : "cold"}" style="left:${left.toFixed(1)}%;--d:${(6 + Math.random() * 7).toFixed(1)}s;--delay:${(-Math.random() * 12).toFixed(1)}s;--x:${(Math.random() * 80 - 40).toFixed(0)}px;--s:${(1.5 + Math.random() * 2.5).toFixed(1)}px"></i>`;
  }
  return out;
}

/** One line of the live operation-status panel: dims until `start`, ticks green at `done`. */
function opRow(start: number, done: number, label: string, value: string) {
  return `<div class="op-row" style="--s:${start}ms;--d:${done}ms"><i class="op-dot"></i><span class="op-label">${label}</span><span class="op-val">${value}</span></div>`;
}

function showVerdict(backdrop: HTMLElement, battleId: number) {
  const b = state.battles.find((x) => x.id === battleId)!;
  const mine = loadAttackTroops(battleId);
  const iAmAttacker = same(b.attacker, state.account);
  const army = state.armies[b.armyId];
  const iDefend = same(army?.owner ?? "", state.account);
  const youAre = iAmAttacker || iDefend;
  const iWon = iAmAttacker ? b.attackerWon : !b.attackerWon;
  const showMine = !!(mine && iAmAttacker);

  // Four phases: engagement → five clashes in the fog → High Ground → verdict.
  const ENGAGE_END = 1300;
  const START = ENGAGE_END + 200;
  const RESOLVED_AT = START + FRONTS.length * CLASH_STEP_MS;
  const HG_AT = RESOLVED_AT;
  const VERDICT_AT = HG_AT + 1100;
  const verdictText = youAre ? (iWon ? "Victory" : "Defeat") : b.attackerWon ? "Attacker wins" : "Defense holds";
  const verdictClass = youAre ? (iWon ? "win" : "loss") : "neutral";
  const atkSeed = `atk:${b.attacker}`;
  const defSeed = `${army?.id}:${army?.owner}`;
  const winnerEmblem = b.attackerWon ? emblem(atkSeed, 96) : emblem(defSeed, 96);
  const winnerName = b.attackerWon ? displayName(b.attacker) : esc(army?.name ?? "");

  const captions = [
    [200, "Armies encrypted"],
    [RESOLVED_AT - 1000, "Battle resolved"],
    [HG_AT + 450, `High Ground: ${FRONTS[b.highGround]} · 2×`],
  ];

  backdrop.innerHTML = `
  <div class="modal wide verdict-modal">
    <div class="vm-bg" aria-hidden="true" style="background-image:url(${battleBg})"></div>
    <div class="vm-fx" aria-hidden="true">
      <div class="vm-fog f1"></div><div class="vm-fog f2"></div>
      ${sparks(22)}
    </div>
    <div class="vm-scroll">
    <button class="close-x" data-close aria-label="Close">✕</button>
    <div class="engage">
      <div class="side atk">
        ${emblem(atkSeed, 64)}
        <div><span class="lbl">Attacker</span><b>${displayName(b.attacker)}</b></div>
      </div>
      <div class="vs">VS</div>
      <div class="side def">
        <div><span class="lbl">Defense</span><b>${esc(army?.name ?? "")}</b><small>${displayName(army?.owner ?? "")}</small></div>
        ${emblem(defSeed, 64)}
      </div>
    </div>
    <div class="captions">
      ${captions.map(([t, c]) => `<span style="animation-delay:${t}ms">${c}</span>`).join("")}
    </div>
    <div class="duel">
      <figure>
        ${battleMap({
          id: `v-atk-${battleId}`,
          troops: showMine ? mine : null,
          fog: showMine ? [false, false, false, false, false] : [true, true, true, true, true],
          highGround: b.highGround,
          clashFrom: START,
          compact: true,
        })}
        <figcaption>${showMine ? `Your attack <span class="muted">(kept only in this browser)</span>` : "Attacker · encrypted"}</figcaption>
      </figure>
      <figure>
        ${battleMap({ id: `v-def-${battleId}`, fog: [true, true, true, true, true], highGround: b.highGround, clashFrom: START, compact: true })}
        <figcaption>${esc(army?.name ?? "")} · encrypted forever</figcaption>
      </figure>
    </div>
    <div class="outcome">
      <div class="op-status" style="--end:${VERDICT_AT}ms">
        <div class="op-head"><span class="kicker">${icon("radar", 13)} Operation status</span><span class="op-bar"><i></i></span></div>
        ${opRow(0, ENGAGE_END, "Armies encrypted", `<span>2 × euint8[5]</span>`)}
        ${opRow(
          START,
          RESOLVED_AT,
          "Fronts engaged",
          FRONTS.map((f, i) => `<span class="tick" style="animation-delay:${START + i * CLASH_STEP_MS}ms">${i + 1}/5 · ${f}</span>`).join(""),
        )}
        ${opRow(HG_AT - 300, HG_AT + 200, "High Ground drawn on-chain", `<span class="tick" style="animation-delay:${HG_AT}ms">${FRONTS[b.highGround]} · 2×</span>`)}
        ${opRow(HG_AT + 300, VERDICT_AT - 100, "Verdict decrypted by Zama KMS", `<span class="tick" style="animation-delay:${VERDICT_AT - 100}ms">signatures ✓</span>`)}
      </div>
      <div class="verdict-screen ${verdictClass}" style="animation-delay:${VERDICT_AT}ms">
        <div class="vs-emblem">${winnerEmblem}</div>
        <div class="vs-text">
          <h2 class="verdict-word">${verdictText}</h2>
          <div class="verdict-who">${b.attackerWon ? "The defense was broken by" : "The line was held by"} <b>${winnerName}</b></div>
          <div class="verified">${icon("check", 13)} Verdict verified · troop data remains encrypted</div>
          ${army?.training ? `<div class="bot-line"><span class="tag bot">BOT</span> Training battle · no points won or lost</div>` : ""}
          ${iDefend ? `<div class="muted small">Your private war report is in “My armies”.</div>` : ""}
        </div>
      </div>
    </div>
    <div class="vm-foot">
    <details class="uth">
      <summary>${icon("search", 15)} Under the hood <span class="muted">— how this verdict was produced</span></summary>
      <div class="uth-body">
        <table class="uth-table">
          <thead><tr><th>Value</th><th>On-chain handle</th><th>Decrypted by Zama's KMS</th></tr></thead>
          <tbody>
            <tr><td>Attacker won?</td><td class="mono cipher" title="${b.attackerWonHandle}">${shortHandle(b.attackerWonHandle)}</td><td class="clear">${b.attackerWon}</td></tr>
            <tr><td>High Ground</td><td class="mono cipher" title="${b.highGroundHandle}">${shortHandle(b.highGroundHandle)}</td><td class="clear">${b.highGround} (${FRONTS[b.highGround]})</td></tr>
            <tr><td>Defender's war report</td><td class="mono cipher" title="${b.reportHandle}">${shortHandle(b.reportHandle)}</td><td>${icon("lock", 12)} defender only</td></tr>
          </tbody>
        </table>
        <p class="muted small">The attack transaction ran the whole battle on ciphertexts — look for the events from Zama's coprocessor. The verdict transaction carried the KMS signatures, checked on-chain by <code>FHE.checkSignatures</code>.</p>
        <p>${txLink(state.txs.attack.get(battleId), "Attack transaction")} ${txLink(state.txs.verdict.get(battleId), "Verdict transaction")} ${addrLink(ZAMA_COPROCESSOR, "Zama coprocessor")}</p>
      </div>
    </details>
    <div class="modal-actions">
      <button class="btn ghost" data-replay>Replay</button>
      <button class="btn gold" data-close2>Back to the arena</button>
    </div>
    </div>
    </div>
  </div>`;

  FRONTS.forEach((_, i) => play("clash", START + i * CLASH_STEP_MS));
  play("highground", HG_AT);
  play(youAre ? (iWon ? "win" : "lose") : "win", VERDICT_AT);

  const done = () => {
    backdrop.remove();
    state.tab = "battles";
    render();
  };
  backdrop.querySelector("[data-close]")!.addEventListener("click", done);
  backdrop.querySelector("[data-close2]")!.addEventListener("click", done);
  backdrop.querySelector("[data-replay]")!.addEventListener("click", () => showVerdict(backdrop, battleId));
  // Clicking outside the window closes it too.
  backdrop.onclick = (e) => {
    if (e.target === backdrop) done();
  };
}

// ---------------------------------------------------------------------------
// One-click deploy screen (only while CONTRACT_ADDRESS is empty)
// ---------------------------------------------------------------------------

function renderDeploy() {
  const deployed = localStorage.getItem("fof6:deployed") ?? "";
  app.innerHTML = `
  <div class="wrap">
    ${header()}
    <div class="card" style="max-width:640px;margin:40px auto">
      <h2 style="margin-top:0">Deploy Fog of FHE to Sepolia</h2>
      <p class="muted">This publishes the game contract from your connected wallet. You only need to do this once.</p>
      ${
        deployed
          ? `<p>Deployed at:</p><p class="mono" style="font-family:var(--mono);word-break:break-all;color:var(--green)">${deployed}</p>
             <p><a href="${EXPLORER}/address/${deployed}" target="_blank" rel="noopener">View on Etherscan</a></p>
             <p class="muted">Copy this address into <code>config.ts</code> so every visitor sees the same arena.</p>
             <button class="btn" onclick="location.reload()">Open the arena</button>`
          : ""
      }
      <div class="modal-actions" style="justify-content:flex-start">
        ${
          state.account
            ? `<button class="btn" id="deploy">${deployed ? "Deploy again" : "Deploy contract"}</button>`
            : `<button class="btn" data-act="connect">Connect wallet</button>`
        }
      </div>
      <div id="deploy-status" class="muted" style="margin-top:12px"></div>
    </div>
  </div>`;
  app.querySelectorAll('[data-act="connect"]').forEach((b) => b.addEventListener("click", () => connect().catch((e) => toast(friendlyError(e)))));
  app.querySelector("#deploy")?.addEventListener("click", async (ev) => {
    const btn = ev.currentTarget as HTMLButtonElement;
    const status = document.getElementById("deploy-status")!;
    btn.disabled = true;
    try {
      status.textContent = "Confirm the deployment in your wallet…";
      const factory = new ContractFactory(artifact.abi, artifact.bytecode, state.signer!);
      const contract = await factory.deploy();
      status.textContent = "Waiting for Sepolia to include it…";
      await contract.waitForDeployment();
      localStorage.setItem("fof6:deployed", await contract.getAddress());
      renderDeploy();
    } catch (e) {
      status.textContent = friendlyError(e);
      btn.disabled = false;
    }
  });
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

// Very gentle parallax on the hero: the photo and fog drift a few pixels with the pointer and scroll.
(() => {
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  let mx = 0, my = 0, raf = 0;
  const apply = () => {
    raf = 0;
    const bg = document.querySelector<HTMLElement>(".hero-bg");
    const fogEl = document.querySelector<HTMLElement>(".hero-fog");
    if (!bg) return;
    const sy = Math.min(window.scrollY, 600);
    bg.style.transform = `translate3d(${mx * -8}px, ${my * -5 + sy * 0.08}px, 0)`;
    if (fogEl) fogEl.style.transform = `translate3d(${mx * -16}px, ${my * -8 + sy * 0.04}px, 0)`;
  };
  const queue = () => { if (!raf) raf = requestAnimationFrame(apply); };
  window.addEventListener("pointermove", (e) => {
    mx = e.clientX / window.innerWidth - 0.5;
    my = e.clientY / window.innerHeight - 0.5;
    queue();
  }, { passive: true });
  window.addEventListener("scroll", queue, { passive: true });
})();

if (PREVIEW) {
  import("./preview").then(({ loadPreview }) => {
    loadPreview(state);
    render();
    const ribbon = document.createElement("div");
    ribbon.className = "preview-ribbon";
    ribbon.textContent = "Design preview · sample data · wallet off";
    document.body.appendChild(ribbon);
  });
} else render();
if (CONTRACT_ADDRESS && !PREVIEW) {
  loadAll()
    .then(render)
    .then(() => loadTxHashes().then(render).catch(() => {}))
    .catch((e) => {
      state.loading = false;
      render();
      toast("Could not load the arena: " + friendlyError(e));
    });
}
function wasDisconnected() {
  try {
    return localStorage.getItem("fof:disconnected") === "1";
  } catch {
    return false;
  }
}
if (ethereum && !wasDisconnected() && !PREVIEW) {
  ethereum
    .request({ method: "eth_accounts" })
    .then((accs: string[]) => (accs.length ? connect() : null))
    .catch(() => {});
}
