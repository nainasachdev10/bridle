import { client, routerAbi, SWAP_ROUTER, tokenAbi, TUSDC, TWETH } from "./chain";
import { realignCall, type VaultDetail } from "./read";
import { send } from "./wallet";

/** Free test tokens: 1 tWETH and 3,000 tUSDC. */
export async function faucet(account: `0x${string}`, step: (s: string) => void) {
  step("Minting tWETH…");
  await send({ address: TWETH, abi: tokenAbi, functionName: "mint", args: [account, 10n ** 18n] });
  step("Minting tUSDC…");
  await send({ address: TUSDC, abi: tokenAbi, functionName: "mint", args: [account, 3000n * 10n ** 6n] });
}

/** One swap that moves the pool back to the oracle price, so deposits and moves can run again. Testnet pools have
 * no arbitrageurs, so anyone may do this; it costs tokens only when the vault has liquidity on the way. */
export async function realign(account: `0x${string}`, d: VaultDetail, fee: number, tickSpacing: number, step: (s: string) => void) {
  const { tokenIn, paying, args } = realignCall(d, fee, tickSpacing);
  if (paying) {
    let balance = await client.readContract({ address: tokenIn, abi: tokenAbi, functionName: "balanceOf", args: [account] });
    if (balance === 0n) {
      await faucet(account, step);
      balance = tokenIn === TWETH ? 10n ** 18n : 3000n * 10n ** 6n; // not re-read: the public RPC can lag a block
    }
    step("Approving the swap…");
    await send({ address: tokenIn, abi: tokenAbi, functionName: "approve", args: [SWAP_ROUTER, balance] });
  }
  step("Moving the pool…");
  await send({ address: SWAP_ROUTER, abi: routerAbi, functionName: "swap", args });
  if (paying) {
    step("Clearing the approval…"); // leave no open allowance on the (unverified) test router
    await send({ address: tokenIn, abi: tokenAbi, functionName: "approve", args: [SWAP_ROUTER, 0n] });
  }
}
