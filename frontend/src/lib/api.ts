export type Creds = { user: string; fingerprint: string; tenancy: string; region: string; private_key: string; timezone: string }

export class ApiError extends Error {
  status: number
  code?: string
  constructor(message: string, status: number, code?: string) { super(message); this.status = status; this.code = code }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { ...init, headers: { 'content-type': 'application/json', ...init?.headers } })
  const data = await res.json().catch(() => null)
  if (!res.ok || data?.success === false) throw new ApiError(data?.error ?? res.statusText, res.status, data?.code)
  return data as T
}

export const get = <T>(path: string) => request<T>(path)
export const post = <T>(path: string, body: unknown = {}) => request<T>(path, { method: 'POST', body: JSON.stringify(body) })

/** Parses the text of an OCI `~/.oci/config` file (and a bare PEM) into credential fields. */
export function parseOciConfig(text: string): Partial<Creds> {
  const out: Partial<Creds> = {}
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*(user|fingerprint|tenancy|region)\s*=\s*(.+?)\s*$/)
    if (m) out[m[1] as 'user'] = m[2]
  }
  const pem = text.match(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]+?-----END [A-Z ]*PRIVATE KEY-----/)
  if (pem) out.private_key = pem[0]
  return out
}
