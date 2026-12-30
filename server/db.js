const { DatabaseSync } = require('node:sqlite'), bcrypt = require('bcryptjs'), crypto = require('crypto'), fs = require('fs'), path = require('path');
const P = require('./proto-data');
const DB_FILE = process.env.VERCEL ? '/tmp/civictech.db' : path.join(__dirname, '..', 'civictech.db');
const SECRET = process.env.CTI_SECRET || 'cti-dev-secret-change-me';
const sha = s => crypto.createHmac('sha256', SECRET).update(s).digest('hex').toUpperCase().match(/.{1,8}/g).slice(0, 6).join('-');
const SLA_DAYS = { ward: 7, city: 14, state: 14 };
const DEFAULTS = { points: { ward: 100, city: 250, state: 500 }, tiers: [{ pts: 100, pct: 2 }, { pts: 300, pct: 5 }, { pts: 600, pct: 10 }], cap: 10 };

function open() {
  const db = new DatabaseSync(DB_FILE); db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;');
  db.exec(`
  CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN('citizen','official','admin')), dept_code TEXT, verified INTEGER DEFAULT 1, civic_points INTEGER DEFAULT 0, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE IF NOT EXISTS departments(code TEXT PRIMARY KEY, name TEXT NOT NULL, domain TEXT, scale TEXT, sla_days INTEGER DEFAULT 14);
  CREATE TABLE IF NOT EXISTS pitches(id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), title TEXT, team TEXT, type TEXT, dept_code TEXT REFERENCES departments(code),
    trust TEXT, bottleneck TEXT, solution TEXT, checks TEXT, status TEXT DEFAULT 'triage', decision_note TEXT, created_at TEXT, sla_due TEXT, decided_at TEXT, decided_by INTEGER);
  CREATE TABLE IF NOT EXISTS attachments(id INTEGER PRIMARY KEY, pitch_id TEXT REFERENCES pitches(id) ON DELETE CASCADE, kind TEXT, path TEXT, original_name TEXT, mime TEXT, size INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY, pitch_id TEXT REFERENCES pitches(id) ON DELETE CASCADE, user_id INTEGER, role TEXT, kind TEXT, body TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE IF NOT EXISTS points_ledger(id INTEGER PRIMARY KEY, user_id INTEGER, pitch_id TEXT UNIQUE, points INTEGER, reason TEXT, revoked INTEGER DEFAULT 0, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE IF NOT EXISTS tax_vouchers(id INTEGER PRIMARY KEY, user_id INTEGER, hash TEXT UNIQUE, points INTEGER, rebate_pct INTEGER, project_ids TEXT, revoked INTEGER DEFAULT 0, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE IF NOT EXISTS certificates(id INTEGER PRIMARY KEY, pitch_id TEXT UNIQUE REFERENCES pitches(id) ON DELETE CASCADE, hash TEXT UNIQUE, issued_by INTEGER, issued_at TEXT DEFAULT CURRENT_TIMESTAMP, revoked INTEGER DEFAULT 0);
  CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT);`);
  return db;
}

