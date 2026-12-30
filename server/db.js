const { DatabaseSync } = require('node:sqlite'), bcrypt = require('bcryptjs'), crypto = require('crypto'), fs = require('fs'), path = require('path');
const P = require('./proto-data');
const DB_FILE = path.join(__dirname, '..', 'civictech.db');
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
