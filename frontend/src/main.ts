import "./style.css";
import { BrowserProvider, Contract, ContractFactory, JsonRpcProvider, getAddress, type Signer } from "ethers";
import artifact from "./FogOfFHE.json";
import { CONTRACT_ADDRESS as CONFIG_ADDRESS, EXPLORER, FRONTS, SEPOLIA_CHAIN_ID, SEPOLIA_HEX, TOTAL } from "./config";
import { encryptArmy, publicDecryptBattle, userDecrypt } from "./fhe";
import { battleMap, emblem, rankBadge, rankOf, CLASH_STEP_MS } from "./map";

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

type Tab = "arena" | "mine" | "battles" | "leaderboard";

interface ArmyView {
  id: number;
  owner: string;
  name: string;
  active: boolean;
  defenses: number;
  falls: number;
  streak: number;
  bestStreak: number;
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
  loading: true,
};

const app = document.getElementById("app")!;

// The address in config.ts wins. Before it is filled in, the address deployed
// from this browser's deploy screen is used, so the game can be tried right away.
function storedAddress() {
  try {
    return localStorage.getItem("fof2:deployed") ?? "";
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
const who = (a: string) =>
  `<span class="who">${rankBadge(pointsOf(a), 18)}<span class="mono">${short(a)}</span>${same(a, state.account) ? ` <b class="you">you</b>` : ""}</span>`;
function ago(ts: number) {
  const d = Math.max(0, Date.now() / 1000 - ts);
  if (d < 60) return "just now";
  if (d < 3600) return `${Math.floor(d / 60)}m ago`;
  if (d < 86400) return `${Math.floor(d / 3600)}h ago`;
  return `${Math.floor(d / 86400)}d ago`;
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

function toast(msg: string) {
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

const ERRORS: Record<string, string> = {
  NameLength: "The army name must be 1–24 characters.",
  UnknownArmy: "That army does not exist.",
  ArmyInactive: "That army has been retired.",
  OwnArmy: "You cannot attack your own army.",
  AlreadyAttacked: "You have already attacked this army. Each player gets one shot per army.",
  NotOwner: "Only the owner can do that.",
  AlreadyResolved: "This battle already has a verdict.",
};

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
}

async function ensureSepolia() {
  const chainId = await ethereum.request({ method: "eth_chainId" });
  if (chainId === SEPOLIA_HEX) return;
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

  state.armies = armies;
  state.battles = battles.reverse();
  state.players = players;
  state.attacked = new Set(
    battles.filter((b) => same(b.attacker, state.account)).map((b) => b.armyId),
  );
  state.loading = false;
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

function render() {
  if (!CONTRACT_ADDRESS) return renderDeploy();

  app.innerHTML = `
  <div class="wrap">
    ${header()}
    <section class="hero">
      <div>
        <h2>Every army is <em>secret</em>.<br/>Only the winner is revealed.</h2>
        <p>Split 100 troops across 5 fronts. Your split is encrypted in your browser and stays encrypted on-chain forever —
        the contract fights battles on ciphertexts with Zama's FHE. Post a defense, or attack someone else's while they sleep.</p>
        <p class="muted">Win a front by having strictly more troops. One random front is the <b style="color:var(--brass)">High Ground</b> and counts double. 4 of 6 points wins; ties go to the defender.</p>
      </div>
      <div class="hero-map">${battleMap({ id: "hero", fog: [true, true, true, true, true], className: "hero" })}
        <div class="hero-caption">Five fronts. Every army under the fog. <b>Only the winner comes out.</b></div>
      </div>
    </section>
    <nav class="tabs">
      ${tabBtn("arena", `Arena (${state.armies.filter((a) => a.active).length})`)}
      ${tabBtn("mine", "My armies")}
      ${tabBtn("battles", `Battles (${state.battles.length})`)}
      ${tabBtn("leaderboard", "Leaderboard")}
    </nav>
    <main id="view">${state.loading ? `<div class="empty">Loading the arena…</div>` : view()}</main>
    ${secretTable()}
    ${howItWorks()}
    <footer>
      <span>Built on the <a href="https://www.zama.org" target="_blank" rel="noopener">Zama Protocol</a> · Sepolia testnet</span>
      <span>Contract <a href="${EXPLORER}/address/${CONTRACT_ADDRESS}" target="_blank" rel="noopener">${short(CONTRACT_ADDRESS)}</a></span>
    </footer>
  </div>`;
  bind();
}

function header() {
  return `
  <header class="top">
    <div class="brand"><h1>Fog of <span>FHE</span></h1><small>confidential arena</small></div>
    ${
      state.account
        ? `<div class="wallet">
            <button class="pill wallet-btn" data-wallet>${rankBadge(pointsOf(state.account), 18)} ${rankOf(pointsOf(state.account)).name} · ${short(state.account)} ▾</button>
            <div class="wallet-menu" hidden>
              <button data-wmenu="copy">Copy address</button>
              <a href="${EXPLORER}/address/${state.account}" target="_blank" rel="noopener">View on Etherscan ↗</a>
              <button data-wmenu="disconnect" class="danger">Disconnect</button>
            </div>
          </div>`
        : `<button class="btn" data-act="connect">Connect wallet</button>`
    }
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
    case "leaderboard":
      return leaderboardView();
  }
}

function lockedFronts() {
  return `<div class="locked-fronts">${FRONTS.map((f) => `<span title="${f}: encrypted"><i>${f[0]}</i>🔒</span>`).join("")}</div>`;
}

function armyCard(a: ArmyView, mine: boolean) {
  const attacked = state.attacked.has(a.id);
  let action = "";
  if (mine) {
    action = `<button class="btn small ghost" data-act="reveal" data-id="${a.id}">Show my troops</button>
      ${a.active ? `<button class="btn small ghost" data-act="retire" data-id="${a.id}">Retire</button>` : ""}`;
  } else if (!a.active) {
    action = `<span class="muted">Retired</span>`;
  } else if (attacked) {
    action = `<button class="btn small" disabled>Already attacked</button>`;
  } else {
    action = `<button class="btn small" data-act="attack" data-id="${a.id}">Attack</button>`;
  }
  return `
  <div class="card">
    <div class="card-head">
      ${emblem(`${a.id}:${a.owner}`)}
      <div>
        <h3>${esc(a.name)}${mine ? `<span class="tag mine">yours</span>` : ""}${!a.active ? `<span class="tag dead">retired</span>` : ""}</h3>
        <div class="owner">#${a.id} · ${short(a.owner)}</div>
      </div>
      ${a.streak >= 3 ? `<div class="fire" title="Unbeaten streak">🔥${a.streak}</div>` : ""}
    </div>
    ${lockedFronts()}
    <div class="stats">
      <div><b>${a.streak}</b>streak</div>
      <div><b>${a.defenses}</b>held</div>
      <div><b>${a.falls}</b>fell</div>
      <div><b>${a.bestStreak}</b>best</div>
    </div>
    <div class="actions">${action}</div>
    <div class="reveal" id="reveal-${a.id}"></div>
    ${mine ? warReports(a) : ""}
  </div>`;
}

function warReports(a: ArmyView) {
  const list = state.battles.filter((b) => b.armyId === a.id);
  if (!list.length) return `<div class="reports muted">No attacks yet.</div>`;
  return `<div class="reports">
    <div class="reports-title">🔐 War reports <span class="muted">— only you can read these</span></div>
    ${list
      .map(
        (b) => `<div class="report-row">
          <span>#${b.id} · ${who(b.attacker)} · ${
            b.resolved ? (b.attackerWon ? `<span class="loss">fell</span>` : `<span class="win">held</span>`) : "in the fog"
          }</span>
          <button class="btn small ghost" data-act="report" data-id="${b.id}">Read</button>
        </div>
        <div id="report-${b.id}"></div>`,
      )
      .join("")}
  </div>`;
}

function arenaView() {
  const list = state.armies.filter((a) => a.active).sort((a, b) => b.streak - a.streak || b.id - a.id);
  return `
  <div class="section-head">
    <h2>Defenses in the arena</h2>
    <button class="btn" data-act="post">+ Post a defense</button>
  </div>
  ${
    list.length
      ? `<div class="grid">${list.map((a) => armyCard(a, same(a.owner, state.account))).join("")}</div>`
      : `<div class="empty">No armies yet. Be the first to post a defense.</div>`
  }
  <p class="muted" style="margin-top:14px;font-size:13px">Breaking an army's streak pays 3 points + 1 per defense in its streak. Every successful defense pays its owner 1 point.</p>`;
}

function mineView() {
  if (!state.account) return `<div class="empty">Connect your wallet to see your armies.</div>`;
  const list = state.armies.filter((a) => same(a.owner, state.account));
  return `
  <div class="section-head">
    <h2>My armies</h2>
    <button class="btn" data-act="post">+ Post a defense</button>
  </div>
  ${
    list.length
      ? `<div class="grid">${list.map((a) => armyCard(a, true)).join("")}</div>
         <p class="muted" style="font-size:13px;margin-top:12px">Only you can decrypt your troops: your wallet signs a request and Zama's KMS re-encrypts the values for your browser alone.</p>`
      : `<div class="empty">You have no armies yet.</div>`
  }`;
}

function battlesView() {
  if (!state.battles.length) return `<div class="empty">No battles yet. The fog is quiet.</div>`;
  const armyName = (id: number) => {
    const a = state.armies[id];
    return a ? `<span class="inline-emblem">${emblem(`${a.id}:${a.owner}`, 22)}<b>${esc(a.name)}</b></span>` : `#${id}`;
  };
  return `
  <div class="war-log">
    ${state.battles
      .map((b) => {
        const army = state.armies[b.armyId];
        const iDefend = army && same(army.owner, state.account);
        const outcome = b.resolved
          ? b.attackerWon
            ? `<span class="badge win">⚔ Defense broken</span>`
            : `<span class="badge loss">🛡 Defense held</span>`
          : `<span class="badge fog">🌫 In the fog</span>`;
        return `
        <div class="log-entry ${b.resolved ? (b.attackerWon ? "w" : "l") : "p"}">
          <div class="log-main">
            <div class="log-line">${who(b.attacker)} attacked ${armyName(b.armyId)} ${outcome}</div>
            <div class="log-sub">
              Battle #${b.id} · ${ago(b.createdAt)} ·
              ${b.resolved ? `High Ground: <b class="hgtxt">⛰ ${FRONTS[b.highGround]}</b>` : "verdict not revealed yet"}
              ${iDefend ? ` · <span class="private">🔐 private war report for you in “My armies”</span>` : ""}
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

function leaderboardView() {
  if (!state.players.length) return `<div class="empty">No players yet.</div>`;
  return `
  <div class="card">
  <table>
    <thead><tr><th>#</th><th>Player</th><th>Rank</th><th>Points</th><th>Attacks won</th><th>Attacks lost</th></tr></thead>
    <tbody>
    ${state.players
      .map(
        (p, i) => `<tr>
        <td class="mono rank">${["🥇", "🥈", "🥉"][i] ?? i + 1}</td>
        <td>${who(p.address)}</td>
        <td><span class="rank-name">${rankOf(p.points).name}</span></td>
        <td><b>${p.points}</b></td>
        <td>${p.wins}</td>
        <td>${p.losses}</td>
      </tr>`,
      )
      .join("")}
    </tbody>
  </table>
  </div>
  <p class="muted" style="font-size:13px;margin-top:12px">Ranks: ${["Recruit 0", "Private 1", "Corporal 3", "Sergeant 6", "Lieutenant 10", "Captain 15", "Major 22", "Colonel 30", "General 40"].join(" · ")} points.</p>`;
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
    b.addEventListener("click", () => handle(b.dataset.act!, Number(b.dataset.id), b)),
  );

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
    if (act === "post") return openBuilder({ mode: "post" });
    if (act === "attack") return openBuilder({ mode: "attack", armyId: id });
    if (act === "resolve") return await resolveFlow(id);
    if (act === "retire") {
      if (!confirm("Retire this army? It can no longer be attacked.")) return;
      btn.disabled = true;
      await (await writeContract().retireArmy(id)).wait();
      toast("Army retired.");
      await loadAll();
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
    ${battleMap({ id: `rep-${battleId}`, troops, status, highGround: b.resolved ? b.highGround : null, className: "card-map" })}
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
    ${battleMap({ id: `mine-${id}`, troops, className: "card-map" })}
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
  const target = opts.mode === "attack" ? state.armies[opts.armyId] : null;

  const backdrop = document.createElement("div");
  backdrop.className = "backdrop";
  document.body.appendChild(backdrop);
  const close = () => backdrop.remove();

  const draw = () => {
    const sum = troops.reduce((a, b) => a + b, 0);
    backdrop.innerHTML = `
    <div class="modal">
      <h2>${target ? `Attack “${esc(target.name)}”` : "Post a defense"}</h2>
      <p class="muted" style="margin:0">${
        target
          ? `Their army is encrypted. Streak: <b>${target.streak}</b>. Win 4 of 6 points — one random front counts double, ties go to them.`
          : "Your army waits in the arena and fights anyone who attacks it, even while you're offline."
      }</p>
      ${
        target
          ? ""
          : `<label class="field"><span class="muted">Army name (shown publicly)</span><input id="army-name" maxlength="24" placeholder="e.g. Iron Wall" /></label>`
      }
      ${battleMap({
        id: "builder",
        troops,
        selected,
        interactive: true,
        fog: [false, false, false, false, false],
        className: "builder-map",
      })}
      <p class="muted map-hint">Tap a front on the map to select it · every square = 5 troops</p>
      <div class="builder">
        ${FRONTS.map(
          (f, i) => `
          <div class="front ${selected === i ? "sel" : ""}">
            <div class="name">${f}</div>
            <input type="number" min="0" max="100" value="${troops[i]}" data-front="${i}" />
            <div class="steps"><button data-step="${i}" data-d="-5">−</button><button data-step="${i}" data-d="5">+</button></div>
          </div>`,
        ).join("")}
      </div>
      <div class="budget">
        <span>Troops deployed</span>
        <b class="${sum === TOTAL ? "ok" : "bad"}">${sum} / ${TOTAL}</b>
      </div>
      <div class="presets" style="margin-top:12px">
        <button class="btn small ghost" data-preset="even">Even</button>
        <button class="btn small ghost" data-preset="random">Random</button>
        <button class="btn small ghost" data-preset="flank">Flank</button>
        <button class="btn small ghost" data-preset="fill">Fill the rest</button>
      </div>
      <div class="modal-actions">
        <button class="btn ghost" data-close>Cancel</button>
        <button class="btn ${target ? "red" : ""}" data-go ${sum === TOTAL ? "" : "disabled"}>${
          target ? "Encrypt & attack" : "Encrypt & post"
        }</button>
      </div>
    </div>`;

    const nameInput = backdrop.querySelector<HTMLInputElement>("#army-name");
    const savedName = (backdrop as any)._name ?? "";
    if (nameInput) {
      nameInput.value = savedName;
      nameInput.addEventListener("input", () => ((backdrop as any)._name = nameInput.value));
    }
    backdrop.querySelectorAll<SVGGElement>("[data-region]").forEach((g) =>
      g.addEventListener("click", () => {
        selected = Number(g.dataset.region);
        draw();
        backdrop.querySelector<HTMLInputElement>(`[data-front="${selected}"]`)?.focus();
      }),
    );
    backdrop.querySelectorAll<HTMLInputElement>("[data-front]").forEach((inp) =>
      inp.addEventListener("change", () => {
        const v = Math.max(0, Math.min(100, Math.floor(Number(inp.value) || 0)));
        troops[Number(inp.dataset.front)] = v;
        draw();
      }),
    );
    backdrop.querySelectorAll<HTMLButtonElement>("[data-step]").forEach((b) =>
      b.addEventListener("click", () => {
        const i = Number(b.dataset.step);
        troops[i] = Math.max(0, Math.min(100, troops[i] + Number(b.dataset.d)));
        selected = i;
        draw();
      }),
    );
    backdrop.querySelectorAll<HTMLButtonElement>("[data-preset]").forEach((b) =>
      b.addEventListener("click", () => {
        const p = b.dataset.preset;
        if (p === "even") troops = [20, 20, 20, 20, 20];
        if (p === "flank") troops = [35, 5, 5, 20, 35];
        if (p === "random") troops = randomArmy();
        if (p === "fill") {
          const rest = TOTAL - troops.reduce((a, c) => a + c, 0);
          const i = troops.indexOf(Math.min(...troops));
          troops[i] = Math.max(0, troops[i] + rest);
        }
        draw();
      }),
    );
    backdrop.querySelector("[data-close]")!.addEventListener("click", close);
    backdrop.querySelector("[data-go]")!.addEventListener("click", () => {
      const name = ((backdrop as any)._name ?? "").trim();
      if (!target && (name.length < 1 || name.length > 24)) {
        toast("Give your army a name (1–24 characters).");
        return;
      }
      if (target) attackFlow(backdrop, target, troops);
      else postFlow(backdrop, name, troops);
    });
  };
  draw();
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
      ${error ? `<div class="error">${esc(error)}</div><div class="modal-actions"><button class="btn ghost" data-close>Close</button></div>` : ""}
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

async function postFlow(backdrop: HTMLElement, name: string, troops: number[]) {
  const p = progress(backdrop, "Posting your defense", [
    "Encrypting your army in this browser",
    "Confirm the transaction in your wallet",
    "Waiting for Sepolia to include it",
  ]);
  try {
    const { handles, proof } = await encryptArmy(CONTRACT_ADDRESS, state.account, troops);
    p.next();
    const tx = await writeContract().postArmy(name, handles, proof);
    p.next();
    await tx.wait();
    backdrop.remove();
    toast("Your army is in the arena. Nobody can see its troops.");
    await loadAll();
    state.tab = "mine";
    render();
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
  try {
    const { handles, proof } = await encryptArmy(CONTRACT_ADDRESS, state.account, troops);
    p.next();
    const c = writeContract();
    const tx = await c.attack(target.id, handles, proof);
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
    const battleId = Number(log.args.battleId);
    saveAttackTroops(battleId, troops);
    p.next();
    const verdict = await decryptWithRetry(battleId);
    p.next();
    await (await c.resolveBattle(battleId, verdict.abiEncodedClearValues, verdict.decryptionProof)).wait();
    await loadAll();
    showVerdict(backdrop, battleId);
  } catch (e) {
    p.fail(e);
    loadAll().then(render).catch(() => {});
  }
}

async function decryptWithRetry(battleId: number) {
  const b = await readContract().getBattle(battleId);
  let lastErr: unknown;
  // The coprocessors need a few seconds after the block to finish the FHE computation.
  for (let i = 0; i < 30; i++) {
    try {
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
    await (await writeContract().resolveBattle(battleId, verdict.abiEncodedClearValues, verdict.decryptionProof)).wait();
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

function showVerdict(backdrop: HTMLElement, battleId: number) {
  const b = state.battles.find((x) => x.id === battleId)!;
  const mine = loadAttackTroops(battleId);
  const iAmAttacker = same(b.attacker, state.account);
  const iWon = iAmAttacker ? b.attackerWon : !b.attackerWon;
  const army = state.armies[b.armyId];
  const iDefend = same(army?.owner ?? "", state.account);
  const youAre = iAmAttacker || iDefend;
  const showMine = !!(mine && iAmAttacker);

  // Timeline: five clashes in the fog, then the High Ground, then the stamp.
  const START = 400;
  const HG_AT = START + FRONTS.length * CLASH_STEP_MS;
  const STAMP_AT = HG_AT + 800;
  const verdictText = youAre ? (iWon ? "VICTORY" : "DEFEAT") : b.attackerWon ? "ATTACKER WINS" : "DEFENSE HOLDS";
  const verdictClass = youAre ? (iWon ? "win" : "loss") : b.attackerWon ? "win" : "loss";

  const log = [
    ...FRONTS.map(
      (f, i) =>
        [START + i * CLASH_STEP_MS, `⚔ Clash at <b>${f}</b>${showMine ? ` — you sent <b>${mine![i]}</b>` : ""} … the fog keeps the outcome.`] as const,
    ),
    [HG_AT, `⛰ The High Ground was <b class="hgtxt">${FRONTS[b.highGround]}</b> — it counted double.`] as const,
    [
      STAMP_AT,
      `🏁 ${b.attackerWon ? "The attacker scored 4+ of 6 points and broke the defense." : "The defense held: the attacker scored under 4 of 6 points."}${
        iDefend ? " Read your private war report in “My armies”." : ""
      }`,
    ] as const,
  ];

  backdrop.innerHTML = `
  <div class="modal wide">
    <div class="verdict">
      <div class="muted">Battle #${battleId} · ${who(b.attacker)} vs “${esc(army?.name ?? "")}”</div>
      <div class="stamp-slot"><h2 class="stamp ${verdictClass}" style="animation-delay:${STAMP_AT}ms">${verdictText}</h2></div>
    </div>
    <div class="duel">
      <figure>
        ${battleMap({
          id: `v-atk-${battleId}`,
          troops: showMine ? mine : null,
          fog: showMine ? [false, false, false, false, false] : [true, true, true, true, true],
          highGround: b.highGround,
          clashFrom: START,
        })}
        <figcaption>${showMine ? "Your attack <span class=\"muted\">(kept only in this browser)</span>" : "Attacker · encrypted"}</figcaption>
      </figure>
      <div class="vs">VS</div>
      <figure>
        ${battleMap({ id: `v-def-${battleId}`, fog: [true, true, true, true, true], highGround: b.highGround, clashFrom: START })}
        <figcaption>“${esc(army?.name ?? "")}” · encrypted forever</figcaption>
      </figure>
    </div>
    <ul class="battle-log">
      ${log.map(([t, html]) => `<li style="animation-delay:${t}ms">${html}</li>`).join("")}
    </ul>
    <p class="muted" style="font-size:12px;text-align:center">Only two facts left the fog: the winner and the High Ground. Troops, per-front results and the score stay encrypted.</p>
    <div class="modal-actions"><button class="btn" data-close>Back to the arena</button></div>
  </div>`;
  backdrop.querySelector("[data-close]")!.addEventListener("click", () => {
    backdrop.remove();
    state.tab = "battles";
    render();
  });
}

// ---------------------------------------------------------------------------
// One-click deploy screen (only while CONTRACT_ADDRESS is empty)
// ---------------------------------------------------------------------------

function renderDeploy() {
  const deployed = localStorage.getItem("fof2:deployed") ?? "";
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
  app.querySelector('[data-act="connect"]')?.addEventListener("click", () => connect().catch((e) => toast(friendlyError(e))));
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
      localStorage.setItem("fof2:deployed", await contract.getAddress());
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

render();
if (CONTRACT_ADDRESS) {
  loadAll()
    .then(render)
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
if (ethereum && !wasDisconnected()) {
  ethereum
    .request({ method: "eth_accounts" })
    .then((accs: string[]) => (accs.length ? connect() : null))
    .catch(() => {});
}
