// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, ebool, euint8, euint16, externalEuint8} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @title Fog of FHE
/// @notice An asynchronous Colonel Blotto arena where every army stays encrypted forever.
///
/// Rules
///  - An army is 100 troops split across 5 fronts. The split is encrypted in the browser
///    and never revealed to anyone but its owner.
///  - Anyone can post an army as a "defense". Anyone else can attack it with their own
///    encrypted army, even while the defender is offline.
///  - On each front, the side with strictly more troops wins it. Ties go to the defender.
///  - For every battle the contract draws one encrypted random "high ground" front that is
///    worth 2 points instead of 1 (6 points in total). The attacker needs 4+ points to win.
///  - An army whose troops do not add up to exactly 100 is invalid: an invalid attacker
///    always loses, an invalid defender always falls. Validity is checked on encrypted data.
///  - Only two things are ever made public: who won, and which front was the high ground.
///    Troop counts, per-front results and the score stay encrypted.
///  - The defender (and only the defender) can decrypt a private war report: which fronts
///    the attacker took. Attacking armies are single-use, so this leaks nothing about any
///    army that will fight again, while the attacker learns nothing beyond win/lose.
///  - Each address may attack a given real army only once, to limit probing.
///  - Players pick a unique public name; each may post at most 3 defenses per UTC day
///    and keep at most 9 active armies (retire one to make room).
///  - Training armies: the deployer ("trainer") can post practice bots. Battles against them
///    are fought and revealed exactly like real ones, but change no points, streaks or stats,
///    and can be repeated as often as a player likes.
contract FogOfFHE is ZamaEthereumConfig {
    uint8 public constant FRONTS = 5;
    uint16 public constant TOTAL_TROOPS = 100;
    uint8 public constant POINTS_TO_WIN = 4; // out of 6 (5 fronts, one counts double)
    uint8 public constant MAX_POSTS_PER_DAY = 3; // per address, per UTC day
    uint8 public constant MAX_ACTIVE_ARMIES = 9; // per address, at any time (retire one to post more)
    uint256 public constant MIN_NAME = 3;
    uint256 public constant MAX_NAME = 16;

    struct Army {
        address owner;
        string name;
        bool active;
        uint32 defenses; // battles survived
        uint32 falls; // battles lost as defender
        uint32 streak; // current unbeaten defense streak
        uint32 bestStreak;
        uint64 createdAt;
        bool training; // practice bot: battles against it change no points or stats
    }

    struct Battle {
        address attacker;
        uint256 armyId;
        ebool attackerWon; // publicly decryptable
        euint8 highGround; // publicly decryptable, 0..4
        euint8 report; // defender-only: bit i = attacker took front i, bit 5 = attacker army valid
        bool resolved;
        bool attackerWonClear;
        uint8 highGroundClear;
        uint64 createdAt;
    }

    /// @notice The deployer. Only this address can post training (practice bot) armies.
    address public immutable trainer;

    /// @notice Number of active (not retired) real armies per player. Training bots don't count.
    mapping(address => uint256) public activeArmies;

    Army[] private _armies;
    mapping(uint256 => euint8[5]) private _troops;
    mapping(uint256 => ebool) private _valid;

    Battle[] private _battles;
    mapping(uint256 => mapping(address => bool)) public hasAttacked;

    mapping(address => uint256) public points;
    mapping(address => uint32) public attackWins;
    mapping(address => uint32) public attackLosses;
    address[] private _players;
    mapping(address => bool) private _isPlayer;

    /// @notice Public display name of each player (the UI shows names, never addresses).
    mapping(address => string) public nameOf;
    mapping(bytes32 => address) private _nameOwner; // keccak(lowercase name) => owner
    mapping(address => mapping(uint256 => uint8)) private _postsOnDay; // owner => UTC day => count

    /// @notice Cosmetic preference: hide your commander profile in the game UI.
    /// @dev Battles and verdicts stay public on-chain; this only tells the frontend not to show the profile page.
    mapping(address => bool) public profileHidden;

    event NameSet(address indexed player, string name);
    event ProfileVisibility(address indexed player, bool hidden);
    event ArmyPosted(uint256 indexed armyId, address indexed owner, string name);
    event ArmyRetired(uint256 indexed armyId);
    event BattleStarted(uint256 indexed battleId, uint256 indexed armyId, address indexed attacker);
    event BattleResolved(
        uint256 indexed battleId,
        uint256 indexed armyId,
        address indexed attacker,
        bool attackerWon,
        uint8 highGround,
        uint32 brokenStreak
    );

    error NameLength();
    error UnknownArmy();
    error ArmyInactive();
    error OwnArmy();
    error AlreadyAttacked();
    error NotOwner();
    error UnknownBattle();
    error AlreadyResolved();
    error NoName();
    error InvalidName();
    error NameTaken();
    error DailyLimit();
    error NotTrainer();
    error TooManyArmies();

    constructor() {
        trainer = msg.sender;
    }

    modifier named() {
        if (bytes(nameOf[msg.sender]).length == 0) revert NoName();
        _;
    }

    // ---------------------------------------------------------------------
    // Names
    // ---------------------------------------------------------------------

    /// @notice Choose (or change) your public name. 3-16 chars: letters, digits, space, _ and -.
    ///         Names are unique, case-insensitive.
    function setName(string calldata name) external {
        bytes32 key = _nameKey(name);
        address holder = _nameOwner[key];
        if (holder != address(0) && holder != msg.sender) revert NameTaken();

        string memory old = nameOf[msg.sender];
        if (bytes(old).length != 0) delete _nameOwner[_nameKey(old)];

        _nameOwner[key] = msg.sender;
        nameOf[msg.sender] = name;
        _registerPlayer(msg.sender);
        emit NameSet(msg.sender, name);
    }

    /// @notice Hide or show your commander profile in the game UI.
    function setProfileHidden(bool hidden) external {
        profileHidden[msg.sender] = hidden;
        emit ProfileVisibility(msg.sender, hidden);
    }

    /// @notice True if nobody else holds this name (case-insensitive) and it is well formed.
    function isNameAvailable(string calldata name, address forPlayer) external view returns (bool) {
        bytes memory b = bytes(name);
        if (b.length < MIN_NAME || b.length > MAX_NAME) return false;
        for (uint256 i = 0; i < b.length; i++) if (!_nameChar(b[i])) return false;
        address holder = _nameOwner[_lowerHash(b)];
        return holder == address(0) || holder == forPlayer;
    }

    /// @notice How many more defenses `player` may post today (UTC).
    function postsLeftToday(address player) external view returns (uint8) {
        return MAX_POSTS_PER_DAY - _postsOnDay[player][block.timestamp / 1 days];
    }

    // ---------------------------------------------------------------------
    // Posting a defense
    // ---------------------------------------------------------------------

    /// @notice Post an encrypted army as a defense that others can attack.
    function postArmy(
        string calldata name,
        externalEuint8[5] calldata troops,
        bytes calldata inputProof
    ) external named returns (uint256 armyId) {
        uint256 day = block.timestamp / 1 days;
        if (_postsOnDay[msg.sender][day] >= MAX_POSTS_PER_DAY) revert DailyLimit();
        if (activeArmies[msg.sender] >= MAX_ACTIVE_ARMIES) revert TooManyArmies();
        _postsOnDay[msg.sender][day] += 1;
        activeArmies[msg.sender] += 1;
        armyId = _storeArmy(name, troops, inputProof, false);
        _registerPlayer(msg.sender);
    }

    /// @notice Trainer only: post a practice bot. Fully encrypted like any army, but battles
    ///         against it award and cost no points, and it is exempt from the daily limit.
    function postTrainingArmy(
        string calldata name,
        externalEuint8[5] calldata troops,
        bytes calldata inputProof
    ) external returns (uint256 armyId) {
        if (msg.sender != trainer) revert NotTrainer();
        armyId = _storeArmy(name, troops, inputProof, true);
    }

    function _storeArmy(
        string calldata name,
        externalEuint8[5] calldata troops,
        bytes calldata inputProof,
        bool training
    ) private returns (uint256 armyId) {
        if (bytes(name).length == 0 || bytes(name).length > 24) revert NameLength();
        armyId = _armies.length;
        _armies.push(
            Army({
                owner: msg.sender,
                name: name,
                active: true,
                defenses: 0,
                falls: 0,
                streak: 0,
                bestStreak: 0,
                createdAt: uint64(block.timestamp),
                training: training
            })
        );
        euint8[5] memory t = _readArmy(troops, inputProof);
        ebool valid = _isValid(t);
        for (uint8 i = 0; i < FRONTS; i++) {
            _troops[armyId][i] = t[i];
            FHE.allowThis(t[i]);
            FHE.allow(t[i], msg.sender);
        }
        _valid[armyId] = valid;
        FHE.allowThis(valid);
        FHE.allow(valid, msg.sender);
        emit ArmyPosted(armyId, msg.sender, name);
    }

    /// @notice Withdraw your army from the arena. It can no longer be attacked.
    function retireArmy(uint256 armyId) external {
        if (armyId >= _armies.length) revert UnknownArmy();
        Army storage a = _armies[armyId];
        if (a.owner != msg.sender) revert NotOwner();
        if (!a.active) revert ArmyInactive();
        a.active = false;
        if (!a.training) activeArmies[msg.sender] -= 1;
        emit ArmyRetired(armyId);
    }

    // ---------------------------------------------------------------------
    // Attacking
    // ---------------------------------------------------------------------

    /// @notice Attack a posted army with your own encrypted army.
    /// @dev The result is computed on encrypted data and marked publicly decryptable.
    ///      Anyone can then fetch the decryption proof and call `resolveBattle`.
    function attack(
        uint256 armyId,
        externalEuint8[5] calldata troops,
        bytes calldata inputProof
    ) external named returns (uint256 battleId) {
        if (armyId >= _armies.length) revert UnknownArmy();
        Army storage def = _armies[armyId];
        if (!def.active) revert ArmyInactive();
        if (def.owner == msg.sender) revert OwnArmy();
        if (!def.training) {
            // Real armies: one attack per address, to limit probing. Bots can be sparred freely.
            if (hasAttacked[armyId][msg.sender]) revert AlreadyAttacked();
            hasAttacked[armyId][msg.sender] = true;
        }

        euint8[5] memory atk = _readArmy(troops, inputProof);
        (ebool attackerWon, euint8 highGround, euint8 report) = _fight(atk, armyId);

        FHE.allowThis(report);
        FHE.allow(report, def.owner);
        FHE.allowThis(attackerWon);
        FHE.allowThis(highGround);
        FHE.makePubliclyDecryptable(attackerWon);
        FHE.makePubliclyDecryptable(highGround);

        battleId = _battles.length;
        _battles.push(
            Battle({
                attacker: msg.sender,
                armyId: armyId,
                attackerWon: attackerWon,
                highGround: highGround,
                report: report,
                resolved: false,
                attackerWonClear: false,
                highGroundClear: 0,
                createdAt: uint64(block.timestamp)
            })
        );

        _registerPlayer(msg.sender);
        emit BattleStarted(battleId, armyId, msg.sender);
    }

    /// @notice Publish a battle result using the KMS decryption proof. Callable by anyone.
    /// @param abiEncodedCleartexts abi.encode(bool attackerWon, uint8 highGround)
    function resolveBattle(uint256 battleId, bytes calldata abiEncodedCleartexts, bytes calldata decryptionProof) external {
        if (battleId >= _battles.length) revert UnknownBattle();
        Battle storage b = _battles[battleId];
        if (b.resolved) revert AlreadyResolved();

        bytes32[] memory handles = new bytes32[](2);
        handles[0] = FHE.toBytes32(b.attackerWon);
        handles[1] = FHE.toBytes32(b.highGround);
        FHE.checkSignatures(handles, abiEncodedCleartexts, decryptionProof);

        (bool attackerWon, uint8 highGround) = abi.decode(abiEncodedCleartexts, (bool, uint8));
        b.resolved = true;
        b.attackerWonClear = attackerWon;
        b.highGroundClear = highGround;

        Army storage def = _armies[b.armyId];
        uint32 broken = 0;
        if (def.training) {
            // Practice battle: the verdict is public, but no points, streaks or stats change.
        } else if (attackerWon) {
            broken = def.streak;
            def.falls += 1;
            def.streak = 0;
            attackWins[b.attacker] += 1;
            // 3 points for a win, +1 for every defense the broken army had in a row
            points[b.attacker] += 3 + broken;
        } else {
            def.defenses += 1;
            def.streak += 1;
            if (def.streak > def.bestStreak) def.bestStreak = def.streak;
            attackLosses[b.attacker] += 1;
            points[def.owner] += 1;
        }

        emit BattleResolved(battleId, b.armyId, b.attacker, attackerWon, highGround, broken);
    }

    // ---------------------------------------------------------------------
    // Views
    // ---------------------------------------------------------------------

    function armyCount() external view returns (uint256) {
        return _armies.length;
    }

    function getArmy(uint256 armyId) external view returns (Army memory) {
        if (armyId >= _armies.length) revert UnknownArmy();
        return _armies[armyId];
    }

    /// @notice Encrypted troop handles. Only the owner can decrypt them.
    function getTroops(uint256 armyId) external view returns (euint8[5] memory) {
        return _troops[armyId];
    }

    /// @notice Encrypted validity flag. Only the owner can decrypt it.
    function getValidity(uint256 armyId) external view returns (ebool) {
        return _valid[armyId];
    }

    function battleCount() external view returns (uint256) {
        return _battles.length;
    }

    function getBattle(uint256 battleId) external view returns (Battle memory) {
        if (battleId >= _battles.length) revert UnknownBattle();
        return _battles[battleId];
    }

    function playerCount() external view returns (uint256) {
        return _players.length;
    }

    function playerAt(uint256 index) external view returns (address) {
        return _players[index];
    }

    // ---------------------------------------------------------------------
    // Internal
    // ---------------------------------------------------------------------

    function _readArmy(
        externalEuint8[5] calldata troops,
        bytes calldata inputProof
    ) private returns (euint8[5] memory t) {
        for (uint8 i = 0; i < FRONTS; i++) {
            t[i] = FHE.fromExternal(troops[i], inputProof);
        }
    }

    /// @dev Computes the battle on encrypted data.
    ///      attacker wins  <=>  attacker valid AND (defender invalid OR score >= 4)
    function _fight(
        euint8[5] memory atk,
        uint256 armyId
    ) private returns (ebool attackerWon, euint8 highGround, euint8 report) {
        // Encrypted random high-ground front in [0, 5).
        // randEuint16 % 5 has a bias below 0.002%, documented in the README.
        highGround = FHE.asEuint8(FHE.rem(FHE.randEuint16(), 5));

        ebool[5] memory took = _frontsTaken(atk, armyId);
        ebool atkValid = _isValid(atk);

        ebool beatsDefense = FHE.or(FHE.not(_valid[armyId]), FHE.ge(_score(took, highGround), POINTS_TO_WIN));
        attackerWon = FHE.and(atkValid, beatsDefense);
        report = _report(took, atkValid);
    }

    /// @dev took[i] = attacker has strictly more troops on front i (ties go to the defender).
    function _frontsTaken(euint8[5] memory atk, uint256 armyId) private returns (ebool[5] memory took) {
        for (uint8 i = 0; i < FRONTS; i++) {
            took[i] = FHE.gt(atk[i], _troops[armyId][i]);
        }
    }

    /// @dev 1 point per front taken, 2 for the high ground. Never decrypted.
    function _score(ebool[5] memory took, euint8 highGround) private returns (euint8 score) {
        euint8 zero = FHE.asEuint8(0);
        euint8 one = FHE.asEuint8(1);
        euint8 two = FHE.asEuint8(2);
        score = zero;
        for (uint8 i = 0; i < FRONTS; i++) {
            euint8 weight = FHE.select(FHE.eq(highGround, i), two, one);
            score = FHE.add(score, FHE.select(took[i], weight, zero));
        }
    }

    /// @dev Bitmask for the defender's private war report.
    function _report(ebool[5] memory took, ebool atkValid) private returns (euint8 mask) {
        euint8 zero = FHE.asEuint8(0);
        mask = FHE.select(atkValid, FHE.asEuint8(32), zero);
        for (uint8 i = 0; i < FRONTS; i++) {
            mask = FHE.add(mask, FHE.select(took[i], FHE.asEuint8(uint8(1) << i), zero));
        }
    }

    /// @dev Sum in 16 bits so five 8-bit values can never overflow, then compare to 100.
    function _isValid(euint8[5] memory t) private returns (ebool) {
        euint16 sum = FHE.asEuint16(t[0]);
        for (uint8 i = 1; i < FRONTS; i++) {
            sum = FHE.add(sum, FHE.asEuint16(t[i]));
        }
        return FHE.eq(sum, TOTAL_TROOPS);
    }

    function _nameKey(string memory name) private pure returns (bytes32) {
        bytes memory b = bytes(name);
        if (b.length < MIN_NAME || b.length > MAX_NAME) revert InvalidName();
        for (uint256 i = 0; i < b.length; i++) if (!_nameChar(b[i])) revert InvalidName();
        return _lowerHash(b);
    }

    function _nameChar(bytes1 c) private pure returns (bool) {
        return
            (c >= "a" && c <= "z") ||
            (c >= "A" && c <= "Z") ||
            (c >= "0" && c <= "9") ||
            c == " " ||
            c == "_" ||
            c == "-";
    }

    function _lowerHash(bytes memory b) private pure returns (bytes32) {
        bytes memory l = new bytes(b.length);
        for (uint256 i = 0; i < b.length; i++) {
            bytes1 c = b[i];
            l[i] = (c >= "A" && c <= "Z") ? bytes1(uint8(c) + 32) : c;
        }
        return keccak256(l);
    }

    function _registerPlayer(address p) private {
        if (!_isPlayer[p]) {
            _isPlayer[p] = true;
            _players.push(p);
        }
    }
}
