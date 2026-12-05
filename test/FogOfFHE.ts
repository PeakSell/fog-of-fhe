import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { ethers, fhevm } from "hardhat";
import { FhevmType } from "@fhevm/hardhat-plugin";
import { expect } from "chai";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import { FogOfFHE, FogOfFHE__factory } from "../types";

type Army = [number, number, number, number, number];

describe("FogOfFHE", function () {
  let deployer: HardhatEthersSigner;
  let alice: HardhatEthersSigner;
  let bob: HardhatEthersSigner;
  let carol: HardhatEthersSigner;
  let game: FogOfFHE;
  let address: string;

  before(async function () {
    [deployer, alice, bob, carol] = await ethers.getSigners();
  });

  beforeEach(async function () {
    if (!fhevm.isMock) {
      console.warn("This test suite runs on the local FHEVM mock only");
      this.skip();
    }
    const factory = (await ethers.getContractFactory("FogOfFHE")) as FogOfFHE__factory;
    game = (await factory.connect(deployer).deploy()) as FogOfFHE;
    address = await game.getAddress();
    await game.connect(deployer).setName("Deployer");
    await game.connect(alice).setName("Alice");
    await game.connect(bob).setName("Bob");
    await game.connect(carol).setName("Carol");
  });

  async function encryptArmy(signer: HardhatEthersSigner, army: Army) {
    const input = fhevm.createEncryptedInput(address, signer.address);
    for (const t of army) input.add8(t);
    const enc = await input.encrypt();
    return { handles: enc.handles.slice(0, 5) as unknown as [string, string, string, string, string], proof: enc.inputProof };
  }

  async function post(signer: HardhatEthersSigner, army: Army, name = "Fortress") {
    const { handles, proof } = await encryptArmy(signer, army);
    await (await game.connect(signer).postArmy(name, handles, proof)).wait();
    return Number(await game.armyCount()) - 1;
  }

  async function attack(signer: HardhatEthersSigner, armyId: number, army: Army) {
    const { handles, proof } = await encryptArmy(signer, army);
    await (await game.connect(signer).attack(armyId, handles, proof)).wait();
    return Number(await game.battleCount()) - 1;
  }

  async function resolve(battleId: number) {
    const b = await game.getBattle(battleId);
    const res = await fhevm.publicDecrypt([b.attackerWon, b.highGround]);
    await (await game.connect(carol).resolveBattle(battleId, res.abiEncodedClearValues, res.decryptionProof)).wait();
    return game.getBattle(battleId);
  }

  describe("posting armies", function () {
    it("stores an encrypted army that only the owner can decrypt", async function () {
      const id = await post(alice, [10, 20, 30, 25, 15], "Alice");
      const info = await game.getArmy(id);
      expect(info.owner).to.eq(alice.address);
      expect(info.name).to.eq("Alice");
      expect(info.active).to.eq(true);

      const troops = await game.getTroops(id);
      const clear = [];
      for (const h of troops) clear.push(Number(await fhevm.userDecryptEuint(FhevmType.euint8, h, address, alice)));
      expect(clear).to.deep.eq([10, 20, 30, 25, 15]);

      expect(await fhevm.userDecryptEbool(await game.getValidity(id), address, alice)).to.eq(true);
    });

    it("does not let another player decrypt the army", async function () {
      const id = await post(alice, [20, 20, 20, 20, 20]);
      const troops = await game.getTroops(id);
      await expect(fhevm.userDecryptEuint(FhevmType.euint8, troops[0], address, bob)).to.be.rejected;
    });

    it("flags an army that does not add up to 100 as invalid (encrypted)", async function () {
      const id = await post(alice, [50, 50, 50, 0, 0]);
      expect(await fhevm.userDecryptEbool(await game.getValidity(id), address, alice)).to.eq(false);
    });

    it("rejects empty and too long names", async function () {
      const { handles, proof } = await encryptArmy(alice, [20, 20, 20, 20, 20]);
      await expect(game.connect(alice).postArmy("", handles, proof)).to.be.revertedWithCustomError(game, "NameLength");
      await expect(game.connect(alice).postArmy("x".repeat(25), handles, proof)).to.be.revertedWithCustomError(
        game,
        "NameLength",
      );
    });

    it("lets only the owner retire an army", async function () {
      const id = await post(alice, [20, 20, 20, 20, 20]);
      await expect(game.connect(bob).retireArmy(id)).to.be.revertedWithCustomError(game, "NotOwner");
      await game.connect(alice).retireArmy(id);
      expect((await game.getArmy(id)).active).to.eq(false);
      const { handles, proof } = await encryptArmy(bob, [20, 20, 20, 20, 20]);
      await expect(game.connect(bob).attack(id, handles, proof)).to.be.revertedWithCustomError(game, "ArmyInactive");
    });
  });

  describe("names", function () {
    it("stores a public name per player", async function () {
      expect(await game.nameOf(alice.address)).to.eq("Alice");
    });

    it("keeps names unique, case-insensitive, and frees a name on rename", async function () {
      await expect(game.connect(bob).setName("aLiCe")).to.be.revertedWithCustomError(game, "NameTaken");
      await game.connect(alice).setName("Queen Alice");
      expect(await game.isNameAvailable("alice", bob.address)).to.eq(true);
      await game.connect(bob).setName("alice");
      expect(await game.nameOf(bob.address)).to.eq("alice");
      // re-setting your own name in another case is fine
      await game.connect(bob).setName("ALICE");
    });

    it("rejects malformed names", async function () {
      for (const bad of ["ab", "x".repeat(17), "bad<name>", "émoji"]) {
        await expect(game.connect(alice).setName(bad)).to.be.revertedWithCustomError(game, "InvalidName");
      }
      expect(await game.isNameAvailable("ok_name-1", alice.address)).to.eq(true);
      expect(await game.isNameAvailable("no!", alice.address)).to.eq(false);
    });

    it("requires a name to post or attack", async function () {
      const [, , , , dave] = await ethers.getSigners();
      const { handles, proof } = await encryptArmy(dave, [20, 20, 20, 20, 20]);
      await expect(game.connect(dave).postArmy("Nameless", handles, proof)).to.be.revertedWithCustomError(
        game,
        "NoName",
      );
      const id = await post(alice, [20, 20, 20, 20, 20]);
      const enc = await encryptArmy(dave, [20, 20, 20, 20, 20]);
      await expect(game.connect(dave).attack(id, enc.handles, enc.proof)).to.be.revertedWithCustomError(game, "NoName");
    });
  });

  describe("profile visibility", function () {
    it("lets a player hide and show their profile", async function () {
      expect(await game.profileHidden(alice.address)).to.eq(false);
      await expect(game.connect(alice).setProfileHidden(true))
        .to.emit(game, "ProfileVisibility")
        .withArgs(alice.address, true);
      expect(await game.profileHidden(alice.address)).to.eq(true);
      expect(await game.profileHidden(bob.address)).to.eq(false);
      await game.connect(alice).setProfileHidden(false);
      expect(await game.profileHidden(alice.address)).to.eq(false);
    });
  });

  describe("daily limit", function () {
    it("allows 3 defenses per UTC day and resets the next day", async function () {
      expect(await game.postsLeftToday(alice.address)).to.eq(3);
      await post(alice, [20, 20, 20, 20, 20], "One");
      await post(alice, [20, 20, 20, 20, 20], "Two");
      expect(await game.postsLeftToday(alice.address)).to.eq(1);
      await post(alice, [20, 20, 20, 20, 20], "Three");
      expect(await game.postsLeftToday(alice.address)).to.eq(0);
      const { handles, proof } = await encryptArmy(alice, [20, 20, 20, 20, 20]);
      await expect(game.connect(alice).postArmy("Four", handles, proof)).to.be.revertedWithCustomError(
        game,
        "DailyLimit",
      );
      await time.increase(24 * 60 * 60);
      expect(await game.postsLeftToday(alice.address)).to.eq(3);
      await post(alice, [20, 20, 20, 20, 20], "Four");
    });
  });

  describe("army cap", function () {
    it("keeps at most 9 active armies per player; retiring one makes room", async function () {
      for (let d = 0; d < 3; d++) {
        for (let i = 0; i < 3; i++) await post(alice, [20, 20, 20, 20, 20]);
        await time.increase(86400);
      }
      expect(await game.activeArmies(alice.address)).to.eq(9);
      const enc = await encryptArmy(alice, [20, 20, 20, 20, 20]);
      await expect(game.connect(alice).postArmy("Tenth", enc.handles, enc.proof)).to.be.revertedWithCustomError(game, "TooManyArmies");
      await (await game.connect(alice).retireArmy(0)).wait();
      await expect(game.connect(alice).retireArmy(0)).to.be.revertedWithCustomError(game, "ArmyInactive");
      expect(await game.activeArmies(alice.address)).to.eq(8);
      await post(alice, [20, 20, 20, 20, 20]);
      expect(await game.activeArmies(alice.address)).to.eq(9);
    });
  });

  describe("training armies", function () {
    async function postBot(army: Army, name = "Bot Alpha") {
      const { handles, proof } = await encryptArmy(deployer, army);
      await (await game.connect(deployer).postTrainingArmy(name, handles, proof)).wait();
      return Number(await game.armyCount()) - 1;
    }

    it("only the trainer (deployer) can post them, with no daily limit", async function () {
      expect(await game.trainer()).to.eq(deployer.address);
      const enc = await encryptArmy(alice, [20, 20, 20, 20, 20]);
      await expect(game.connect(alice).postTrainingArmy("Fake bot", enc.handles, enc.proof)).to.be.revertedWithCustomError(
        game,
        "NotTrainer",
      );
      for (let i = 0; i < 5; i++) await postBot([20, 20, 20, 20, 20], `Bot ${i}`);
      const a = await game.getArmy(4);
      expect(a.training).to.eq(true);
      expect(await game.postsLeftToday(deployer.address)).to.eq(3);
    });

    it("battles against bots change no points or stats and can be repeated", async function () {
      const bot = await postBot([5, 5, 5, 5, 80]);
      const win = await resolve(await attack(bob, bot, [6, 6, 6, 6, 76]));
      expect(win.attackerWonClear).to.eq(true);
      const loss = await resolve(await attack(bob, bot, [5, 5, 5, 5, 80])); // tie -> bot holds
      expect(loss.attackerWonClear).to.eq(false);
      expect(await game.points(bob.address)).to.eq(0n);
      expect(await game.points(deployer.address)).to.eq(0n);
      expect(await game.attackWins(bob.address)).to.eq(0);
      expect(await game.attackLosses(bob.address)).to.eq(0);
      const army = await game.getArmy(bot);
      expect(army.defenses).to.eq(0);
      expect(army.falls).to.eq(0);
      expect(army.streak).to.eq(0);
      expect(await game.hasAttacked(bot, bob.address)).to.eq(false);
    });
  });

  describe("battles", function () {
    it("an invalid defender always falls", async function () {
      const weak = await post(carol, [90, 90, 90, 90, 90], "Cheater"); // sums to 450 -> invalid
      const b = await resolve(await attack(bob, weak, [20, 20, 20, 20, 20]));
      expect(b.attackerWonClear).to.eq(true);
    });

    it("ties go to the defender", async function () {
      const id = await post(alice, [30, 30, 20, 10, 10]);
      const battleId = await attack(bob, id, [30, 30, 20, 10, 10]);
      const b = await resolve(battleId);
      expect(b.attackerWonClear).to.eq(false);
      const army = await game.getArmy(id);
      expect(army.defenses).to.eq(1);
      expect(army.streak).to.eq(1);
      expect(await game.points(alice.address)).to.eq(1n);
    });

    it("4 fronts won always wins (at least 4 points)", async function () {
      const id = await post(alice, [5, 5, 5, 5, 80]);
      const battleId = await attack(bob, id, [6, 6, 6, 6, 76]);
      const b = await resolve(battleId);
      expect(b.attackerWonClear).to.eq(true);
      expect(await game.points(bob.address)).to.eq(3n);
    });

    it("3 fronts won: the result depends on the revealed high ground", async function () {
      // bob wins fronts 0,1,2 ; alice wins fronts 3,4
      const id = await post(alice, [10, 10, 10, 35, 35]);
      const battleId = await attack(bob, id, [20, 20, 20, 20, 20]);
      const b = await resolve(battleId);
      const hg = Number(b.highGroundClear);
      expect(hg).to.be.gte(0).and.lte(4);
      // 3 points + 1 extra if the high ground is one of bob's fronts
      const expected = hg <= 2;
      expect(b.attackerWonClear).to.eq(expected);
    });

    it("an invalid attacker always loses", async function () {
      const id = await post(alice, [20, 20, 20, 20, 20]);
      const battleId = await attack(bob, id, [100, 100, 100, 100, 100]); // sums to 500
      const b = await resolve(battleId);
      expect(b.attackerWonClear).to.eq(false);
    });

    it("breaking a streak pays a bonus", async function () {
      const id = await post(alice, [5, 5, 5, 5, 80]);
      await resolve(await attack(bob, id, [5, 5, 5, 5, 80])); // tie -> defense
      await resolve(await attack(deployer, id, [5, 5, 5, 5, 80])); // tie -> defense
      expect((await game.getArmy(id)).streak).to.eq(2);
      const b = await resolve(await attack(carol, id, [6, 6, 6, 6, 76]));
      expect(b.attackerWonClear).to.eq(true);
      const army = await game.getArmy(id);
      expect(army.streak).to.eq(0);
      expect(army.bestStreak).to.eq(2);
      expect(army.falls).to.eq(1);
      expect(await game.points(carol.address)).to.eq(5n); // 3 + broken streak of 2
    });

    it("blocks attacking your own army and attacking twice", async function () {
      const id = await post(alice, [20, 20, 20, 20, 20]);
      let enc = await encryptArmy(alice, [20, 20, 20, 20, 20]);
      await expect(game.connect(alice).attack(id, enc.handles, enc.proof)).to.be.revertedWithCustomError(game, "OwnArmy");
      await attack(bob, id, [20, 20, 20, 20, 20]);
      enc = await encryptArmy(bob, [20, 20, 20, 20, 20]);
      await expect(game.connect(bob).attack(id, enc.handles, enc.proof)).to.be.revertedWithCustomError(
        game,
        "AlreadyAttacked",
      );
    });

    it("cannot be resolved twice or with a forged result", async function () {
      const id = await post(alice, [20, 20, 20, 20, 20]);
      const battleId = await attack(bob, id, [20, 20, 20, 20, 20]);
      const b = await game.getBattle(battleId);
      const res = await fhevm.publicDecrypt([b.attackerWon, b.highGround]);

      const forged = ethers.AbiCoder.defaultAbiCoder().encode(["bool", "uint8"], [true, 0]);
      await expect(game.resolveBattle(battleId, forged, res.decryptionProof)).to.be.reverted;

      await game.resolveBattle(battleId, res.abiEncodedClearValues, res.decryptionProof);
      await expect(
        game.resolveBattle(battleId, res.abiEncodedClearValues, res.decryptionProof),
      ).to.be.revertedWithCustomError(game, "AlreadyResolved");
    });

    it("gives the defender a private war report of which fronts fell", async function () {
      const id = await post(alice, [10, 30, 20, 25, 15]);
      // bob takes North (40>10) and South (20>15); ties on Center; loses East and West
      const battleId = await attack(bob, id, [40, 10, 20, 10, 20]);
      const b = await game.getBattle(battleId);
      const mask = Number(await fhevm.userDecryptEuint(FhevmType.euint8, b.report, address, alice));
      expect(mask & 0b11111).to.eq(0b10001); // fronts 0 (North) and 4 (South)
      expect(mask & 32).to.eq(32); // attacker army was valid
    });

    it("hides the war report from the attacker and from the public", async function () {
      const id = await post(alice, [20, 20, 20, 20, 20]);
      const battleId = await attack(bob, id, [21, 21, 21, 21, 16]);
      const b = await game.getBattle(battleId);
      await expect(fhevm.userDecryptEuint(FhevmType.euint8, b.report, address, bob)).to.be.rejected;
      await expect(fhevm.publicDecrypt([b.report])).to.be.rejected;
    });

    it("flags an invalid attacker in the war report", async function () {
      const id = await post(alice, [20, 20, 20, 20, 20]);
      const b = await game.getBattle(await attack(bob, id, [90, 90, 0, 0, 0]));
      const mask = Number(await fhevm.userDecryptEuint(FhevmType.euint8, b.report, address, alice));
      expect(mask & 32).to.eq(0);
      expect(mask & 0b11111).to.eq(0b00011); // took North and East on troop counts, still loses
      expect((await resolve(Number(await game.battleCount()) - 1)).attackerWonClear).to.eq(false);
    });

    it("never makes troop counts publicly decryptable", async function () {
      const id = await post(alice, [20, 20, 20, 20, 20]);
      await attack(bob, id, [21, 21, 21, 21, 16]);
      const troops = await game.getTroops(id);
      await expect(fhevm.publicDecrypt([troops[0]])).to.be.rejected;
    });
  });
});
