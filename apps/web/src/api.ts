export const session = {
  token: () => sessionStorage.getItem('token'),
  role: () => sessionStorage.getItem('role') ?? '',
  save(token: string, role: string) {
    sessionStorage.setItem('token', token);
    sessionStorage.setItem('role', role);
  },
  clear: () => sessionStorage.clear(),
};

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
