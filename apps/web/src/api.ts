import { useEffect, useState } from 'react';

export const OFFICER_SWITCH_ROLES = ['reviewer', 'approver', 'issuer'] as const;
export type OfficerSwitchRole = (typeof OFFICER_SWITCH_ROLES)[number];

export const ROLE_CHANGE_EVENT = 'credence:role-changed';
const VAULT_KEY = 'officerTokens';

export function isSwitchableOfficerRole(role: string): role is OfficerSwitchRole {
  return (OFFICER_SWITCH_ROLES as readonly string[]).includes(role);
}

function readVault(): Partial<Record<OfficerSwitchRole, string>> {
  try {
    const raw = sessionStorage.getItem(VAULT_KEY);
    return raw ? (JSON.parse(raw) as Partial<Record<OfficerSwitchRole, string>>) : {};
  } catch {
    return {};
  }
}

function writeVault(vault: Partial<Record<OfficerSwitchRole, string>>) {
  sessionStorage.setItem(VAULT_KEY, JSON.stringify(vault));
}

function notifyRoleChange() {
  window.dispatchEvent(new Event(ROLE_CHANGE_EVENT));
}

export const session = {
  token: () => sessionStorage.getItem('token'),
  role: () => sessionStorage.getItem('role') ?? '',
  save(token: string, role: string) {
    sessionStorage.setItem('token', token);
    sessionStorage.setItem('role', role);
    if (isSwitchableOfficerRole(role)) {
      const vault = readVault();
      vault[role] = token;
      writeVault(vault);
    } else {
      sessionStorage.removeItem(VAULT_KEY);
    }
    notifyRoleChange();
  },
  savedRoles(): OfficerSwitchRole[] {
    const vault = readVault();
    return OFFICER_SWITCH_ROLES.filter((r) => Boolean(vault[r]));
  },
  switchRole(targetRole: OfficerSwitchRole): boolean {
    const vault = readVault();
    const token = vault[targetRole];
    if (!token) return false;
    sessionStorage.setItem('token', token);
    sessionStorage.setItem('role', targetRole);
    notifyRoleChange();
    return true;
  },
  clear() {
    sessionStorage.clear();
    notifyRoleChange();
  },
};

export function useSession() {
  const [state, setState] = useState(() => ({
    token: session.token(),
    role: session.role(),
    savedRoles: session.savedRoles(),
  }));

  useEffect(() => {
    const sync = () =>
      setState({
        token: session.token(),
        role: session.role(),
        savedRoles: session.savedRoles(),
      });
    window.addEventListener(ROLE_CHANGE_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(ROLE_CHANGE_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  return state;
}

async function request(path: string, method: string, body?: unknown) {
  const token = session.token();
  const res = await fetch(path, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401 && token) {
    session.clear();
    location.assign('/login');
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error ?? res.statusText);
  }
  return res;
}

export const get = async <T,>(path: string): Promise<T> =>
  (await request(path, 'GET')).json();

export const post = async <T,>(path: string, body?: unknown): Promise<T> =>
  (await request(path, 'POST', body)).json();

export async function downloadPdf(id: string) {
  const blob = await (await request(`/documents/${id}/pdf`, 'GET')).blob();
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'),
    { href: url, download: `certificate-${id}.pdf` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface Doc {
  id: string;
  status: string;
  fields: Record<string, string>;
  createdAt: string;
  signatures?: {
    id: string; role: string; keyId: string; signedAt: string; voidedAt: string | null;
  }[];
}
