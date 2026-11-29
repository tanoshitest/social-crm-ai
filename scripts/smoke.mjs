const origin = process.env.APP_ORIGIN;
const sha = process.env.RELEASE_SHA ?? process.env.EXPECTED_SHA;
if (!origin || !sha) throw new Error('APP_ORIGIN and expected SHA required');
for (const path of ['/api/health', '/api/version']) {
  const response = await fetch(origin + path, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(path + ' failed');
  const body = await response.json();
  if (body.sha !== sha) throw new Error('Deployed SHA does not match expected commit');
  if (!response.headers.get('cache-control')?.includes('no-store'))
    throw new Error('API caching unsafe');
}
const missing = await fetch(origin + '/api/not-a-route');
if (missing.status !== 404 || !missing.headers.get('content-type')?.includes('json'))
  throw new Error('API routing regression');
const spa = await fetch(origin + '/demo/crm');
if (!spa.ok || !spa.headers.get('content-type')?.includes('html'))
  throw new Error('Deep SPA route failed');
const unauth = await fetch(origin + '/api/v1/cases');
if (unauth.status !== 401) throw new Error('Unauthenticated access must be blocked');
console.log('Smoke PASS: deployed SHA, API/SPA routing, no-store, authentication');