function seed(db) {
  const set = db.prepare('INSERT OR IGNORE INTO settings VALUES(?,?)');
  for (const k in DEFAULTS) set.run(k, JSON.stringify(DEFAULTS[k]));
  const dep = db.prepare('INSERT OR IGNORE INTO departments VALUES(?,?,?,?,?)');
  Object.values(P.BY_CODE).forEach(d => dep.run(d.code, d.name, d.domain, d.scale, SLA_DAYS[d.scale]));
  const user = (email, name, pw, role, dept, pts) => db.prepare('INSERT OR IGNORE INTO users(email,name,password_hash,role,dept_code,civic_points) VALUES(?,?,?,?,?,?)').run(email, name, bcrypt.hashSync(pw, 10), role, dept, pts);
  user('citizen@demo.in', 'Team Pathfinder', 'Citizen@123', 'citizen', null, 0);
  user('official@demo.in', 'Nodal Officer, GRV-07', 'Official@123', 'official', 'DEPT-GRV-07', 0);
  user('admin@demo.in', 'Super Admin', 'Admin@123', 'admin', null, 0);
  user('anvay@demo.in', 'Anvay Labs', crypto.randomBytes(9).toString('hex'), 'citizen', null, 0);
  const uid = e => db.prepare('SELECT id FROM users WHERE email=?').get(e).id;
  const owner = { 'CTI-2026-0412': 'citizen@demo.in', 'CTI-2026-0587': 'anvay@demo.in', 'CTI-2026-0731': 'citizen@demo.in' };
  const ins = db.prepare('INSERT OR IGNORE INTO pitches VALUES(@id,@user_id,@title,@team,@type,@dept_code,@trust,@bottleneck,@solution,@checks,@status,@note,@created_at,@sla_due,@decided_at,@decided_by)');
  const off = uid('official@demo.in');
  P.SEED.forEach(s => {
    const d = P.BY_CODE[s.deptCode], pts = DEFAULTS.points[d.scale];
    ins.run({ id: s.id, user_id: uid(owner[s.id]), title: s.title, team: s.team, type: s.type, dept_code: s.deptCode, trust: s.trust, bottleneck: s.bottleneck, solution: s.solution,
      checks: JSON.stringify({ lowbw: 1, mobile: 1, zero: 1 }), status: 'implemented', note: 'Adopted for pilot deployment.', created_at: s.date, sla_due: s.date, decided_at: s.date, decided_by: off });
    db.prepare('INSERT OR IGNORE INTO certificates(pitch_id,hash,issued_by,issued_at) VALUES(?,?,?,?)').run(s.id, sha(s.id + s.title + s.deptCode), off, s.date);
    if (db.prepare('INSERT OR IGNORE INTO points_ledger(user_id,pitch_id,points,reason) VALUES(?,?,?,?)').run(uid(owner[s.id]), s.id, pts, `Implemented: ${d.scale} scale`).changes)
      db.prepare('UPDATE users SET civic_points=civic_points+? WHERE id=?').run(pts, uid(owner[s.id]));
  });
  const due = new Date(Date.now() + 9 * 864e5).toISOString();
  ins.run({ id: 'CTI-2026-0845', user_id: uid('citizen@demo.in'), title: 'Offline-first Complaint Tracker', team: 'Team Pathfinder', type: 'Student Team', dept_code: 'DEPT-GRV-07', trust: P.TRUST[0],
    bottleneck: 'Citizens cannot see the status of a complaint without logging in and waiting for a slow page.', solution: 'A 30 KB status page that works from an SMS link and caches the last known state.',
    checks: JSON.stringify({ lowbw: 1, mobile: 1, zero: 0 }), status: 'triage', note: null, created_at: new Date(Date.now() - 5 * 864e5).toISOString(), sla_due: due, decided_at: null, decided_by: null });
}

if (require.main === module) {
  if (process.argv.includes('--reset')) ['', '-wal', '-shm'].forEach(x => fs.rmSync(DB_FILE + x, { force: true }));
  const db = open(); seed(db); console.log('Database ready:', DB_FILE);
}
module.exports = { open, seed, sha, SLA_DAYS, DEFAULTS, SECRET };
```[cite: 8]

---

### 2. Paste into `server/index.js`
*(This also removes the duplicate `app.listen` at the bottom that would have crashed on Vercel.)*

```js
const express = require('express'), jwt = require('jsonwebtoken'), bcrypt = require('bcryptjs'), multer = require('multer'), path = require('path'), fs = require('fs');
const { open, seed, sha, SLA_DAYS, SECRET } = require('./db');
const P = require('./proto-data');
const db = open(); seed(db);
const UP = process.env.VERCEL ? '/tmp/uploads' : path.join(__dirname, '..', 'uploads'); fs.mkdirSync(UP, { recursive: true });
const app = express(); app.use(express.json({ limit: '1mb' })); app.use(express.static(path.join(__dirname, '..', 'public')));

