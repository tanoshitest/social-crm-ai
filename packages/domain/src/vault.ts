const encoder = new TextEncoder();
function bytes(value: string) {
  return Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
}
function b64(value: Uint8Array) {
  return btoa(String.fromCharCode(...value));
}
async function importKey(base64: string) {
  const raw = bytes(base64);
  if (raw.length !== 32) throw new Error('Invalid vault key configuration');
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
export type SecretIdentity = {
  workspaceId: string;
  ownerId: string;
  provider: string;
  connectionId: string;
};
function aad(identity: SecretIdentity, version: string) {
  return encoder.encode(
    JSON.stringify([
      identity.workspaceId,
      identity.ownerId,
      identity.provider,
      identity.connectionId,
      version,
    ]),
  );
}
export async function seal(secret: string, key: string, version: string, identity: SecretIdentity) {
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: nonce, additionalData: aad(identity, version) },
    await importKey(key),
    encoder.encode(secret),
  );
  return { ciphertext: b64(new Uint8Array(encrypted)), nonce: b64(nonce), key_version: version };
}
export async function unseal(
  envelope: { ciphertext: string; nonce: string; key_version: string },
  keys: Record<string, string>,
  identity: SecretIdentity,
) {
  const key = keys[envelope.key_version];
  if (!key) throw new Error('Vault key version unavailable');
  const plain = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: bytes(envelope.nonce),
      additionalData: aad(identity, envelope.key_version),
    },
    await importKey(key),
    bytes(envelope.ciphertext),
  );
  return new TextDecoder().decode(plain);
}
