# 🌫️ Fog of FHE

**Every army is secret. Only the winner is revealed.**

Fog of FHE is an asynchronous [Colonel Blotto](https://en.wikipedia.org/wiki/Blotto_game) arena where every army stays encrypted forever — the fog of war, made real with Fully Homomorphic Encryption.

Built on the [Zama Protocol](https://www.zama.org) (FHEVM) for the Zama Developer Program Mainnet Season 5 — *Confidential Gaming*.

- 🎮 **Play:** `https://<your-github-name>.github.io/fog-of-fhe/`
- 📜 **Contract (Sepolia):** [`0x770DAc6B7F9DA4A1f6Fc50387d9988c661452C74`](https://sepolia.etherscan.io/address/0x770DAc6B7F9DA4A1f6Fc50387d9988c661452C74)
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
6. **Points:** breaking an army's streak pays **3 + the length of its streak**. Every successful defense pays its owner **1**.

## Why this game cannot exist without FHE

If armies were public, every attacker would read the defense and compute a split that beats it — the attacker would win 100% of the time, and the arena would be meaningless. Commit-reveal does not help either: an *asynchronous* defense would have to be revealed at the first battle, and then every following attacker would know it.

With FHE, a defense can be fought **again and again without ever being revealed**:

| Value | Who can see it |
|---|---|
| Troops of every army | Only its owner (user decryption via the Zama KMS) |
| Per-front results, score | Nobody, ever |
| Army validity (does it total 100?) | Only its owner — and the contract, on ciphertext |
| High Ground front | Everyone, *after* the battle |
| Winner | Everyone, *after* the battle |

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
                                 └─ makePubliclyDecryptable(attackerWon, highGround)
publicDecrypt(handles) ─────────────────────────────────────────────────▶ decrypt + sign
resolveBattle(clear, proof) ───▶ FHE.checkSignatures → update streaks & points
```

Key design choices:

- **Nothing but the verdict is decrypted.** The score is never revealed, so a defeated army doesn't leak how close the fight was.
- **Cheating is caught on ciphertext.** An army that doesn't total exactly 100 is flagged by an encrypted check. An invalid attacker always loses; an invalid defender always falls. Nobody ever sees the troops.
- **On-chain, verifiable randomness.** The High Ground comes from `FHE.randEuint16()` inside the attack transaction, so not even the attacker knows it when committing. `% 5` on 16 bits has a bias below 0.002%.
- **Trustless resolution.** `resolveBattle` can be called by anyone, but only with the KMS signatures checked by `FHE.checkSignatures` — results cannot be forged.
- **Anti-probing.** Each address can attack a given army only once, and only win/lose (never the score) is revealed.
- **Overflow-safe.** Troops are `euint8`; their sum is computed in `euint16`, so five values can never wrap around to 100.

## Repository layout

```
contracts/FogOfFHE.sol   the game contract
test/FogOfFHE.ts         14 tests on the local FHEVM mock
deploy/deploy.ts            hardhat-deploy script
frontend/                   web app (Vite + TypeScript + ethers + @zama-fhe/relayer-sdk)
docs/                       built web app, served by GitHub Pages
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
  battles
    ✔ an invalid defender always falls
    ✔ ties go to the defender
    ✔ 4 fronts won always wins (at least 4 points)
    ✔ 3 fronts won: the result depends on the revealed high ground
    ✔ an invalid attacker always loses
    ✔ breaking a streak pays a bonus
    ✔ blocks attacking your own army and attacking twice
    ✔ cannot be resolved twice or with a forged result
    ✔ never makes troop counts publicly decryptable

14 passing
```

## Limitations and next steps

- Rewards are points only; a natural next step is staking confidential tokens (ERC-7984 / cUSDT) on defenses and attacks.
- Sybil addresses can probe an army more than once; staking would make that costly.
- Seasons with a different number of fronts or troops would keep the meta moving.

## License

MIT for the game code. Based on the Zama [fhevm-hardhat-template](https://github.com/zama-ai/fhevm-hardhat-template) (BSD-3-Clause-Clear).
