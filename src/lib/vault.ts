/**
 * Local vault: the recovery phrase never leaves the device. It is encrypted with
 * AES-256-GCM under a key derived from the user's password (PBKDF2-SHA256, 600k rounds).
 * Symmetric AES-256 keeps 128-bit strength against Grover's algorithm, so the vault is
 * post-quantum safe; signing uses ML-DSA-65 (FIPS 204).
 */
const KEY = "banyan.vault.v1";
const ITER = 600_000;

interface VaultBlob { v: 1; salt: string; iv: string; ct: string; address: string; name: string; createdAt: number }

const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));

async function deriveKey(password: string, salt: Uint8Array) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations: ITER },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export function hasVault() { return !!localStorage.getItem(KEY); }

export function vaultInfo(): { address: string; name: string; createdAt: number } | null {
  const raw = localStorage.getItem(KEY);
  if (!raw) return null;
  const v = JSON.parse(raw) as VaultBlob;
  return { address: v.address, name: v.name, createdAt: v.createdAt };
}

export async function saveVault(mnemonic: string, password: string, address: string, name: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(mnemonic)));
  const blob: VaultBlob = { v: 1, salt: b64(salt), iv: b64(iv), ct: b64(ct), address, name, createdAt: Date.now() };
  localStorage.setItem(KEY, JSON.stringify(blob));
}

export async function openVault(password: string): Promise<string> {
  const raw = localStorage.getItem(KEY);
  if (!raw) throw new Error("No account on this device");
  const v = JSON.parse(raw) as VaultBlob;
  const key = await deriveKey(password, unb64(v.salt));
  try {
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(v.iv) as BufferSource }, key, unb64(v.ct) as BufferSource);
    return new TextDecoder().decode(pt);
  } catch {
    throw new Error("That password didn't match. Please try again.");
  }
}

export function deleteVault() { localStorage.removeItem(KEY); }

export function passwordStrength(p: string): { score: 0 | 1 | 2 | 3 | 4; label: string } {
  let s = 0;
  if (p.length >= 10) s++;
  if (p.length >= 14) s++;
  if (/[A-Z]/.test(p) && /[a-z]/.test(p)) s++;
  if (/\d/.test(p) && /[^A-Za-z0-9]/.test(p)) s++;
  const labels = ["Too weak", "Weak", "Fair", "Good", "Strong"];
  return { score: s as 0 | 1 | 2 | 3 | 4, label: labels[s] };
}
