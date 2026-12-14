const enc = new TextEncoder();

function b64url(bytes) {
  let s = '';
  const arr = new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(str) {
  const s = str.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(s + '='.repeat((4 - (s.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function sign(secret, msg) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(msg));
  return b64url(sig);
}

export async function makeCookie(secret, data, secure) {
  const payload = b64url(enc.encode(JSON.stringify(data)));
  const sig = await sign(secret, payload);
  const attrs = `Path=/; HttpOnly; SameSite=Lax; Max-Age=604800${secure ? '; Secure' : ''}`;
  return `sess=${payload}.${sig}; ${attrs}`;
}

export function readCookie(request, name = 'sess') {
  const raw = request.headers.get('Cookie') || '';
  for (const part of raw.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return rest.join('=');
  }
  return null;
}

export async function getSession(request, secret) {
  const value = readCookie(request);
  if (!value || !value.includes('.')) return null;
  const [payload, sig] = value.split('.');
  const expected = await sign(secret, payload);
  if (expected !== sig) return null;
  try {
    return JSON.parse(new TextDecoder().decode(fromB64url(payload)));
  } catch {
    return null;
  }
}

export function clearCookie(secure) {
  return `sess=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? '; Secure' : ''}`;
}
