// Explicit, server-only administrative tool. No default password and no outbound email.
import { randomUUID } from 'node:crypto';
const { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: secret, ADMIN_USER_ID: id } = process.env;
if (!url || !secret || !id)
  throw new Error('SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and confirmed ADMIN_USER_ID required');
const headers = {
  apikey: secret,
  Authorization: 'Bearer ' + secret,
  'Content-Type': 'application/json',
};
const user = await fetch(url + '/auth/v1/admin/users/' + id, { headers });
if (!user.ok) throw new Error('Auth user not found');
const insert = await fetch(url + '/rest/v1/platform_admins', {
  method: 'POST',
  headers: { ...headers, Prefer: 'resolution=ignore-duplicates' },
  body: JSON.stringify({ user_id: id }),
});
if (!insert.ok) throw new Error('Cannot bootstrap admin');
const audit = await fetch(url + '/rest/v1/audit_events', {
  method: 'POST',
  headers,
  body: JSON.stringify({
    actor_id: id,
    actor_type: 'system',
    action: 'platform_admin.bootstrap',
    object_id: id,
    request_id: randomUUID(),
  }),
});
if (!audit.ok) throw new Error('Bootstrap audit failed; reconcile before use');
console.log('Platform admin bootstrapped. MFA enrollment is required before admin access.');