/* ---------- helpers ---------- */
const H = fn => (q, r, n) => Promise.resolve().then(() => fn(q, r, n)).catch(e => r.status(e.status || 500).json({ error: e.message }));
const fail = (status, message) => { const e = new Error(message); e.status = status; throw e; };
const cfg = k => JSON.parse(db.prepare('SELECT value FROM settings WHERE key=?').get(k).value);
const pubUser = u => u && ({ id: u.id, email: u.email, name: u.name, role: u.role, dept_code: u.dept_code, verified: !!u.verified, civic_points: u.civic_points });
const auth = (...roles) => (q, r, n) => {
  const t = (q.headers.authorization || '').replace('Bearer ', '') || q.query.t;
  try { q.user = db.prepare('SELECT * FROM users WHERE id=?').get(jwt.verify(t, SECRET).id); } catch { return r.status(401).json({ error: 'Please sign in.' }); }
  if (!q.user) return r.status(401).json({ error: 'Please sign in.' });
  if (roles.length && !roles.includes(q.user.role)) return r.status(403).json({ error: 'Not allowed for your role.' });
  if (q.user.role === 'official' && !q.user.verified) return r.status(403).json({ error: 'Your official account is awaiting admin verification.' });
  n();
};
const tierFor = pts => { const t = cfg('tiers').filter(x => pts >= x.pts).pop(); return Math.min(t ? t.pct : 0, cfg('cap')); };
const canSee = (u, p) => u.role === 'admin' || (u.role === 'citizen' && p.user_id === u.id) || (u.role === 'official' && p.dept_code === u.dept_code);
const getPitch = id => db.prepare('SELECT p.*,d.name dept_name,d.scale,u.name owner_name FROM pitches p JOIN departments d ON d.code=p.dept_code JOIN users u ON u.id=p.user_id WHERE p.id=?').get(id);
const full = p => ({ ...p, checks: JSON.parse(p.checks || '{}'),
  attachments: db.prepare('SELECT id,pitch_id,kind,original_name,mime,size,created_at FROM attachments WHERE pitch_id=?').all(p.id),
  messages: db.prepare('SELECT m.*,u.name author FROM messages m LEFT JOIN users u ON u.id=m.user_id WHERE pitch_id=? ORDER BY m.id').all(p.id),
  certificate: db.prepare('SELECT * FROM certificates WHERE pitch_id=? AND revoked=0').get(p.id) || null });
const say = (pid, u, kind, body) => body && db.prepare('INSERT INTO messages(pitch_id,user_id,role,kind,body) VALUES(?,?,?,?,?)').run(pid, u.id, u.role, kind, body);

/* ---------- uploads (images + project files, validated) ---------- */
const IMG = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
const DOC = ['.pdf', '.zip', '.txt', '.md', '.json'];
const upload = multer({ storage: multer.diskStorage({ destination: UP, filename: (q, f, cb) => cb(null, Date.now() + '-' + Math.random().toString(36).slice(2, 8) + path.extname(f.originalname).toLowerCase()) }),
  limits: { fileSize: 8 * 1024 * 1024, files: 8 },
  fileFilter: (q, f, cb) => { const x = path.extname(f.originalname).toLowerCase();
    if (f.fieldname === 'images' ? (IMG[x] && f.mimetype.startsWith('image/')) : DOC.includes(x)) cb(null, true);
    else cb(Object.assign(new Error(f.fieldname === 'images' ? `${f.originalname}: images must be PNG, JPG or WebP.` : `${f.originalname}: files must be PDF, ZIP, TXT, MD or JSON.`), { status: 400 })); } }).fields([{ name: 'images', maxCount: 5 }, { name: 'files', maxCount: 3 }]);
const up = (q, r, n) => upload(q, r, e => e ? r.status(e.status || 400).json({ error: e.code === 'LIMIT_FILE_SIZE' ? 'Each file must be 8 MB or smaller.' : e.message }) : n());
const saveFiles = (q, pid) => ['images', 'files'].forEach(k => (q.files?.[k] || []).forEach(f =>
  db.prepare('INSERT INTO attachments(pitch_id,kind,path,original_name,mime,size) VALUES(?,?,?,?,?,?)').run(pid, k === 'images' ? 'image' : 'file', f.filename, f.originalname, f.mimetype, f.size)));

