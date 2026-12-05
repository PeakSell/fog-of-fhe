# 🌫️ Fog of FHE

**Every army is secret. Only the winner is revealed.**

Fog of FHE is an asynchronous [Colonel Blotto](https://en.wikipedia.org/wiki/Blotto_game) arena where every army stays encrypted forever — the fog of war, made real with Fully Homomorphic Encryption.

Built on the [Zama Protocol](https://www.zama.org) (FHEVM) for the Zama Developer Program Mainnet Season 5 — *Confidential Gaming*.

- 🎮 **Play:** https://fogoffhe.netlify.app/ (mirror: https://peaksell.github.io/fog-of-fhe/)
- 📜 **Contract (Sepolia, verified):** [`0x6088C2D66E695641dE976C07538951672B55279f`](https://sepolia.etherscan.io/address/0x6088C2D66E695641dE976C07538951672B55279f#code)
- 🎬 **Video:** `<link>`

---

## The game

Colonel Blotto is a classic game-theory duel: two generals split the same number of troops across several battlefields, and whoever has more troops on a battlefield wins it.

In Fog of FHE:

1. **Build an army.** Split **100 troops** across **5 fronts** (North, East, Center, West, South).
2. **Post it as a defense.** It waits in the arena and fights anyone who attacks it — even while you're offline.
3. **Attack other armies** with a new secret split of your own.
4. **Win fronts** by having *strictly* more troops. **Ties go to the defender.**
5. **High Ground:** every battle, one front is drawn at random and counts **double**. There are 6 points; the attacker needs **4** to win.
6. **Points:** breaking an army's streak pays **3 + the length of its streak**. Every successful defense pays its owner **1**. Points earn ranks: Recruit 0 · Private 3 · Corporal 10 · Sergeant 25 · Lieutenant 50 · Captain 100 · Major 200 · Colonel 350 · General 500.
7. **Commander names:** players pick a unique public name (3–16 chars). The game shows names everywhere and never displays wallet addresses.
8. **Limits:** each player can post up to **3 defenses per UTC day** and keep at most **9 active armies** at once — retire one to make room. Both are enforced by the contract (training bots are exempt).
9. **Commander profiles & achievements:** every commander has a profile with 13 cosmetic achievements (Common → Legendary), computed in the browser from public on-chain battles and verdicts. Players can hide their profile page (`setProfileHidden`); battles stay public on-chain, as always.
10. **War reports:** after every attack, the defender — and only the defender — can decrypt which fronts the attacker took, and adapt their next defense.
11. **Training armies (BOT):** the deployer (`trainer`) can post practice bots with `postTrainingArmy`. They are encrypted and fought exactly like real armies, but battles against them change **no points, streaks or stats** (enforced by the contract), they can be attacked again and again, and they're marked **BOT** in the arena. New players can learn the game without risking anything.
12. **Arena:** all armies share one grid, newest first, 15 per page.

## Why this game cannot exist without FHE

If armies were public, every attacker would read the defense and compute a split that beats it — the attacker would win 100% of the time, and the arena would be meaningless. Commit-reveal does not help either: an *asynchronous* defense would have to be revealed at the first battle, and then every following attacker would know it.

With FHE, a defense can be fought **again and again without ever being revealed**:

| Value | Who can see it |
|---|---|
| Troops of every army | Only its owner (user decryption via the Zama KMS) |
| Per-front results, score | Nobody, ever |
| Army validity (does it total 100?) | Only its owner — and the contract, on ciphertext |
| Which fronts the attacker took (war report) | Only the defender |
| High Ground front | Everyone, *after* the battle |
| Winner | Everyone, *after* the battle |

### Why the defender — and only the defender — gets the war report

Per-front results are the most interesting thing a battle produces, and also the most dangerous. If they were public, every lost front would reveal a lower bound on the defense ("North held against 30, so it has at least 30"), and after a few attacks the defense would be mapped and beaten forever.

Fog of FHE uses the ACL to give them to exactly one person. Attacking armies are single-use, so telling the defender how the attacker split their troops leaks nothing that will ever fight again; the defender already knows their own army. The attacker, whose target *will* fight again, learns only win/lose. Selective disclosure — not all-or-nothing privacy — is what makes the game work.

Because strategies are never revealed, a strong defense can't be copied, and a long streak becomes a real prize. Blotto turns into a game of reading the meta and the people in it.

## How it works on-chain

```
Browser                         FogOfFHE.sol (Sepolia)                Zama KMS
───────                         ─────────────────────────                ────────
encrypt 5 × euint8 ───────────▶ postArmy / attack
                                 ├─ validity: Σ troops == 100  (euint16, encrypted)
                                 ├─ highGround = randEuint16() % 5   (encrypted)
                                 ├─ for each front:
                                 │    won_i  = atk_i > def_i         (ebool)
                                 │    w_i    = highGround == i ? 2 : 1
                                 │    score += won_i ? w_i : 0
                                 ├─ attackerWon = atkValid ∧ (¬defValid ∨ score ≥ 4)
                                 ├─ report = Σ won_i·2^i + atkValid·32 → FHE.allow(defender)
                                 └─ makePubliclyDecryptable(attackerWon, highGround)
publicDecrypt(handles) ─────────────────────────────────────────────────▶ decrypt + sign
resolveBattle(clear, proof) ───▶ FHE.checkSignatures → update streaks & points
```

Key design choices:

- **Nothing but the verdict is decrypted.** The score is never revealed, so a defeated army doesn't leak how close the fight was.
- **Cheating is caught on ciphertext.** An army that doesn't total exactly 100 is flagged by an encrypted check. An invalid attacker always loses; an invalid defender always falls. Nobody ever sees the troops.
- **On-chain, verifiable randomness.** The High Ground comes from `FHE.randEuint16()` inside the attack transaction, so not even the attacker knows it when committing. `% 5` on 16 bits has a bias below 0.002%.
- **Trustless resolution.** `resolveBattle` can be called by anyone, but only with the KMS signatures checked by `FHE.checkSignatures` — results cannot be forged.
- **Anti-probing.** Each address can attack a given real army only once (training bots are exempt — nothing is at stake), and the attacker learns only win/lose (never the score or per-front results).
- **Honest storytelling.** The battle animation plays a clash on every front, but never claims an outcome it doesn't know: the fog keeps per-front results, and the log only states the two revealed facts.
- **Overflow-safe.** Troops are `euint8`; their sum is computed in `euint16`, so five values can never wrap around to 100.

## Repository layout

```
contracts/FogOfFHE.sol   the game contract
test/FogOfFHE.ts         26 tests on the local FHEVM mock
deploy/deploy.ts            hardhat-deploy script
frontend/                   web app (Vite + TypeScript + ethers + @zama-fhe/relayer-sdk), hand-drawn SVG map, synthesized sounds
docs/                       built web app, served by Netlify and GitHub Pages
```

## Run it yourself

Requirements: Node.js 20+.

```bash
npm install
npx hardhat test                       # runs the full test suite on the FHEVM mock

cd frontend
npm install
npm run dev                            # local web app
npm run build                          # production build
```

Deploying: open the web app with an empty `CONTRACT_ADDRESS` in `frontend/src/config.ts`, connect a Sepolia wallet and press **Deploy contract**. Or use `npx hardhat deploy --network sepolia` with `MNEMONIC` and `INFURA_API_KEY` set through `npx hardhat vars set`.

## Tests

```
FogOfFHE
  posting armies
    ✔ stores an encrypted army that only the owner can decrypt
    ✔ does not let another player decrypt the army
    ✔ flags an army that does not add up to 100 as invalid (encrypted)
    ✔ rejects empty and too long names
    ✔ lets only the owner retire an army
  names
    ✔ stores a public name per player
    ✔ keeps names unique, case-insensitive, and frees a name on rename
    ✔ rejects malformed names
    ✔ requires a name to post or attack
  profile visibility
    ✔ lets a player hide and show their profile
  daily limit
    ✔ allows 3 defenses per UTC day and resets the next day
  army cap
    ✔ keeps at most 9 active armies per player; retiring one makes room
  training armies
    ✔ only the trainer (deployer) can post them, with no daily limit
    ✔ battles against bots change no points or stats and can be repeated
  battles
    ✔ an invalid defender always falls
    ✔ ties go to the defender
    ✔ 4 fronts won always wins (at least 4 points)
    ✔ 3 fronts won: the result depends on the revealed high ground
    ✔ an invalid attacker always loses
    ✔ breaking a streak pays a bonus
    ✔ blocks attacking your own army and attacking twice
    ✔ cannot be resolved twice or with a forged result
    ✔ gives the defender a private war report of which fronts fell
    ✔ hides the war report from the attacker and from the public
    ✔ flags an invalid attacker in the war report
    ✔ never makes troop counts publicly decryptable

26 passing
```

## Limitations and next steps

- Rewards are points only; a natural next step is staking confidential tokens (ERC-7984 / cUSDT) on defenses and attacks.
- Sybil addresses can probe an army more than once; staking would make that costly.
- Seasons with a different number of fronts or troops would keep the meta moving.

## License

MIT for the game code. Based on the Zama [fhevm-hardhat-template](https://github.com/zama-ai/fhevm-hardhat-template) (BSD-3-Clause-Clear).
