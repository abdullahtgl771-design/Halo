const crypto = require('crypto');
const { put, get } = require('@vercel/blob');

const MAX_BACKUP_BYTES = 3.5 * 1024 * 1024;
const recentRequests = new Map();

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}
function normalizeCode(value) {
  const code = String(value || '').toUpperCase().replace(/[^A-F0-9]/g, '');
  return /^[A-F0-9]{32}$/.test(code) ? code : '';
}
function codePath(code) {
  return 'nyxelle-backups/' + crypto.createHash('sha256').update(code).digest('hex') + '.json';
}
function rateLimited(req) {
  const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
  const now = Date.now();
  const state = recentRequests.get(ip) || { start: now, count: 0 };
  if (now - state.start > 60_000) { state.start = now; state.count = 0; }
  state.count += 1;
  recentRequests.set(ip, state);
  if (recentRequests.size > 5000) recentRequests.clear();
  return state.count > 40;
}
async function readPrivateBlob(pathname) {
  const result = await get(pathname, { access: 'private' });
  if (!result || result.statusCode !== 200 || !result.stream) return null;
  const chunks = [];
  let total = 0;
  for await (const chunk of result.stream) {
    total += chunk.length;
    if (total > MAX_BACKUP_BYTES) throw new Error('Backup file is too large.');
    chunks.push(Buffer.from(chunk));
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  if (rateLimited(req)) return send(res, 429, { error: 'Too many backup requests. Please wait a minute and try again.' });
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const action = body.action;
    const rawData = JSON.stringify(body.data || {});
    if (action === 'create') {
      if (Buffer.byteLength(rawData, 'utf8') > MAX_BACKUP_BYTES) return send(res, 413, { error: 'Your chat backup is too large. Remove some older chats and try again.' });
      const recoveryCode = crypto.randomBytes(16).toString('hex').toUpperCase();
      await put(codePath(recoveryCode), rawData, { access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json' });
      return send(res, 200, { recoveryCode: 'NX-' + recoveryCode.match(/.{1,4}/g).join('-') });
    }
    const recoveryCode = normalizeCode(body.recoveryCode);
    if (!recoveryCode) return send(res, 400, { error: 'A valid recovery code is required.' });
    const pathname = codePath(recoveryCode);
    if (action === 'save') {
      if (Buffer.byteLength(rawData, 'utf8') > MAX_BACKUP_BYTES) return send(res, 413, { error: 'Your chat backup is too large. Remove some older chats and try again.' });
      await put(pathname, rawData, { access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json' });
      return send(res, 200, { ok: true });
    }
    if (action === 'restore') {
      let data;
      try { data = await readPrivateBlob(pathname); } catch (error) { if (error.status === 404) data = null; else throw error; }
      if (!data) return send(res, 404, { error: 'No backup was found for that recovery code.' });
      return send(res, 200, { data });
    }
    return send(res, 400, { error: 'Unknown backup action.' });
  } catch (error) {
    console.error('Nyxelle backup error:', error.message);
    return send(res, 500, { error: 'Backup service is temporarily unavailable. Please try again later.' });
  }
};