/* ---------- auth ---------- */
const token = u => jwt.sign({ id: u.id }, SECRET, { expiresIn: '7d' });
app.post('/api/auth/register', H((q, r) => {
  const { email, name, password, role, dept_code } = q.body;
  if (!/^\S+@\S+\.\S+$/.test(email || '') || !name || (password || '').length < 8) fail(400, 'Enter a valid email, a name and a password of 8+ characters.');
  if (!['citizen', 'official'].includes(role)) fail(400, 'Choose Citizen / Builder or Government Official.');
  if (role === 'official' && !P.BY_CODE[dept_code]) fail(400, 'Choose your department desk code.');
  if (db.prepare('SELECT 1 FROM users WHERE email=?').get(email.toLowerCase())) fail(409, 'That email is already registered.');
  const id = db.prepare('INSERT INTO users(email,name,password_hash,role,dept_code,verified) VALUES(?,?,?,?,?,?)').run(email.toLowerCase(), name, bcrypt.hashSync(password, 10), role, role === 'official' ? dept_code : null, role === 'official' ? 0 : 1).lastInsertRowid;
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(id);
  r.json(u.verified ? { token: token(u), user: pubUser(u) } : { pending: true, message: 'Account created. A Super Admin must verify your official access before you can sign in.' });
}));
app.post('/api/auth/login', H((q, r) => {
  const u = db.prepare('SELECT * FROM users WHERE email=?').get((q.body.email || '').toLowerCase());
  if (!u || !bcrypt.compareSync(q.body.password || '', u.password_hash)) fail(401, 'Email or password is incorrect.');
  if (!u.verified) fail(403, 'Your official account is awaiting admin verification.');
  r.json({ token: token(u), user: pubUser(u) });
}));
app.get('/api/me', auth(), (q, r) => r.json(pubUser(q.user)));
app.get('/api/meta', (q, r) => r.json({ domains: P.DOMAINS, scales: P.SCALES, trust: P.TRUST, depts: db.prepare('SELECT * FROM departments ORDER BY code').all(), points: cfg('points'), tiers: cfg('tiers'), cap: cfg('cap') }));

