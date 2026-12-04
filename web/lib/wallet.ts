import { useEffect, useSyncExternalStore } from "react";
import {
  BaseError,
  ContractFunctionRevertedError,
  createWalletClient,
  custom,
  hexToString,
  UserRejectedRequestError,
  type Abi,
  type Address,
  type ContractFunctionArgs,
  type ContractFunctionName,
} from "viem";
import { unichainSepolia } from "viem/chains";
import { client } from "./chain";

/** The browser wallet (MetaMask, Rabby, ...): EIP-1193, through viem only (no wagmi). */
type Eip1193 = {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>;
  on?(event: string, fn: (x: never) => void): void;
};
declare global {
  interface Window {
    ethereum?: Eip1193;
  }
}

type State = { account: Address | null; chainId: number | null };
let state: State = { account: null, chainId: null };
const subs = new Set<() => void>();
const set = (s: Partial<State>) => {
  state = { ...state, ...s };
  subs.forEach((f) => f());
};

let watching = false;
function watch(eth: Eip1193) {
  if (watching) return;
  watching = true;
  // only follow the wallet while connected here: after Disconnect, account switches in the wallet change nothing
  eth.on?.("accountsChanged", (a: string[]) => saved() && save({ account: (a[0] as Address) ?? null }));
  eth.on?.("chainChanged", (c: string) => saved() && save({ chainId: Number(c) }));
}

// Some wallets (Brave's, a locked MetaMask) pop up for ANY request, even the silent eth_accounts. So a page load never
// asks the wallet: the address and network from the last Connect are kept here, and the wallet is only called on a click.
const KEY = "bridle:wallet";
function saved(): State | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "null");
  } catch {
    return null;
  }
}
function save(s: Partial<State>) {
  set(s);
  try {
    if (state.account) localStorage.setItem(KEY, JSON.stringify(state));
    else localStorage.removeItem(KEY);
  } catch {}
}

export async function connect() {
  const eth = window.ethereum;
  if (!eth) throw new Error("No browser wallet found. Install MetaMask or Rabby, then reload.");
  watch(eth);
  const [account] = (await eth.request({ method: "eth_requestAccounts" })) as Address[];
  save({ account: account ?? null, chainId: Number(await eth.request({ method: "eth_chainId" })) });
  checked = true;
}

/** Forget the connection here, and ask the wallet to drop this site's permission (MetaMask supports it; others ignore it). */
export async function disconnect() {
  save({ account: null, chainId: null });
  await window.ethereum?.request({ method: "wallet_revokePermissions", params: [{ eth_accounts: {} }] }).catch(() => {});
}

/** Current wallet state, restored from the last Connect without calling the wallet (so nothing pops up on load). */
export function useWallet() {
  useEffect(() => {
    const s = saved();
    if (!s?.account || state.account) return;
    set(s);
    if (window.ethereum) watch(window.ethereum);
  }, []);
  const s = useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => state,
    () => state,
  );
  return { ...s, wrongChain: s.account !== null && s.chainId !== unichainSepolia.id };
}

/** A wallet client on Unichain Sepolia, switching (or adding) the network first if needed. */
let checked = false;
export async function walletClient() {
  if (!window.ethereum || !state.account) throw new Error("Connect a wallet first.");
  if (!checked) {
    // first transaction after a restore: confirm the account with the wallet now that the user clicked (silent if still
    // connected; unlocks or reconnects if not), so we never sign as an address the wallet no longer holds
    const [a] = (await window.ethereum.request({ method: "eth_requestAccounts" })) as Address[];
    save({ account: a ?? null, chainId: Number(await window.ethereum.request({ method: "eth_chainId" })) });
    if (!state.account) throw new Error("Connect a wallet first.");
    checked = true;
  }
  const w = createWalletClient({ account: state.account, chain: unichainSepolia, transport: custom(window.ethereum) });
  if (state.chainId !== unichainSepolia.id) {
    try {
      await w.switchChain({ id: unichainSepolia.id });
    } catch (e) {
      // 4902 = the wallet doesn't know this chain yet; anything else (e.g. the user cancelled) stops here
      if (!(e instanceof BaseError && e.walk((x) => (x as { code?: number }).code === 4902))) throw e;
      await w.addChain({ chain: unichainSepolia });
    }
    save({ chainId: unichainSepolia.id });
  }
  return w;
}

type Write<abi extends Abi, fn extends ContractFunctionName<abi, "nonpayable">> = {
  address: Address;
  abi: abi;
  functionName: fn;
  args: ContractFunctionArgs<abi, "nonpayable", fn>;
};

let last: `0x${string}` | null = null;
/** Hash of the most recent transaction this page sent, for an explorer link in the result message. */
export const lastTx = () => last;

/** Simulate first (so a revert shows its reason before the wallet opens), then send and wait for the receipt. */
export async function send<const abi extends Abi, fn extends ContractFunctionName<abi, "nonpayable">>(tx: Write<abi, fn>) {
  const w = await walletClient();
  // viem's generics don't survive the spread; the shape is checked by Write above
  const { request, result } = await simulateRetry(tx);
  const hash = await w.writeContract(request);
  last = hash;
  const receipt = await client.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error("The transaction reverted on chain.");
  return result as unknown;
}

/** Simulate only: what a call would return right now, or why it would revert. */
export async function simulate<const abi extends Abi, fn extends ContractFunctionName<abi, "nonpayable">>(tx: Write<abi, fn>) {
  return (await simulateRetry(tx)).result as unknown;
}

/** The public RPC is load-balanced: a node a block behind can miss the approve we just waited for, so retry once. */
function simulateRetry(tx: object) {
  const sim = () => client.simulateContract({ ...tx, account: state.account! } as never);
  return sim().catch(() => new Promise((r) => setTimeout(r, 3000)).then(sim));
}

const PLAIN: Record<string, string> = {
  OutOfBand: "The pool price is too far from the oracle price right now, so this is paused.",
  OracleStale: "The price feed hasn't updated recently enough, so this is paused. Withdrawals still work.",
  SafeModeOn: "This vault has stopped. Only withdrawals work now.",
  CapacityExceeded: "The vault is full. Its capacity grows with each epoch that beats holding.",
  FirstDepositTooSmall: "The first deposit into a vault has to be bigger. Try a larger amount.",
  Slippage: "The price moved while you were signing. Try again.",
  ZeroShares: "That amount is too small to be worth a share.",
  NotCurator: "Only this vault's curator can do that.",
  CuratorNotActive: "The curator has to lock their bond before they can queue moves.",
  IntentExpired: "The signed move expired. Sign it again.",
  BadNonce: "That signature was already used. Sign again.",
  BadSignature: "The signature doesn't match the curator.",
  EpochNotOver: "This epoch hasn't ended yet.",
  NothingToClose: "There's nothing to score: the vault is empty.",
  NothingQueued: "No move is queued.",
};

/** One sentence a person can act on, from whatever a wallet or contract call threw. */
export function reason(e: unknown): string {
  if (e instanceof BaseError) {
    if (e.walk((x) => x instanceof UserRejectedRequestError)) return "You cancelled it in your wallet.";
    const r = e.walk((x) => x instanceof ContractFunctionRevertedError);
    if (r instanceof ContractFunctionRevertedError && r.data) {
      const name = r.data.errorName;
      if (name === "MandateViolation") {
        const term = hexToString(r.data.args?.[0] as `0x${string}`, { size: 32 }).replace(/\0/g, "");
        return `That breaks the curator's mandate: ${term}.`;
      }
      return PLAIN[name] ?? name;
    }
    return e.shortMessage;
  }
  return e instanceof Error ? e.message : String(e);
}
