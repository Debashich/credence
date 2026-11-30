// Only a Merkle root is ever published. No personal data.
export interface Anchor {
  readonly name: 'log' | 'besu';
  publish(root: string): Promise<string>;
  confirm(root: string, ref: string): Promise<boolean>;
}