/* ---------- pitches ---------- */
app.post('/api/pitches', auth('citizen'), up, H((q, r) => {
  const f = JSON.parse(q.body.data || '{}'), d = db.prepare('SELECT * FROM departments WHERE code=?').get(f.dept_code), e = [];
  if ((f.title || '').length < 4) e.push('Add a project title of at least 4 characters.');
  if ((f.team || '').length < 2) e.push('Add your team or builder name.');
  if (!d) e.push('Choose a target department.');
  if ((f.bottleneck || '').length < 30) e.push('Describe the bottleneck in at least 30 characters.');
  if ((f.solution || '').length < 20) e.push('Describe the solution in at least 20 characters.');
  if (!P.TRUST.includes(f.trust)) e.push('Attach a trust signal.');
  if (!Object.values(f.checks || {}).some(Boolean)) e.push('Tick at least one load-readiness check.');
  if (e.length) fail(400, e.join(' '));
  let id; do { id = 'CTI-2026-' + (1000 + Math.floor(Math.random() * 9000)); } while (getPitch(id));
  const now = new Date();
  db.prepare('INSERT INTO pitches(id,user_id,title,team,type,dept_code,trust,bottleneck,solution,checks,status,created_at,sla_due) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(id, q.user.id, f.title, f.team, f.type || 'Student Team', d.code, f.trust, f.bottleneck, f.solution, JSON.stringify(f.checks), 'triage', now.toISOString(), new Date(+now + d.sla_days * 864e5).toISOString());
  saveFiles(q, id); r.json(full(getPitch(id)));
}));
app.get('/api/pitches', auth(), H((q, r) => {
  const u = q.user, w = u.role === 'citizen' ? ['p.user_id=?', u.id] : u.role === 'official' ? ['p.dept_code=?', u.dept_code] : ['1=?', 1];
  r.json(db.prepare(`SELECT p.*,d.name dept_name,d.scale,u.name owner_name FROM pitches p JOIN departments d ON d.code=p.dept_code JOIN users u ON u.id=p.user_id WHERE ${w[0]} ORDER BY p.created_at DESC`).all(w[1]).map(full));
}));
app.get('/api/pitches/:id', auth(), H((q, r) => { const p = getPitch(q.params.id); if (!p || !canSee(q.user, p)) fail(404, 'Pitch not found.'); r.json(full(p)); }));

// Builder replies to a clarification: message + new files, returns pitch to the official's queue.
app.post('/api/pitches/:id/resubmit', auth('citizen'), up, H((q, r) => {
  const p = getPitch(q.params.id); if (!p || p.user_id !== q.user.id) fail(404, 'Pitch not found.');
  if (p.status !== 'clarification') fail(400, 'This pitch is not waiting for your reply.');
  if (!(q.body.message || '').trim()) fail(400, 'Write a reply for the nodal desk.');
  if (db.prepare('SELECT COUNT(*) c FROM attachments WHERE pitch_id=?').get(p.id).c + Object.values(q.files || {}).flat().length > 12) fail(400, 'Too many attachments (12 max).');
  say(p.id, q.user, 'reply', q.body.message.trim()); saveFiles(q, p.id);
  db.prepare("UPDATE pitches SET status='triage' WHERE id=?").run(p.id); r.json(full(getPitch(p.id)));
}));

function transition(p, status, note, actor) {
  const now = new Date().toISOString();
  db.prepare('UPDATE pitches SET status=?,decision_note=?,decided_at=?,decided_by=? WHERE id=?').run(status, note || null, ['triage', 'clarification'].includes(status) ? null : now, actor.id, p.id);
  say(p.id, actor, { clarification: 'clarification', pilot: 'approval', implemented: 'approval', declined: 'decline', triage: 'note' }[status], note || ({ pilot: 'Pilot approved.', implemented: 'Marked implemented. Certificate issued.' }[status]));
  if (status === 'implemented') {
    if (!db.prepare('SELECT 1 FROM certificates WHERE pitch_id=?').get(p.id))
      db.prepare('INSERT INTO certificates(pitch_id,hash,issued_by) VALUES(?,?,?)').run(p.id, sha(p.id + p.title + p.dept_code + now), actor.id);
    const pts = cfg('points')[p.scale];
    if (db.prepare('INSERT OR IGNORE INTO points_ledger(user_id,pitch_id,points,reason) VALUES(?,?,?,?)').run(p.user_id, p.id, pts, `Implemented: ${p.scale} scale`).changes)
      db.prepare('UPDATE users SET civic_points=civic_points+? WHERE id=?').run(pts, p.user_id);
  }
}
app.post('/api/pitches/:id/action', auth('official', 'admin'), H((q, r) => {
  const p = getPitch(q.params.id); if (!p || !canSee(q.user, p)) fail(404, 'Pitch not found.');
  const { action, note } = q.body, map = { clarify: 'clarification', pilot: 'pilot', implement: 'implemented', decline: 'declined' };
  if (!map[action]) fail(400, 'Unknown action.');
  if (['clarify', 'decline'].includes(action) && !(note || '').trim()) fail(400, 'Add a message for the builder.');
  transition(p, map[action], (note || '').trim(), q.user); r.json(full(getPitch(p.id)));
}));
app.get('/api/files/:id', auth(), H((q, r) => {
  const a = db.prepare('SELECT * FROM attachments WHERE id=?').get(q.params.id), p = a && getPitch(a.pitch_id);
  if (!a || !canSee(q.user, p)) fail(404, 'File not found.');
  r.setHeader('Content-Disposition', `${q.query.dl ? 'attachment' : 'inline'}; filename="${a.original_name.replace(/"/g, '')}"`); r.type(a.mime).sendFile(path.join(UP, a.path));
}));

/* ---------- wallet, vouchers, registry ---------- */
const wallet = uid => {
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(uid), tiers = cfg('tiers'), pts = u.civic_points, next = tiers.find(t => t.pts > pts);
  return { points: pts, rebate_pct: tierFor(pts), next: next || null, tiers, cap: cfg('cap'),
    ledger: db.prepare('SELECT l.*,p.title FROM points_ledger l JOIN pitches p ON p.id=l.pitch_id WHERE l.user_id=? ORDER BY l.id DESC').all(uid),
    vouchers: db.prepare('SELECT * FROM tax_vouchers WHERE user_id=? ORDER BY id DESC').all(uid) };
};
app.get('/api/wallet', auth('citizen'), (q, r) => r.json(wallet(q.user.id)));
app.post('/api/vouchers', auth('citizen'), H((q, r) => {
  const w = wallet(q.user.id); if (!w.rebate_pct) fail(400, `Earn at least ${w.tiers[0].pts} Civic Points to unlock a rebate tier.`);
  const ids = w.ledger.filter(l => !l.revoked).map(l => l.pitch_id), ts = new Date().toISOString();
  const id = db.prepare('INSERT INTO tax_vouchers(user_id,hash,points,rebate_pct,project_ids) VALUES(?,?,?,?,?)').run(q.user.id, sha(q.user.id + '|' + w.points + '|' + w.rebate_pct + '|' + ts), w.points, w.rebate_pct, JSON.stringify(ids)).lastInsertRowid;
  r.json(voucher(id));
}));
const voucher = id => { const v = db.prepare('SELECT v.*,u.name holder FROM tax_vouchers v JOIN users u ON u.id=v.user_id WHERE v.id=?').get(id);
  return v && { ...v, projects: JSON.parse(v.project_ids).map(i => db.prepare('SELECT id,title,dept_code FROM pitches WHERE id=?').get(i)).filter(Boolean) }; };
app.get('/api/vouchers/:id', auth(), H((q, r) => { const v = voucher(q.params.id); if (!v || (q.user.role === 'citizen' && v.user_id !== q.user.id) || q.user.role === 'official') fail(404, 'Voucher not found.'); r.json(v); }));
app.get('/api/registry', (q, r) => r.json(db.prepare(`SELECT p.id,p.title,p.team,p.type,p.dept_code,d.name dept_name,p.trust,p.status,p.decided_at date,c.hash FROM pitches p JOIN departments d ON d.code=p.dept_code
  LEFT JOIN certificates c ON c.pitch_id=p.id AND c.revoked=0 WHERE p.status IN('pilot','implemented') ORDER BY p.decided_at DESC`).all()));
app.get('/api/verify/:hash', H((q, r) => {
  const c = db.prepare('SELECT c.*,p.title,p.team,p.dept_code FROM certificates c JOIN pitches p ON p.id=c.pitch_id WHERE c.hash=?').get(q.params.hash);
  if (c) return r.json({ valid: !c.revoked, type: 'Certificate of Civic Adoption', ...c });
  const v = voucher((db.prepare('SELECT id FROM tax_vouchers WHERE hash=?').get(q.params.hash) || {}).id);
  r.json(v ? { valid: !v.revoked, type: 'Civic Tax Rebate Certificate', ...v } : { valid: false });
}));

/* ---------- admin ---------- */
const A = auth('admin');
app.get('/api/admin/overview', A, (q, r) => {
  const n = s => db.prepare(s).get().n, now = new Date().toISOString(), total = n('SELECT COUNT(*) n FROM pitches'), impl = n("SELECT COUNT(*) n FROM pitches WHERE status='implemented'");
  r.json({ total, implemented: impl, rate: total ? Math.round(impl / total * 100) : 0, points: n('SELECT COALESCE(SUM(points),0) n FROM points_ledger WHERE revoked=0'),
    vouchers: n('SELECT COUNT(*) n FROM tax_vouchers WHERE revoked=0'), voucher_pct: n('SELECT COALESCE(SUM(rebate_pct),0) n FROM tax_vouchers WHERE revoked=0'),
    breaches: db.prepare("SELECT COUNT(*) n FROM pitches WHERE status='triage' AND sla_due<?").get(now).n,
    triage_by_dept: db.prepare("SELECT dept_code,ROUND(AVG(julianday(decided_at)-julianday(created_at)),1) days,COUNT(*) n FROM pitches WHERE decided_at IS NOT NULL GROUP BY dept_code").all() });
});
app.get('/api/admin/users', A, (q, r) => r.json(db.prepare('SELECT id,email,name,role,dept_code,verified,civic_points,created_at FROM users ORDER BY id').all()));
app.patch('/api/admin/users/:id', A, H((q, r) => {
  const { verified, dept_code } = q.body;
  if (verified !== undefined) db.prepare('UPDATE users SET verified=? WHERE id=?').run(verified ? 1 : 0, q.params.id);
  if (dept_code && P.BY_CODE[dept_code] || dept_code && db.prepare('SELECT 1 FROM departments WHERE code=?').get(dept_code)) db.prepare("UPDATE users SET dept_code=? WHERE id=? AND role='official'").run(dept_code, q.params.id);
  r.json({ ok: true });
}));
app.post('/api/admin/departments', A, H((q, r) => {
  const { code, name, domain, scale } = q.body; if (!/^DEPT-[A-Z]{3}-\d{2}$/.test(code || '') || !name) fail(400, 'Code must look like DEPT-URB-04, and a name is required.');
  db.prepare('INSERT INTO departments VALUES(?,?,?,?,?) ON CONFLICT(code) DO UPDATE SET name=excluded.name,domain=excluded.domain,scale=excluded.scale,sla_days=excluded.sla_days').run(code, name, domain || null, scale || 'city', SLA_DAYS[scale] || 14); r.json({ ok: true });
}));
app.put('/api/admin/settings', A, H((q, r) => {
  const { points, tiers, cap } = q.body;
  if (!points || !Array.isArray(tiers) || !tiers.length || !(cap > 0)) fail(400, 'Provide points, tiers and a cap.');
  const s = db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)'); s.run('points', JSON.stringify(points)); s.run('tiers', JSON.stringify(tiers.sort((a, b) => a.pts - b.pts))); s.run('cap', JSON.stringify(+cap)); r.json({ ok: true });
}));
app.post('/api/admin/pitches/:id/status', A, H((q, r) => { const p = getPitch(q.params.id); if (!p) fail(404, 'Pitch not found.');
  if (!['triage', 'clarification', 'pilot', 'implemented', 'declined'].includes(q.body.status)) fail(400, 'Unknown status.');
  transition(p, q.body.status, 'Admin override. ' + (q.body.note || ''), q.user); r.json(full(getPitch(p.id))); }));
