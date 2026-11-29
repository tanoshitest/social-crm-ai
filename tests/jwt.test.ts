import { beforeAll, describe, it, expect } from 'vitest';
import { generateKeyPair, SignJWT } from 'jose';
import { verifyHumanJwt } from '../apps/web/worker/jwt';
let privateKey: CryptoKey, publicKey: CryptoKey;
const url = 'https://fixture.supabase.co';
beforeAll(async () => {
  ({ privateKey, publicKey } = await generateKeyPair('ES256'));
});
async function sign({
  issuer = url + '/auth/v1',
  audience = 'authenticated',
  expiry = '2m',
  role = 'authenticated',
} = {}) {
  return new SignJWT({ role, aal: 'aal1' })
    .setProtectedHeader({ alg: 'ES256' })
    .setSubject('fixture-user')
    .setIssuer(issuer)
    .setAudience(audience)
    .setExpirationTime(expiry)
    .sign(privateKey);
}
describe('signed JWT verification', () => {
  it('accepts the expected signed human identity', async () => {
    expect(await verifyHumanJwt(await sign(), url, async () => publicKey)).toEqual({
      userId: 'fixture-user',
      aal: 'aal1',
    });
  });
  it('rejects a valid signature from the wrong issuer', async () => {
    await expect(
      verifyHumanJwt(
        await sign({ issuer: 'https://other.invalid/auth/v1' }),
        url,
        async () => publicKey,
      ),
    ).rejects.toThrow();
  });
  it('rejects wrong audience', async () => {
    await expect(
      verifyHumanJwt(await sign({ audience: 'different-resource' }), url, async () => publicKey),
    ).rejects.toThrow();
  });
  it('rejects expired tokens', async () => {
    await expect(
      verifyHumanJwt(await sign({ expiry: '-1h' }), url, async () => publicKey),
    ).rejects.toThrow();
  });
  it('rejects service role masquerading as human', async () => {
    await expect(
      verifyHumanJwt(await sign({ role: 'service_role' }), url, async () => publicKey),
    ).rejects.toThrow();
  });
  it('rejects a forged signature', async () => {
    const other = await generateKeyPair('ES256');
    await expect(verifyHumanJwt(await sign(), url, async () => other.publicKey)).rejects.toThrow();
  });
});
