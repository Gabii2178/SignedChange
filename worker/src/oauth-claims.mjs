// Provider issuer rules. No network and no secrets.
const MSA = '9188040d-6c67-4c5b-b112-36a304b66dad';

export function microsoftTenant(env) {
  const tenant = String((env && env.MICROSOFT_TENANT) || 'common').trim().toLowerCase();
  if (tenant === 'common' || tenant === 'organizations' || tenant === 'consumers') return tenant;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(tenant)) return tenant;
  return '';
}

function guid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value);
}

export function issuerOk(env, provider, payload, fixture) {
  const iss = payload && typeof payload.iss === 'string' ? payload.iss : '';
  if (provider === 'google') return fixture ? iss === 'https://fixture.signedchange.test/google' : (iss === 'https://accounts.google.com' || iss === 'accounts.google.com');
  if (provider === 'apple') return fixture ? iss === 'https://fixture.signedchange.test/apple' : iss === 'https://appleid.apple.com';
  const tid = String(payload && payload.tid || '').toLowerCase();
  if (!guid(tid)) return false;
  const tenant = microsoftTenant(env) || 'common';
  let policy = false;
  if (tenant === 'common') policy = true;
  else if (tenant === 'organizations') policy = tid !== MSA;
  else if (tenant === 'consumers') policy = tid === MSA;
  else policy = tid === tenant;
  if (!policy) return false;
  if (payload.ver != null && payload.ver !== '2.0') return false;
  if (fixture) return iss === 'https://fixture.signedchange.test/microsoft';
  return iss === 'https://login.microsoftonline.com/' + tid + '/v2.0';
}
