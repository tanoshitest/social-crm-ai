import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
const jwks = new Map<string, JWTVerifyGetKey>();
export async function verifyHumanJwt(
  token: string,
  supabaseUrl: string,
  resolver?: JWTVerifyGetKey,
) {
  const issuer = supabaseUrl.replace(/\/$/, '') + '/auth/v1';
  let key = resolver ?? jwks.get(issuer);
  if (!key) {
    key = createRemoteJWKSet(new URL(issuer + '/.well-known/jwks.json'));
    jwks.set(issuer, key);
  }
  const { payload } = await jwtVerify(token, key, {
    issuer,
    audience: 'authenticated',
    algorithms: ['ES256', 'RS256'],
  });
  if (!payload.sub || payload.role !== 'authenticated') throw new Error('Invalid human identity');
  return { userId: payload.sub, aal: String(payload.aal ?? 'aal1') };
}
