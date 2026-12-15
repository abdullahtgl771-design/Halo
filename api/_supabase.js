const PROJECT_URL = process.env.SUPABASE_URL || 'https://wvbtdilojsqnsqbcxpib.supabase.co';
function credentials() {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) throw new Error('SUPABASE_SECRET_KEY is not configured.');
  return { apikey: key, Authorization: 'Bearer ' + key };
}
async function readState(stateKey, fallback = {}) {
  const headers = credentials();
  const url = PROJECT_URL + '/rest/v1/nyxelle_app_state?state_key=eq.' + encodeURIComponent(stateKey) + '&select=state_value';
  const response = await fetch(url, { headers: { ...headers, Accept: 'application/json' }, cache: 'no-store' });
  if (!response.ok) throw new Error('Supabase state read failed (' + response.status + '): ' + (await response.text()).slice(0, 240));
  const rows = await response.json();
  return rows.length ? rows[0].state_value : fallback;
}
async function writeState(stateKey, value) {
  const headers = credentials();
  const response = await fetch(PROJECT_URL + '/rest/v1/nyxelle_app_state?on_conflict=state_key', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ state_key: stateKey, state_value: value, updated_at: new Date().toISOString() })
  });
  if (!response.ok) throw new Error('Supabase state write failed (' + response.status + '): ' + (await response.text()).slice(0, 240));
}
function backupObjectPath(name) {
  return 'nyxelle-backups/' + name;
}
async function writeBackup(name, rawJson) {
  const headers = credentials();
  const response = await fetch(PROJECT_URL + '/storage/v1/object/' + backupObjectPath(name).split('/').map(encodeURIComponent).join('/'), {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json', 'x-upsert': 'true' },
    body: rawJson
  });
  if (!response.ok) throw new Error('Supabase backup upload failed (' + response.status + '): ' + (await response.text()).slice(0, 240));
}
async function readBackup(name) {
  const headers = credentials();
  const response = await fetch(PROJECT_URL + '/storage/v1/object/' + backupObjectPath(name).split('/').map(encodeURIComponent).join('/'), {
    headers: { ...headers, Accept: 'application/json' },
    cache: 'no-store'
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('Supabase backup download failed (' + response.status + '): ' + (await response.text()).slice(0, 240));
  return response.json();
}
module.exports = { readState, writeState, writeBackup, readBackup };
