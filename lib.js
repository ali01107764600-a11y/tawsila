const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const UPLOADS = path.join(__dirname, 'uploads');
fs.mkdirSync(UPLOADS, { recursive: true });

const sessions = new Map();

function newSession(data) {
  const token = crypto.randomBytes(18).toString('hex');
  sessions.set(token, data);
  return token;
}
function getSession(req) {
  const raw = req.headers.cookie || '';
  const m = raw.match(/sess=([a-f0-9]+)/);
  if (!m) return null;
  return sessions.get(m[1]) || null;
}
function sessionToken(req) {
  const m = (req.headers.cookie || '').match(/sess=([a-f0-9]+)/);
  return m ? m[1] : null;
}
function killSession(req) {
  const t = sessionToken(req);
  if (t) sessions.delete(t);
}

function send(res, status, body, headers = {}) {
  const h = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', ...headers };
  res.writeHead(status, h);
  res.end(body);
}
function redirect(res, location, cookie) {
  const headers = { Location: location };
  if (cookie) headers['Set-Cookie'] = cookie;
  res.writeHead(303, headers);
  res.end();
}
function notFound(res) {
  send(res, 404, '<!doctype html><html lang="ar" dir="rtl"><body style="font-family:sans-serif;text-align:center;padding:60px">الصفحة مش موجودة · <a href="/">الرئيسية</a></body></html>');
}

function readBody(req, limit = 10 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(new Error('too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function parseForm(req, buf) {
  const ct = req.headers['content-type'] || '';
  if (ct.includes('application/x-www-form-urlencoded')) {
    const out = {};
    for (const [k, v] of new URLSearchParams(buf.toString('utf8'))) out[k] = v;
    return { fields: out, files: {} };
  }
  if (!ct.includes('multipart/form-data')) return { fields: {}, files: {} };
  const bm = ct.match(/boundary=(?:"([^"]+)"|([^;]+))/);
  if (!bm) return { fields: {}, files: {} };
  const boundary = Buffer.from('--' + (bm[1] || bm[2]));
  const fields = {};
  const files = {};
  let idx = buf.indexOf(boundary);
  while (idx !== -1) {
    const start = idx + boundary.length;
    const next = buf.indexOf(boundary, start);
    if (next === -1) break;
    let part = buf.slice(start, next);
    if (part.slice(0, 2).toString() === '\r\n') part = part.slice(2);
    if (part.slice(-2).toString() === '\r\n') part = part.slice(0, -2);
    const sep = part.indexOf('\r\n\r\n');
    if (sep !== -1) {
      const head = part.slice(0, sep).toString('utf8');
      const data = part.slice(sep + 4);
      const nameM = head.match(/name="([^"]*)"/);
      const fileM = head.match(/filename="([^"]*)"/);
      if (nameM) {
        const name = nameM[1];
        if (fileM && fileM[1]) {
          if (data.length > 0) {
            const ext = (path.extname(fileM[1]) || '.jpg').toLowerCase().replace(/[^.a-z0-9]/g, '');
            const fname = crypto.randomBytes(8).toString('hex') + ext;
            fs.writeFileSync(path.join(UPLOADS, fname), data);
            files[name] = fname;
          }
        } else {
          fields[name] = data.toString('utf8');
        }
      }
    }
    idx = next;
  }
  return { fields, files };
}

function serveStatic(res, filePath, type) {
  fs.readFile(filePath, (err, data) => {
    if (err) return notFound(res);
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'public, max-age=60' });
    res.end(data);
  });
}

module.exports = { newSession, getSession, sessionToken, killSession, send, redirect, notFound, readBody, parseForm, serveStatic, UPLOADS };
