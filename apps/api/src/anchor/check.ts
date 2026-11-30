import { merkleProof, recordLeaf, rootFromProof } from '@credence/shared';

// True only if the record as it is NOW still leads to the anchored root.
export async function recordMatches(
  currentRecord: unknown,
  storedRecords: unknown[],
  position: number,
  anchoredRoot: string,
) {
  if (!currentRecord || position < 0 || position >= storedRecords.length) return false;
  const leaves = await Promise.all(storedRecords.map(record => recordLeaf(record)));
  const proof = await merkleProof(leaves, position);
  return (await rootFromProof(await recordLeaf(currentRecord), proof)) === anchoredRoot;
}