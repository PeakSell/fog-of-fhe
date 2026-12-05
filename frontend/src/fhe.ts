import { initSDK, createInstance, SepoliaConfig, type FhevmInstance } from "@zama-fhe/relayer-sdk/web";
import { getAddress, type Signer } from "ethers";

const SEPOLIA_RPC = "https://ethereum-sepolia-rpc.publicnode.com";

let instancePromise: Promise<FhevmInstance> | null = null;

/** Loads the WASM and connects to the Zama relayer once. */
export function getFhe(): Promise<FhevmInstance> {
  if (!instancePromise) {
    instancePromise = (async () => {
      await initSDK();
      // Read Zama's on-chain config straight from a Sepolia RPC, so encryption works no matter
      // which network or wallet (MetaMask, Rabby…) the browser extension is pointed at.
      return createInstance({ ...SepoliaConfig, network: SEPOLIA_RPC });
    })();
    instancePromise.catch(() => (instancePromise = null));
  }
  return instancePromise;
}

/** Encrypts the five fronts in the browser. Returns handles + one proof. */
export async function encryptArmy(contract: string, user: string, troops: number[]) {
  const fhe = await getFhe();
  const input = fhe.createEncryptedInput(getAddress(contract), getAddress(user));
  for (const t of troops) input.add8(t);
  const enc = await input.encrypt();
  return { handles: enc.handles.slice(0, 5), proof: enc.inputProof };
}

/** Asks the KMS for the public result of a battle (anyone can do this). */
export async function publicDecryptBattle(handles: string[]) {
  const fhe = await getFhe();
  return fhe.publicDecrypt(handles);
}

// One signature per session lets the owner read their own encrypted values.
let session: { keypair: { publicKey: string; privateKey: string }; signature: string; start: number; user: string } | null = null;
const DAYS = 1;

export async function userDecrypt(contract: string, signer: Signer, handles: string[]) {
  const fhe = await getFhe();
  const user = getAddress(await signer.getAddress());
  contract = getAddress(contract);
  if (!session || session.user !== user) {
    const keypair = fhe.generateKeypair();
    const start = Math.floor(Date.now() / 1000);
    const eip712 = fhe.createEIP712(keypair.publicKey, [contract], start, DAYS);
    const signature = await signer.signTypedData(
      eip712.domain as any,
      { UserDecryptRequestVerification: eip712.types.UserDecryptRequestVerification as any },
      eip712.message as any,
    );
    session = { keypair, signature, start, user };
  }
  const res = await fhe.userDecrypt(
    handles.map((handle) => ({ handle, contractAddress: contract })),
    session.keypair.privateKey,
    session.keypair.publicKey,
    session.signature.replace("0x", ""),
    [contract],
    user,
    session.start,
    DAYS,
  );
  return handles.map((h) => (res as Record<string, unknown>)[h]);
}
