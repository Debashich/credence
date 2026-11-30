// Stores the root as transaction data. The local demo network must allow zero-gas transactions.
import { JsonRpcProvider, Wallet, hexlify } from 'ethers';
import { fromB64u, toB64u } from '@credence/shared';
import type { Anchor } from './types.js';

function rootData(root: string) {
  const bytes = fromB64u(root);
  if (bytes.length !== 32 || toB64u(bytes) !== root) {
    throw new Error('Anchor root must be a canonical 32-byte base64url value');
  }
  return hexlify(bytes);
}

export class BesuAnchor implements Anchor {
  readonly name = 'besu' as const;
  private readonly provider: JsonRpcProvider;
  private readonly wallet: Wallet;

  constructor(url: string, privateKey: string) {
    if (!url) throw new Error('BESU_URL is required');
    if (!privateKey) throw new Error('BESU_PRIVATE_KEY is required');
    this.provider = new JsonRpcProvider(url);
    this.wallet = new Wallet(privateKey, this.provider);
  }

  async publish(root: string) {
    const tx = await this.wallet.sendTransaction({
      to: this.wallet.address,
      data: rootData(root),
      type: 0,
      gasPrice: 0n,
      gasLimit: 30_000n,
    });
    const receipt = await tx.wait(1, 30_000);
    if (!receipt || receipt.status !== 1) throw new Error('Besu anchor transaction failed');
    return tx.hash;
  }

  async confirm(root: string, ref: string) {
    const [transaction, receipt] = await Promise.all([
      this.provider.getTransaction(ref),
      this.provider.getTransactionReceipt(ref),
    ]);
    return receipt?.status === 1
      && transaction?.from.toLowerCase() === this.wallet.address.toLowerCase()
      && transaction.to?.toLowerCase() === this.wallet.address.toLowerCase()
      && transaction.data === rootData(root);
  }
}