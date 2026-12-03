const encoder = new TextEncoder();

function base64(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes));
}

function unbase64(value: string): Uint8Array {
  return Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
}

async function tokenKey(secret: string): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey("raw", encoder.encode(secret), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: encoder.encode("sendwise-instagram-token-v1"), info: encoder.encode("aes-gcm") }, material, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

export async function encryptToken(token: string, secret: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await tokenKey(secret), encoder.encode(token));
  return `v1.${base64(iv)}.${base64(new Uint8Array(encrypted))}`;
}

export async function decryptToken(cipher: string, secret: string): Promise<string> {
  const parts = cipher.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") throw new Error("Reconnect Instagram to refresh your access.");
  try {
    const iv = Uint8Array.from(unbase64(parts[1]));
    const ciphertext = Uint8Array.from(unbase64(parts[2]));
    const clear = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, await tokenKey(secret), ciphertext);
    return new TextDecoder().decode(clear);
  } catch { throw new Error("Reconnect Instagram to refresh your access."); }
}