app.get('/api/admin/ledger', A, (q, r) => r.json(db.prepare('SELECT l.*,u.name FROM points_ledger l JOIN users u ON u.id=l.user_id ORDER BY l.id DESC').all()));
app.get('/api/admin/vouchers', A, (q, r) => r.json(db.prepare('SELECT v.*,u.name FROM tax_vouchers v JOIN users u ON u.id=v.user_id ORDER BY v.id DESC').all()));
app.post('/api/admin/ledger/:id/revoke', A, H((q, r) => { const l = db.prepare('SELECT * FROM points_ledger WHERE id=? AND revoked=0').get(q.params.id); if (!l) fail(404, 'Entry not found or already revoked.');
  db.prepare('UPDATE points_ledger SET revoked=1 WHERE id=?').run(l.id); db.prepare('UPDATE users SET civic_points=MAX(0,civic_points-?) WHERE id=?').run(l.points, l.user_id); r.json({ ok: true }); }));
app.post('/api/admin/vouchers/:id/revoke', A, (q, r) => { db.prepare('UPDATE tax_vouchers SET revoked=1 WHERE id=?').run(q.params.id); r.json({ ok: true }); });

if (!process.env.VERCEL) {
  const port = process.env.PORT || 3000;
  app.listen(port, () => console.log(`CivicTech India running at http://localhost:${port}`));
}

module.exports = app;
```[cite: 7]

---

### 3. Push & Deploy
Make sure `.gitignore` and `vercel.json` (from my previous message) are saved in `civictech-india/`, then run:

```powershell
git add .
git commit -m "Configure for Vercel deployment"
git push
