import { openDB } from 'idb';
import { acceptBundle, type SignedBundle, type TrustBundle } from '@credence/shared';

const pinned: string = import.meta.env.VITE_REGISTRY_PUBLIC_KEY;

const open = () =>
  openDB('credence', 1, {
    upgrade: (db) => void db.createObjectStore('trust'),
  });

export async function loadTrust(): Promise<TrustBundle> {
  if (!pinned) throw new Error('VITE_REGISTRY_PUBLIC_KEY is not set');
  const db = await open();
  const cached: TrustBundle | undefined = await db.get('trust', 'bundle');
  try {
    const res = await fetch('/trust', { cache: 'no-store', signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error('Server unavailable');
    const next = await acceptBundle((await res.json()) as SignedBundle, pinned, cached);
    await db.put('trust', next, 'bundle');
    return next;
  } catch (err) {
    if (cached) return cached; // offline: the page shows how old this is
    throw new Error(`Connect once to download trust data. ${(err as Error).message}`);
  }
}
