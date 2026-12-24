// Dunong central API (api.dunong.org): Dunong Basa records and Dunong Laro leaderboards.
// Organizations (churches, Christian schools) ask to join; the Dunong admin approves them.
// Tutors join with their organization's code and send readings; coordinators sign in with code + PIN
// and see only their own organization's records.

export { LiveRoom } from './live.js';

const ALLOWED_ORIGINS = ['https://basa.dunong.org', 'https://laro.dunong.org', 'http://127.0.0.1:8780', 'http://localhost:8780', 'http://127.0.0.1:8781', 'http://localhost:8781'];
const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L
const LEVELS = ['lupa', 'binhi', 'usbong', 'bunga'];

const now = () => new Date().toISOString();
const str = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
const int = v => (Number.isFinite(+v) ? Math.round(+v) : null);

function rand(n) {
  const b = crypto.getRandomValues(new Uint8Array(n));
  let s = '';
  for (const x of b) s += ALPHA[x % ALPHA.length];
  return s;
}
function token() {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
async function sha(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map(x => x.toString(16).padStart(2, '0')).join('');
}
function sameText(a, b) { // compares two hashes without stopping early
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
const normCode = c => str(c, 20).toUpperCase().replace(/[^A-Z0-9]/g, '');

function cors(req) {
  const o = req.headers.get('Origin');
  return {
    'Access-Control-Allow-Origin': ALLOWED_ORIGINS.includes(o) ? o : ALLOWED_ORIGINS[0],
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    'Access-Control-Expose-Headers': 'Content-Disposition',
    'Vary': 'Origin',
  };
}
const json = (req, body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors(req) } });
const fail = (req, msg, status = 400) => json(req, { ok: false, error: msg }, status);

async function body(req) {
  const t = await req.text();
  if (t.length > 1_000_000) throw new Error('too large');
  return t ? JSON.parse(t) : {};
}
const bearer = req => (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();

/* ---------- slow down guessing ---------- */
async function limited(env, key, max, minutes) {
  const r = await env.DB.prepare('SELECT n, until FROM attempts WHERE key=?').bind(key).first();
  return r && r.until > now() && r.n >= max;
}
async function failed(env, key, minutes) {
  const until = new Date(Date.now() + minutes * 60000).toISOString();
  await env.DB.prepare(`INSERT INTO attempts(key,n,until) VALUES(?,1,?)
    ON CONFLICT(key) DO UPDATE SET n = CASE WHEN attempts.until > ? THEN attempts.n+1 ELSE 1 END, until = excluded.until`)
    .bind(key, until, now()).run();
}
const ipOf = req => req.headers.get('CF-Connecting-IP') || 'local';

/* ---------- who is calling ---------- */
async function asTutor(req, env) {
  const t = bearer(req);
  if (!t) return null;
  const r = await env.DB.prepare(`SELECT t.id, t.name, t.active, t.org_id, o.name AS org, o.status
    FROM tutors t JOIN orgs o ON o.id=t.org_id WHERE t.token_hash=?`).bind(await sha(t)).first();
  return r || null;
}
async function asCoord(req, env, url) {
  const t = bearer(req);
  if (!t) return null;
  const r = await env.DB.prepare(`SELECT s.org_id, o.name, o.status, o.code FROM sessions_ s JOIN orgs o ON o.id=s.org_id
    WHERE s.token_hash=? AND s.expires_at > ?`).bind(await sha(t), now()).first();
  return r && r.status === 'active' ? r : null;
}
async function isAdmin(req, env) {
  const t = bearer(req);
  if (!t || !env.ADMIN_KEY || env.ADMIN_KEY.length < 12) return false;
  return sameText(await sha(t), await sha(env.ADMIN_KEY));
}

/* ---------- handlers ---------- */
async function apply(req, env) {
  const b = await body(req);
  if (b.website) return json(req, { ok: true }); // hidden field: only robots fill it in
  const o = {
    name: str(b.name, 120), type: b.type === 'school' ? 'school' : 'church', contact_name: str(b.contact_name, 80),
    contact: str(b.contact, 120), city: str(b.city, 80), message: str(b.message, 600),
  };
  if (!o.name || !o.contact_name || !o.contact || !o.city) return fail(req, 'Please fill in every field.');
  if (await limited(env, 'apply:' + ipOf(req), 5, 1440)) return fail(req, 'Too many requests today. Please try again tomorrow.', 429);
  await failed(env, 'apply:' + ipOf(req), 1440);
  await env.DB.prepare(`INSERT INTO orgs(id,name,type,contact_name,contact,city,message,status,created_at)
    VALUES(?,?,?,?,?,?,?,'pending',?)`).bind(crypto.randomUUID(), o.name, o.type, o.contact_name, o.contact, o.city, o.message, now()).run();
  return json(req, { ok: true });
}

async function join(req, env) {
  const b = await body(req);
  const code = normCode(b.code), name = str(b.tutor, 60);
  if (!code || !name) return fail(req, 'Please type the code and your name.');
  const k = 'join:' + ipOf(req);
  if (await limited(env, k, 15, 60)) return fail(req, 'Too many tries. Please wait an hour and try again.', 429);
  const org = await env.DB.prepare(`SELECT id, name, status FROM orgs WHERE code=?`).bind(code).first();
  if (!org || org.status !== 'active') { await failed(env, k, 60); return fail(req, 'That code was not found. Please check it with your coordinator.', 404); }
  const t = token();
  await env.DB.prepare(`INSERT INTO tutors(id,org_id,name,token_hash,created_at,last_seen) VALUES(?,?,?,?,?,?)`)
    .bind(crypto.randomUUID(), org.id, name, await sha(t), now(), now()).run();
  return json(req, { ok: true, token: t, org: org.name });
}

async function sync(req, env) {
  const tu = await asTutor(req, env);
  if (!tu) return fail(req, 'not joined', 401);
  if (!tu.active || tu.status !== 'active') return fail(req, 'access removed', 403);
  const b = await body(req), ts = now(), org = tu.org_id, stmts = [];
  const gone = new Set((await env.DB.prepare('SELECT child_id FROM erased WHERE org_id=?').bind(org).all()).results.map(r => r.child_id));
  const groups = Array.isArray(b.groups) ? b.groups.slice(0, 200) : [];
  const children = Array.isArray(b.children) ? b.children.slice(0, 2000) : [];
  const sessions = Array.isArray(b.sessions) ? b.sessions.slice(0, 2000) : [];
  for (const g of groups) {
    const id = str(g.id, 40); if (!id) continue;
    stmts.push(env.DB.prepare(`INSERT INTO groups_(org_id,id,tutor_id,name,lesson,kind,removed,updated_at) VALUES(?,?,?,?,?,?,0,?)
      ON CONFLICT(org_id,id) DO UPDATE SET tutor_id=excluded.tutor_id,name=excluded.name,lesson=excluded.lesson,kind=excluded.kind,removed=0,updated_at=excluded.updated_at`)
      .bind(org, id, tu.id, str(g.name, 60) || 'Group', int(g.lesson), g.kind === 'adult' ? 'adult' : 'kids', ts));
  }
  for (const c of children) {
    const id = str(c.id, 40); if (!id || gone.has(id)) continue;
    stmts.push(env.DB.prepare(`INSERT INTO children(org_id,id,tutor_id,group_id,name,level,removed,updated_at,created_at) VALUES(?,?,?,?,?,?,0,?,?)
      ON CONFLICT(org_id,id) DO UPDATE SET tutor_id=excluded.tutor_id,group_id=excluded.group_id,name=excluded.name,level=excluded.level,removed=0,updated_at=excluded.updated_at`)
      .bind(org, id, tu.id, str(c.group, 40), str(c.name, 40) || 'Child', LEVELS.includes(c.level) ? c.level : 'usbong', ts, ts));
  }
  const saved = [];
  for (const s of sessions) {
    const id = str(s.id, 40); if (!id || !s.child) continue;
    if (gone.has(str(s.child, 40))) { saved.push(id); continue; }
    const kind = s.rt === 'Check' ? 'check' : 'lesson';
    stmts.push(env.DB.prepare(`INSERT INTO readings(org_id,id,tutor_id,child_id,date,kind,lesson,cp,level,rt,words,errors,secs,wcpm,acc,q,expr,ins,rep,removed,received_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,?)
      ON CONFLICT(org_id,id) DO UPDATE SET tutor_id=excluded.tutor_id,child_id=excluded.child_id,date=excluded.date,kind=excluded.kind,lesson=excluded.lesson,cp=excluded.cp,
        level=excluded.level,rt=excluded.rt,words=excluded.words,errors=excluded.errors,secs=excluded.secs,wcpm=excluded.wcpm,acc=excluded.acc,q=excluded.q,expr=excluded.expr,ins=excluded.ins,rep=excluded.rep,removed=0,received_at=excluded.received_at`)
      .bind(org, id, tu.id, str(s.child, 40), str(s.date, 10), kind, int(s.lesson), s.cp ? str(s.cp, 4) : null,
        LEVELS.includes(s.level) ? s.level : 'usbong', str(s.rt, 10), int(s.read), int(s.errors), int(s.secs), int(s.wcpm),
        Number.isFinite(+s.acc) ? Math.max(0, Math.min(1, +s.acc)) : null, int(s.q), int(s.expr), int(s.ins) || 0, int(s.rep) || 0, ts));
    saved.push(id);
  }
  // What this phone no longer has (deleted readings, removed children or groups) is marked removed, not erased.
  if (Array.isArray(b.have)) {
    const have = new Set(b.have.map(x => str(x, 40)));
    const mine = await env.DB.prepare(`SELECT id FROM readings WHERE org_id=? AND tutor_id=? AND removed=0`).bind(org, tu.id).all();
    for (const r of mine.results) if (!have.has(r.id)) stmts.push(env.DB.prepare(`UPDATE readings SET removed=1, received_at=? WHERE org_id=? AND id=?`).bind(ts, org, r.id));
    const kids = new Set(children.map(c => str(c.id, 40))), grs = new Set(groups.map(g => str(g.id, 40)));
    const myKids = await env.DB.prepare(`SELECT id FROM children WHERE org_id=? AND tutor_id=? AND removed=0`).bind(org, tu.id).all();
    for (const r of myKids.results) if (!kids.has(r.id)) stmts.push(env.DB.prepare(`UPDATE children SET removed=1, updated_at=? WHERE org_id=? AND id=?`).bind(ts, org, r.id));
    const myGr = await env.DB.prepare(`SELECT id FROM groups_ WHERE org_id=? AND tutor_id=? AND removed=0`).bind(org, tu.id).all();
    for (const r of myGr.results) if (!grs.has(r.id)) stmts.push(env.DB.prepare(`UPDATE groups_ SET removed=1 WHERE org_id=? AND id=?`).bind(org, r.id));
  }
  stmts.push(env.DB.prepare(`UPDATE tutors SET last_seen=? WHERE id=?`).bind(ts, tu.id));
  for (let i = 0; i < stmts.length; i += 90) await env.DB.batch(stmts.slice(i, i + 90));
  const erased = children.map(c => str(c.id, 40)).filter(id => gone.has(id));
  return json(req, { ok: true, saved, erased, org: tu.org, at: ts });
}

async function me(req, env) {
  const tu = await asTutor(req, env);
  if (!tu) return fail(req, 'not joined', 401);
  return json(req, { ok: true, org: tu.org, tutor: tu.name, active: !!tu.active && tu.status === 'active' });
}

async function coordLogin(req, env) {
  const b = await body(req), code = normCode(b.code), pin = normCode(b.pin);
  const k = 'coord:' + code;
  if (!code || !pin) return fail(req, 'Please type the code and PIN.');
  if (await limited(env, k, 8, 30) || await limited(env, 'coordip:' + ipOf(req), 20, 60)) return fail(req, 'Too many tries. Please wait 30 minutes.', 429);
  const org = await env.DB.prepare(`SELECT id, name, status, pin_hash FROM orgs WHERE code=?`).bind(code).first();
  if (!org || org.status !== 'active' || !org.pin_hash || !sameText(org.pin_hash, await sha(org.id + ':' + pin))) {
    await failed(env, k, 30); await failed(env, 'coordip:' + ipOf(req), 60);
    return fail(req, 'The code or PIN is not right.', 401);
  }
  const t = token();
  await env.DB.prepare(`INSERT INTO sessions_(token_hash,org_id,expires_at) VALUES(?,?,?)`)
    .bind(await sha(t), org.id, new Date(Date.now() + 30 * 864e5).toISOString()).run();
  return json(req, { ok: true, token: t, org: org.name });
}

async function coordSummary(req, env, url) {
  const co = await asCoord(req, env, url);
  if (!co) return fail(req, 'Please sign in again.', 401);
  const o = co.org_id;
  const [tutors, groups, children, checks, counts] = await Promise.all([
    env.DB.prepare(`SELECT id,name,active,created_at,last_seen FROM tutors WHERE org_id=? ORDER BY name`).bind(o).all(),
    env.DB.prepare(`SELECT id,tutor_id,name,lesson,kind FROM groups_ WHERE org_id=? AND removed=0`).bind(o).all(),
    env.DB.prepare(`SELECT id,tutor_id,group_id,name,level FROM children WHERE org_id=? AND removed=0 ORDER BY name`).bind(o).all(),
    env.DB.prepare(`SELECT child_id,date,cp,level,wcpm,acc,q,expr FROM readings WHERE org_id=? AND removed=0 AND kind='check' ORDER BY date, received_at`).bind(o).all(),
    env.DB.prepare(`SELECT child_id, COUNT(*) AS n, MAX(date) AS last FROM readings WHERE org_id=? AND removed=0 GROUP BY child_id`).bind(o).all(),
  ]);
  return json(req, { ok: true, org: co.name, code: co.code, tutors: tutors.results, groups: groups.results, children: children.results,
    checks: checks.results, counts: counts.results });
}

async function coordExport(req, env, url) {
  const co = await asCoord(req, env, url);
  if (!co) return fail(req, 'Please sign in again.', 401);
  const r = await env.DB.prepare(`SELECT r.date, t.name AS tutor, g.name AS grp, g.kind AS gkind, c.name AS child, r.level, r.kind, r.lesson, r.cp, r.rt,
      r.words, r.errors, r.ins, r.rep, r.secs, r.wcpm, r.acc, r.q, r.expr
    FROM readings r LEFT JOIN tutors t ON t.id=r.tutor_id LEFT JOIN children c ON c.org_id=r.org_id AND c.id=r.child_id
    LEFT JOIN groups_ g ON g.org_id=c.org_id AND g.id=c.group_id
    WHERE r.org_id=? AND r.removed=0 ORDER BY r.date, c.name`).bind(co.org_id).all();
  const CP = { P: 'Placement check', Q1: 'Check, end of Months 1-3', Q2: 'Check, end of Months 4-6', Q3: 'Check, end of Months 7-9', Q4: 'Check, end of Months 10-12' };
  const esc = v => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const rows = [['Date', 'Tutor', 'Group', 'Group type', 'Reader', 'Level', 'Reading', 'Type', 'Words read', 'Errors', 'Added words', 'Repeated words', 'Seconds', 'WCPM', 'Accuracy %', 'Questions right (of 3)', 'Expression (1-4)']];
  for (const x of r.results) rows.push([x.date, x.tutor, x.grp, x.gkind === 'adult' ? 'Teens and adults' : "Children's", x.child, x.level, x.kind === 'check' ? CP[x.cp] || 'Check' : 'Lesson ' + x.lesson, x.rt === 'Words' ? 'Word reading (Lupa)' : x.rt,
    x.words, x.errors, x.ins || 0, x.rep || 0, ...(x.rt === 'Words' ? ['', '', x.acc == null ? '' : Math.round(x.acc * 100), ''] : [x.secs, x.wcpm, x.acc == null ? '' : Math.round(x.acc * 100), x.q]), x.expr == null ? '' : x.expr]);
  const csv = '﻿' + rows.map(r => r.map(esc).join(',')).join('\r\n');
  const fname = 'dunong-basa-' + co.name.replace(/[^A-Za-z0-9]+/g, '-').slice(0, 40) + '-' + now().slice(0, 10) + '.csv';
  return new Response(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${fname}"`, 'Cache-Control': 'no-store', ...cors(req) } });
}

async function coordTutor(req, env, url) {
  const co = await asCoord(req, env, url);
  if (!co) return fail(req, 'Please sign in again.', 401);
  const b = await body(req);
  await env.DB.prepare(`UPDATE tutors SET active=? WHERE id=? AND org_id=?`).bind(b.active ? 1 : 0, str(b.id, 40), co.org_id).run();
  return json(req, { ok: true });
}

async function coordNewCode(req, env, url) {
  const co = await asCoord(req, env, url);
  if (!co) return fail(req, 'Please sign in again.', 401);
  const code = await freshCode(env);
  await env.DB.prepare(`UPDATE orgs SET code=? WHERE id=?`).bind(code, co.org_id).run();
  return json(req, { ok: true, code });
}

async function coordErase(req, env, url) {
  const co = await asCoord(req, env, url);
  if (!co) return fail(req, 'Please sign in again.', 401);
  const b = await body(req), id = str(b.child, 40);
  if (!id) return fail(req, 'Which child?');
  await eraseChild(env, co.org_id, id);
  return json(req, { ok: true });
}
async function eraseChild(env, org, id) {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM readings WHERE org_id=? AND child_id=?').bind(org, id),
    env.DB.prepare('DELETE FROM children WHERE org_id=? AND id=?').bind(org, id),
    env.DB.prepare('INSERT OR REPLACE INTO erased(org_id,child_id,erased_at) VALUES(?,?,?)').bind(org, id, now()),
  ]);
}

/* Daily clean-up. A child has left when a tutor removed them from the app, or when no reading
   has been saved for them for a year. One year after leaving, their records are erased. */
async function cleanup(env) {
  const yearAgo = new Date(Date.now() - 365 * 864e5).toISOString(), monthAgo = new Date(Date.now() - 30 * 864e5).toISOString();
  const left = await env.DB.prepare(`SELECT c.org_id, c.id FROM children c
    WHERE (c.removed=1 AND c.updated_at < ?)
       OR (COALESCE(c.created_at, c.updated_at) < ? AND COALESCE((SELECT MAX(r.date) FROM readings r WHERE r.org_id=c.org_id AND r.child_id=c.id AND r.removed=0), '0000') < ?)`)
    .bind(yearAgo, yearAgo, yearAgo.slice(0, 10)).all();
  for (const c of left.results) await eraseChild(env, c.org_id, c.id);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM readings WHERE removed=1 AND received_at < ?').bind(monthAgo),   // readings a tutor deleted
    env.DB.prepare('DELETE FROM groups_ WHERE removed=1 AND updated_at < ?').bind(yearAgo),
    env.DB.prepare('DELETE FROM sessions_ WHERE expires_at < ?').bind(now()),
    env.DB.prepare("DELETE FROM attempts WHERE until < ? AND key <> 'cleanup-day'").bind(now()),

    env.DB.prepare('DELETE FROM feud_answers WHERE code IN (SELECT code FROM feud_surveys WHERE created_at < ?)').bind(Date.now() - FEUD_DAYS * 864e5),
    env.DB.prepare('DELETE FROM feud_surveys WHERE created_at < ?').bind(Date.now() - FEUD_DAYS * 864e5),
    env.DB.prepare('DELETE FROM feud_sessions WHERE expires_at < ?').bind(Date.now()),
    env.DB.prepare('DELETE FROM feud_pin_requests WHERE created_at < ?').bind(Date.now() - 365 * 864e5),
  ]);
  return left.results.length;
}

async function freshCode(env) {
  for (;;) {
    const c = rand(6);
    if (!(await env.DB.prepare('SELECT 1 FROM orgs WHERE code=?').bind(c).first())) return c;
  }
}

async function adminList(req, env) {
  if (!(await isAdmin(req, env))) return fail(req, 'Admin key not accepted.', 401);
  const r = await env.DB.prepare(`SELECT o.id,o.name,o.type,o.contact_name,o.contact,o.city,o.message,o.status,o.code,o.created_at,o.decided_at,
      (SELECT COUNT(*) FROM tutors t WHERE t.org_id=o.id AND t.active=1) AS tutors,
      (SELECT COUNT(*) FROM children c WHERE c.org_id=o.id AND c.removed=0) AS children,
      (SELECT COUNT(*) FROM readings r WHERE r.org_id=o.id AND r.removed=0) AS readings,
      (SELECT MAX(r.date) FROM readings r WHERE r.org_id=o.id AND r.removed=0) AS last
    FROM orgs o ORDER BY CASE o.status WHEN 'pending' THEN 0 WHEN 'active' THEN 1 ELSE 2 END, o.created_at DESC`).all();
  return json(req, { ok: true, orgs: r.results });
}

async function adminAct(req, env) {
  if (!(await isAdmin(req, env))) return fail(req, 'Admin key not accepted.', 401);
  const b = await body(req), id = str(b.id, 40);
  const org = await env.DB.prepare('SELECT id,status,code FROM orgs WHERE id=?').bind(id).first();
  if (!org) return fail(req, 'Not found', 404);
  if (b.act === 'approve' || b.act === 'newpin') {
    const code = org.code || await freshCode(env), pin = rand(8);
    await env.DB.prepare(`UPDATE orgs SET status='active', code=?, pin_hash=?, decided_at=COALESCE(decided_at,?) WHERE id=?`)
      .bind(code, await sha(org.id + ':' + pin), now(), id).run();
    if (b.act === 'newpin') await env.DB.prepare('DELETE FROM sessions_ WHERE org_id=?').bind(id).run();
    return json(req, { ok: true, code, pin });
  }
  if (['reject', 'suspend', 'reactivate'].includes(b.act)) {
    const st = { reject: 'rejected', suspend: 'suspended', reactivate: 'active' }[b.act];
    if (st === 'active' && !org.code) return fail(req, 'Approve it first.');
    await env.DB.prepare(`UPDATE orgs SET status=?, decided_at=? WHERE id=?`).bind(st, now(), id).run();
    if (st !== 'active') await env.DB.prepare('DELETE FROM sessions_ WHERE org_id=?').bind(id).run();
    return json(req, { ok: true });
  }
  return fail(req, 'Unknown action');
}

/* ---------- Dunong Laro leaderboards (laro.dunong.org) ---------- */
const GAMES = {
  'shepherd-squad': { stages: 4, modes: ['easy', 'normal', 'hard'], groups: ['Primary', 'Middlers', 'Juniors', 'Teens', 'Leader'], max: 60000 },
};
const cleanName = v => str(v, 40).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 16);

async function laroList(req, env, url) {
  const game = str(url.searchParams.get('game'), 40), G = GAMES[game];
  if (!G) return fail(req, 'Unknown game', 404);
  const since = Math.max(0, int(url.searchParams.get('since')) || 0);
  const st = url.searchParams.get('stage');
  const stage = st != null && st !== '' && st !== 'all' ? int(st) : null;
  const q = stage == null
    ? env.DB.prepare(`SELECT id,name,grp,stage,mode,score,ts FROM game_scores WHERE game=? AND ts>=? ORDER BY score DESC, ts LIMIT 400`).bind(game, since)
    : env.DB.prepare(`SELECT id,name,grp,stage,mode,score,ts FROM game_scores WHERE game=? AND ts>=? AND stage=? ORDER BY score DESC, ts LIMIT 400`).bind(game, since, stage);
  const r = await q.all();
  return json(req, { ok: true, scores: r.results.map(x => ({ id: x.id, name: x.name, group: x.grp, stage: x.stage, mode: x.mode, score: x.score, ts: x.ts })) });
}

async function laroAdd(req, env) {
  const b = await body(req);
  const game = str(b.game, 40), G = GAMES[game];
  if (!G) return fail(req, 'Unknown game', 404);
  const name = cleanName(b.name), score = int(b.score), stage = int(b.stage);
  if (!name) return fail(req, 'Please type your name.');
  if (score == null || score < 0 || score > G.max) return fail(req, 'That score cannot be saved.');
  if (stage == null || stage < 0 || stage >= G.stages) return fail(req, 'Unknown round.');
  const mode = G.modes.includes(b.mode) ? b.mode : G.modes[0], grp = G.groups.includes(b.group) ? b.group : null;
  const k = 'laro:' + ipOf(req);
  if (await limited(env, k, 60, 60)) return fail(req, 'Too many scores saved. Please wait a while.', 429);
  await failed(env, k, 60);
  const id = crypto.randomUUID();
  await env.DB.prepare(`INSERT INTO game_scores(id,game,name,grp,stage,mode,score,ts,ip_hash) VALUES(?,?,?,?,?,?,?,?,?)`)
    .bind(id, game, name, grp, stage, mode, score, Date.now(), (await sha('laro:' + ipOf(req))).slice(0, 16)).run();
  return json(req, { ok: true, id });
}

async function laroDelete(req, env) {
  if (!(await isAdmin(req, env))) return fail(req, 'Admin key not accepted.', 401);
  const b = await body(req);
  await env.DB.prepare('DELETE FROM game_scores WHERE id=?').bind(str(b.id, 40)).run();
  return json(req, { ok: true });
}


/* ---------- Dunong Laro "Bible Bakbakan" surveys (Family Feud-style game) ----------
   A host makes a survey (gets a code and a secret host key); people answer on their phones with the code;
   only the host key can read the answers. Surveys and answers are erased 90 days after they are made. */
const FEUD_DAYS = 90;
const cleanText = (v, max) => str(v, max * 2).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

async function feudCode(env) {
  for (;;) {
    const c = rand(5);
    if (!(await env.DB.prepare('SELECT 1 FROM feud_surveys WHERE code=?').bind(c).first())) return c;
  }
}
async function feudSurvey(env, code) {
  const r = await env.DB.prepare('SELECT code,key_hash,title,questions,open,created_at FROM feud_surveys WHERE code=?').bind(normCode(code)).first();
  if (!r || r.created_at < Date.now() - FEUD_DAYS * 864e5) return null;
  return r;
}
async function feudHost(req, env, code) {
  const s = await feudSurvey(env, code), k = bearer(req);
  if (!s || !k || !sameText(await sha('feud:' + k), s.key_hash)) return null;
  return s;
}

async function feudNew(req, env) {
  const b = await body(req);
  const title = cleanText(b.title, 80);
  const qs = (Array.isArray(b.questions) ? b.questions : []).map(q => cleanText(q, 160)).filter(Boolean).slice(0, 20);
  if (!qs.length) return fail(req, 'Please add at least one question.');
  const k = 'feud-new:' + ipOf(req);
  if (await limited(env, k, 30, 60)) return fail(req, 'Too many surveys made. Please wait an hour.', 429);
  await failed(env, k, 60);
  const code = await feudCode(env), key = token();
  await env.DB.prepare('INSERT INTO feud_surveys(code,key_hash,title,questions,open,created_at,ip_hash) VALUES(?,?,?,?,1,?,?)')
    .bind(code, await sha('feud:' + key), title, JSON.stringify(qs), Date.now(), (await sha('feud:' + ipOf(req))).slice(0, 16)).run();
  return json(req, { ok: true, code, key });
}

async function feudGet(req, env, url) {
  const s = await feudSurvey(env, url.searchParams.get('code'));
  if (!s) return fail(req, 'Survey not found. Check the code.', 404);
  return json(req, { ok: true, code: s.code, title: s.title, questions: JSON.parse(s.questions), open: !!s.open });
}

async function feudAnswer(req, env) {
  const b = await body(req);
  const s = await feudSurvey(env, b.code);
  if (!s) return fail(req, 'Survey not found. Check the code.', 404);
  if (!s.open) return fail(req, 'This survey is closed.', 403);
  const rid = str(b.rid, 40).replace(/[^A-Za-z0-9_-]/g, '');
  if (rid.length < 8) return fail(req, 'Please reload the page and try again.');
  const n = JSON.parse(s.questions).length;
  const ans = (Array.isArray(b.answers) ? b.answers : []).slice(0, n).map(a => cleanText(a, 60));
  if (!ans.some(Boolean)) return fail(req, 'Please answer at least one question.');
  const k = 'feud-ans:' + ipOf(req); // many people share one church Wi-Fi, so this is generous
  if (await limited(env, k, 600, 60)) return fail(req, 'Too many answers from this network. Please wait a while.', 429);
  await failed(env, k, 60);
  const people = await env.DB.prepare('SELECT COUNT(DISTINCT rid) AS n FROM feud_answers WHERE code=?').bind(s.code).first();
  const again = await env.DB.prepare('SELECT 1 FROM feud_answers WHERE code=? AND rid=? LIMIT 1').bind(s.code, rid).first();
  if (!again && people && people.n >= 3000) return fail(req, 'This survey is full.', 403);
  const t = Date.now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM feud_answers WHERE code=? AND rid=?').bind(s.code, rid),
    ...ans.map((a, q) => a ? env.DB.prepare('INSERT INTO feud_answers(code,rid,q,answer,ts) VALUES(?,?,?,?,?)').bind(s.code, rid, q, a, t) : null).filter(Boolean),
  ]);
  return json(req, { ok: true, again: !!again });
}

async function feudResults(req, env, url) {
  const s = await feudHost(req, env, url.searchParams.get('code'));
  if (!s) return fail(req, 'Host key not accepted.', 401);
  const qs = JSON.parse(s.questions);
  const g = await env.DB.prepare(`SELECT q, MIN(answer) AS text, COUNT(*) AS n FROM feud_answers WHERE code=?
      GROUP BY q, lower(answer) ORDER BY q, n DESC`).bind(s.code).all();
  const per = await env.DB.prepare('SELECT q, COUNT(DISTINCT rid) AS n FROM feud_answers WHERE code=? GROUP BY q').bind(s.code).all();
  const total = await env.DB.prepare('SELECT COUNT(DISTINCT rid) AS n FROM feud_answers WHERE code=?').bind(s.code).first();
  const out = qs.map(text => ({ text, people: 0, answers: [] }));
  for (const r of per.results) if (out[r.q]) out[r.q].people = r.n;
  for (const r of g.results) if (out[r.q] && out[r.q].answers.length < 400) out[r.q].answers.push({ text: r.text, n: r.n });
  return json(req, { ok: true, code: s.code, title: s.title, open: !!s.open, people: total ? total.n : 0, created: s.created_at, questions: out });
}

async function feudSet(req, env) {
  const b = await body(req);
  const s = await feudHost(req, env, b.code);
  if (!s) return fail(req, 'Host key not accepted.', 401);
  if (b.action === 'delete') {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM feud_answers WHERE code=?').bind(s.code),
      env.DB.prepare('DELETE FROM feud_surveys WHERE code=?').bind(s.code),
    ]);
    return json(req, { ok: true, deleted: true });
  }
  await env.DB.prepare('UPDATE feud_surveys SET open=? WHERE code=?').bind(b.open ? 1 : 0, s.code).run();
  return json(req, { ok: true, open: !!b.open });
}


/* ---------- Bible Bakbakan: church accounts, saved question sets, public library ----------
   A church makes an account with only a name and a PIN (no email); it gets a church code.
   Code + PIN open its saved sets on any device. A set can be shared in the public library. */
const LANGS = ['en', 'tl', 'mix'];
const OFFICIAL = 'dunong-official'; // ready-made sets from Dunong (migration 0009); nobody can sign in to this account
const normPin = v => String(v == null ? '' : v).replace(/\D/g, '');
async function churchCode(env) {
  for (;;) {
    const c = rand(6);
    if (!(await env.DB.prepare('SELECT 1 FROM feud_churches WHERE code=?').bind(c).first())) return c;
  }
}
async function churchSession(env, id) {
  const t = token();
  await env.DB.prepare('INSERT INTO feud_sessions(token_hash,church_id,expires_at) VALUES(?,?,?)').bind(await sha(t), id, Date.now() + 365 * 864e5).run();
  return t;
}
async function asChurch(req, env) {
  const t = bearer(req);
  if (!t) return null;
  return await env.DB.prepare(`SELECT c.id, c.code, c.name, c.kind FROM feud_sessions s JOIN feud_churches c ON c.id=s.church_id
    WHERE s.token_hash=? AND s.expires_at>?`).bind(await sha(t), Date.now()).first();
}
function cleanRounds(v) {
  if (!Array.isArray(v)) return null;
  const out = [];
  for (const r of v.slice(0, 40)) {
    const q = cleanText(r && r.q, 160);
    const answers = (Array.isArray(r && r.answers) ? r.answers : []).slice(0, 8)
      .map(a => ({ t: cleanText(a && a.t, 40), p: Math.max(0, Math.min(100, int(a && a.p) || 0)) })).filter(a => a.t);
    if (!q) continue;
    const m = int(r.mult);
    out.push({ q, answers, mult: m === 2 || m === 3 ? m : 1 });
  }
  return out;
}

const GAMES_SETS = ['bakbakan', 'quizbee', 'akyatan', 'henyo', 'sinoako', 'sabayan'];
const TIERS = ['easy', 'average', 'difficult'];
/* Bible Akyatan (ladder quiz): multiple-choice questions with 4 choices, each in a tier */
function cleanLadder(d) {
  if (!d || typeof d !== 'object') return null;
  const qs = (Array.isArray(d.qs) ? d.qs : []).slice(0, 150).map(x => {
    const o = { tier: TIERS.includes(x && x.tier) ? x.tier : 'easy', q: cleanText(x && x.q, 300), qt: cleanText(x && x.qt, 300), ref: cleanText(x && x.ref, 40),
      choices: (Array.isArray(x && x.choices) ? x.choices : []).slice(0, 4).map(c => cleanText(c, 120)), ai: Math.max(0, Math.min(3, int(x && x.ai) || 0)) };
    if (Array.isArray(x && x.ct)) o.ct = x.ct.slice(0, 4).map(c => cleanText(c, 120));
    return o;
  }).filter(x => x.q && x.choices.filter(Boolean).length >= 2 && x.choices[x.ai]);
  return { qs };
}
/* Bible Henyo (guess-the-word): words with a category and a tier */
const HENYO_CATS = ['person', 'place', 'thing', 'animal', 'event'];
function cleanHenyo(d) {
  if (!d || typeof d !== 'object') return null;
  const qs = (Array.isArray(d.qs) ? d.qs : []).slice(0, 300).map(x => ({ tier: TIERS.includes(x && x.tier) ? x.tier : 'easy', cat: HENYO_CATS.includes(x && x.cat) ? x.cat : 'thing',
    w: cleanText(x && x.w, 60), wt: cleanText(x && x.wt, 60), ref: cleanText(x && x.ref, 40) })).filter(x => x.w);
  return { qs };
}
/* Bible Sino Ako? (clue-by-clue guessing): an answer, 5 clues from hardest to easiest, 'who' (people) or 'what' (things, places, events) */
function cleanSinoAko(d) {
  if (!d || typeof d !== 'object') return null;
  const five = (a) => { const o = (Array.isArray(a) ? a : []).slice(0, 5).map(c => cleanText(c, 160)); while (o.length < 5) o.push(''); return o; };
  const qs = (Array.isArray(d.qs) ? d.qs : []).slice(0, 200).map(x => {
    const o = { tier: TIERS.includes(x && x.tier) ? x.tier : 'easy', m: x && x.m === 'what' ? 'what' : 'who', a: cleanText(x && x.a, 60), at: cleanText(x && x.at, 60), c: five(x && x.c), ref: cleanText(x && x.ref, 40) };
    const ct = five(x && x.ct); if (ct.some(Boolean)) o.ct = ct;
    return o;
  }).filter(x => x.a && x.c.every(Boolean));
  return { qs };
}
const ROUNDS_QB = ['easy', 'average', 'difficult', 'clincher'];
function cleanQuiz(d) {
  if (!d || typeof d !== 'object') return null;
  const qs = (Array.isArray(d.qs) ? d.qs : []).slice(0, 150).map(x => {
    const type = ['mc', 'tf', 'id'].includes(x && x.type) ? x.type : 'id';
    const o = { round: ROUNDS_QB.includes(x && x.round) ? x.round : 'easy', type, q: cleanText(x && x.q, 300), qt: cleanText(x && x.qt, 300), a: cleanText(x && x.a, 160), at: cleanText(x && x.at, 160), ref: cleanText(x && x.ref, 40) };
    if (type === 'mc') { o.choices = (Array.isArray(x.choices) ? x.choices : []).slice(0, 4).map(c => cleanText(c, 120)); if (Array.isArray(x.ct)) o.ct = x.ct.slice(0, 4).map(c => cleanText(c, 120)); o.ai = Math.max(0, Math.min(3, int(x.ai) || 0)); }
    if (type === 'tf') o.ai = int(x.ai) === 1 ? 1 : 0;
    return o;
  }).filter(x => x.q);
  const dr = d.drill || {};
  const drill = { on: !!dr.on, mode: dr.mode === 'book' ? 'book' : 'verse', items: (Array.isArray(dr.items) ? dr.items : []).slice(0, 60).map(i => cleanText(i, 40)).filter(Boolean),
    pts: (Array.isArray(dr.pts) ? dr.pts : [3, 2, 1]).slice(0, 3).map(n => Math.max(0, Math.min(100, int(n) || 0))) };
  const set = {};
  for (const r of ROUNDS_QB) { const v = (d.set || {})[r] || {}; set[r] = { p: Math.max(0, Math.min(100, int(v.p) || 0)), t: Math.max(5, Math.min(600, int(v.t) || 30)) }; }
  const order = (Array.isArray(d.order) ? d.order : []).filter(x => ['easy', 'average', 'difficult', 'drill'].includes(x)).slice(0, 4);
  return { qs, drill, set, order };
}
// Bible Sabayan sets: the same question shape as Quiz Bee, but only multiple choice with 2 to 4 choices and a right answer.
function cleanLive(d) {
  const q = cleanQuiz(d); if (!q) return null;
  q.qs = q.qs.filter(x => x.type === 'mc' && x.choices.filter(Boolean).length >= 2 && x.choices[x.ai]);
  return { qs: q.qs };
}
async function churchNew(req, env) {
  const b = await body(req);
  const name = cleanText(b.name, 80), pin = normPin(b.pin), kind = b.kind === 'person' ? 'person' : 'church';
  if (name.length < (kind === 'person' ? 2 : 3)) return fail(req, kind === 'person' ? 'Please type your name.' : 'Please type the name of your church or group.');
  if (pin.length < 4 || pin.length > 8) return fail(req, 'The PIN must be 4 to 8 numbers.');
  const k = 'feud-church:' + ipOf(req);
  if (await limited(env, k, 10, 60)) return fail(req, 'Too many accounts made. Please wait an hour.', 429);
  await failed(env, k, 60);
  const id = crypto.randomUUID(), code = await churchCode(env);
  await env.DB.prepare('INSERT INTO feud_churches(id,code,name,pin_hash,created_at,ip_hash,kind) VALUES(?,?,?,?,?,?,?)')
    .bind(id, code, name, await sha(id + ':' + pin), Date.now(), (await sha('feud:' + ipOf(req))).slice(0, 16), kind).run();
  return json(req, { ok: true, code, name, kind, token: await churchSession(env, id) });
}

async function churchLogin(req, env) {
  const b = await body(req), code = normCode(b.code), pin = normPin(b.pin);
  if (!code || !pin) return fail(req, 'Please type the church code and PIN.');
  const k = 'feud-login:' + code, kip = 'feud-loginip:' + ipOf(req);
  if (await limited(env, k, 8, 30) || await limited(env, kip, 30, 60)) return fail(req, 'Too many tries. Please wait 30 minutes.', 429);
  const c = await env.DB.prepare('SELECT id, code, name, kind, pin_hash FROM feud_churches WHERE code=?').bind(code).first();
  if (!c || !sameText(c.pin_hash, await sha(c.id + ':' + pin))) {
    await failed(env, k, 30); await failed(env, kip, 60);
    return fail(req, 'The account code or PIN is not right.', 401);
  }
  return json(req, { ok: true, code: c.code, name: c.name, kind: c.kind, token: await churchSession(env, c.id) });
}

async function churchMe(req, env) {
  const c = await asChurch(req, env);
  if (!c) return fail(req, 'Please sign in again.', 401);
  const r = await env.DB.prepare(`SELECT id,name,data,rounds,lang,public,hidden,uses,updated_at,game FROM feud_sets WHERE church_id=? ORDER BY updated_at DESC LIMIT 200`).bind(c.id).all();
  const url = new URL(req.url), pg = GAMES_SETS.includes(url.searchParams.get('played')) ? url.searchParams.get('played') : null;
  const played = pg ? (await env.DB.prepare('SELECT k, at FROM feud_played WHERE church_id=? AND game=? ORDER BY at DESC LIMIT 3000').bind(c.id, pg).all()).results : undefined;
  return json(req, { ok: true, code: c.code, name: c.name, kind: c.kind || 'church', played, sets: r.results.map(x => {
    const o = { id: x.id, name: x.name, game: x.game, count: x.rounds, lang: x.lang, public: !!x.public, hidden: !!x.hidden, uses: x.uses, updated: x.updated_at };
    if (x.game === 'quizbee' || x.game === 'akyatan' || x.game === 'henyo' || x.game === 'sinoako' || x.game === 'sabayan') o.data = JSON.parse(x.data); else o.rounds = JSON.parse(x.data);
    return o;
  }) });
}

async function churchAct(req, env) {
  const c = await asChurch(req, env);
  if (!c) return fail(req, 'Please sign in again.', 401);
  const b = await body(req);
  if (b.action === 'played-add' || b.action === 'played-reset') { // questions this account already played (per game)
    const game = GAMES_SETS.includes(b.game) ? b.game : 'bakbakan';
    if (b.action === 'played-reset') {
      await env.DB.prepare('DELETE FROM feud_played WHERE church_id=? AND game=?').bind(c.id, game).run();
      return json(req, { ok: true });
    }
    const t = Date.now(), keys = [...new Set((Array.isArray(b.keys) ? b.keys : []).slice(0, 60).map(k => str(k, 120)).filter(Boolean))];
    if (keys.length) await env.DB.batch(keys.map(k => env.DB.prepare('INSERT INTO feud_played(church_id,game,k,at) VALUES(?,?,?,?) ON CONFLICT(church_id,game,k) DO UPDATE SET at=excluded.at').bind(c.id, game, k, t)));
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM feud_played WHERE church_id=? AND game=?').bind(c.id, game).first();
    if (n && n.n > 3000) await env.DB.prepare('DELETE FROM feud_played WHERE church_id=? AND game=? AND k IN (SELECT k FROM feud_played WHERE church_id=? AND game=? ORDER BY at LIMIT ?)').bind(c.id, game, c.id, game, n.n - 3000).run();
    return json(req, { ok: true });
  }
  if (b.action === 'save') {
    const game = GAMES_SETS.includes(b.game) ? b.game : 'bakbakan';
    const name = cleanText(b.name, 80), rounds = game === 'bakbakan' ? cleanRounds(b.rounds) : null, quiz = game === 'quizbee' ? cleanQuiz(b.data) : game === 'sabayan' ? cleanLive(b.data) : game === 'akyatan' ? cleanLadder(b.data) : game === 'henyo' ? cleanHenyo(b.data) : game === 'sinoako' ? cleanSinoAko(b.data) : null;
    const items = quiz ? quiz.qs.length + (quiz.drill && quiz.drill.on ? quiz.drill.items.length : 0) : rounds ? rounds.length : 0;
    if (!name) return fail(req, 'Please give the set a name.');
    if (!items) return fail(req, 'The set has no questions.');
    const pub = b.public ? 1 : 0, lang = LANGS.includes(b.lang) ? b.lang : 'mix', t = Date.now();
    if (pub && rounds && rounds.some(r => !r.answers.length)) return fail(req, 'To share a set, every question needs answers.');
    if (pub && quiz && (game === 'quizbee' || game === 'sabayan') && quiz.qs.some(q => q.type === 'id' ? !q.a : q.type === 'mc' && !q.choices[q.ai])) return fail(req, 'To share a set, every question needs an answer.');
    const data = JSON.stringify(quiz || rounds), count = quiz ? quiz.qs.length : rounds.length;
    if (b.id) {
      const r = await env.DB.prepare('UPDATE feud_sets SET name=?, data=?, rounds=?, lang=?, public=?, updated_at=? WHERE id=? AND church_id=? AND game=?')
        .bind(name, data, count, lang, pub, t, str(b.id, 40), c.id, game).run();
      if (!r.meta || !r.meta.changes) return fail(req, 'Set not found.', 404);
      return json(req, { ok: true, id: str(b.id, 40) });
    }
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM feud_sets WHERE church_id=?').bind(c.id).first();
    if (n && n.n >= 200) return fail(req, 'You can keep up to 200 sets. Please delete some first.');
    const id = crypto.randomUUID();
    await env.DB.prepare('INSERT INTO feud_sets(id,church_id,name,data,rounds,lang,public,created_at,updated_at,game) VALUES(?,?,?,?,?,?,?,?,?,?)')
      .bind(id, c.id, name, data, count, lang, pub, t, t, game).run();
    return json(req, { ok: true, id });
  }
  if (b.action === 'delete') {
    await env.DB.prepare('DELETE FROM feud_sets WHERE id=? AND church_id=?').bind(str(b.id, 40), c.id).run();
    return json(req, { ok: true });
  }
  if (b.action === 'pin') {
    const pin = normPin(b.pin);
    if (pin.length < 4 || pin.length > 8) return fail(req, 'The PIN must be 4 to 8 numbers.');
    await env.DB.batch([
      env.DB.prepare('UPDATE feud_churches SET pin_hash=? WHERE id=?').bind(await sha(c.id + ':' + pin), c.id),
      env.DB.prepare('DELETE FROM feud_sessions WHERE church_id=? AND token_hash<>?').bind(c.id, await sha(bearer(req))),
    ]);
    return json(req, { ok: true });
  }
  if (b.action === 'delete-account') { // the church deletes itself and all its sets; needs the PIN again
    const row = await env.DB.prepare('SELECT pin_hash FROM feud_churches WHERE id=?').bind(c.id).first();
    const k = 'feud-login:' + c.code;
    if (await limited(env, k, 8, 30)) return fail(req, 'Too many tries. Please wait 30 minutes.', 429);
    if (!row || !sameText(row.pin_hash, await sha(c.id + ':' + normPin(b.pin)))) { await failed(env, k, 30); return fail(req, 'The PIN is not right.', 403); }
    await deleteChurch(env, c.id);
    return json(req, { ok: true, deleted: true });
  }
  if (b.action === 'logout') {
    await env.DB.prepare('DELETE FROM feud_sessions WHERE token_hash=?').bind(await sha(bearer(req))).run();
    return json(req, { ok: true });
  }
  return fail(req, 'Unknown action');
}

async function deleteChurch(env, id) {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM feud_sets WHERE church_id=?').bind(id),
    env.DB.prepare('DELETE FROM feud_sessions WHERE church_id=?').bind(id),
    env.DB.prepare('DELETE FROM feud_played WHERE church_id=?').bind(id),
    env.DB.prepare('DELETE FROM feud_churches WHERE id=?').bind(id),
  ]);
}

async function libraryList(req, env, url) {
  const q = cleanText(url.searchParams.get('q'), 60).toLowerCase(), lang = url.searchParams.get('lang');
  const sort = url.searchParams.get('sort') === 'new' ? 's.updated_at DESC' : 's.uses DESC, s.updated_at DESC';
  const off = Math.max(0, Math.min(2000, int(url.searchParams.get('offset')) || 0));
  const game = GAMES_SETS.includes(url.searchParams.get('game')) ? url.searchParams.get('game') : 'bakbakan';
  const where = ['s.public=1', 's.hidden=0', 's.game=?'], args = [game];
  if (LANGS.includes(lang)) { where.push('s.lang=?'); args.push(lang); }
  if (q) { where.push('(lower(s.name) LIKE ? OR lower(s.data) LIKE ? OR lower(c.name) LIKE ?)'); const l = '%' + q.replace(/[%_]/g, '') + '%'; args.push(l, l, l); }
  const r = await env.DB.prepare(`SELECT s.id, s.name, s.rounds, s.lang, s.uses, s.updated_at, s.data, s.game, s.church_id, c.name AS church FROM feud_sets s JOIN feud_churches c ON c.id=s.church_id
    WHERE ${where.join(' AND ')} ORDER BY ${sort} LIMIT 30 OFFSET ${off}`).bind(...args).all();
  return json(req, { ok: true, sets: r.results.map(x => {
    const o = { id: x.id, name: x.name, church: x.church, game: x.game, count: x.rounds, lang: x.lang, uses: x.uses, official: x.church_id === OFFICIAL, updated: x.updated_at };
    if (x.game === 'quizbee' || x.game === 'akyatan' || x.game === 'henyo' || x.game === 'sinoako' || x.game === 'sabayan') o.data = JSON.parse(x.data); else o.rounds = JSON.parse(x.data);
    return o;
  }) });
}

async function libraryAct(req, env) {
  const b = await body(req), id = str(b.id, 40);
  const s = await env.DB.prepare('SELECT id, reports FROM feud_sets WHERE id=? AND public=1').bind(id).first();
  if (!s) return fail(req, 'Set not found.', 404);
  const who = (await sha('feud:' + ipOf(req))).slice(0, 16);
  if (b.action === 'use') {
    const k = 'feud-use:' + id + ':' + who;
    if (!(await limited(env, k, 1, 1440))) { await failed(env, k, 1440); await env.DB.prepare('UPDATE feud_sets SET uses=uses+1 WHERE id=?').bind(id).run(); }
    return json(req, { ok: true });
  }
  if (b.action === 'report') {
    const k = 'feud-rep:' + id + ':' + who;
    if (!(await limited(env, k, 1, 60 * 24 * 365))) {
      await failed(env, k, 60 * 24 * 365);
      await env.DB.prepare('UPDATE feud_sets SET reports=reports+1, hidden=CASE WHEN reports+1>=3 AND church_id!=? THEN 1 ELSE hidden END WHERE id=?').bind(OFFICIAL, id).run();
    }
    return json(req, { ok: true });
  }
  return fail(req, 'Unknown action');
}


/* "Forgot my PIN": a church asks the Dunong admin to reset its PIN. Saved here and emailed to the admin. */
const ADMIN_EMAIL = 'balitangpanalo@gmail.com';
async function pinRequest(req, env) {
  const b = await body(req);
  const code = normCode(b.code).slice(0, 8), churchName = cleanText(b.church, 80), who = cleanText(b.name, 60),
    contact = cleanText(b.contact, 100), message = cleanText(b.message, 500);
  if (!churchName && !code) return fail(req, 'Please type your church code or church name.');
  if (!who || !contact) return fail(req, 'Please type your name and how we can reach you.');
  const k = 'feud-pinreq:' + ipOf(req);
  if (await limited(env, k, 5, 60)) return fail(req, 'Too many requests. Please wait an hour.', 429);
  await failed(env, k, 60);
  const c = code ? await env.DB.prepare('SELECT name FROM feud_churches WHERE code=?').bind(code).first() : null;
  const id = crypto.randomUUID(), t = Date.now();
  await env.DB.prepare(`INSERT INTO feud_pin_requests(id,code,found_name,church_name,contact_name,contact,message,created_at,ip_hash) VALUES(?,?,?,?,?,?,?,?,?)`)
    .bind(id, code, c ? c.name : null, churchName, who, contact, message, t, (await sha('feud:' + ipOf(req))).slice(0, 16)).run();
  let emailed = false;
  if (env.MAIL) {
    const when = new Date(t).toLocaleString('en-PH', { timeZone: 'Asia/Manila' });
    const text = [
      'A church asked for a Bible Bakbakan PIN reset.', '',
      'Church code: ' + (code || '(not given)') + (code ? (c ? '  ✓ found: ' + c.name : '  ✗ no church with this code') : ''),
      'Church name they typed: ' + (churchName || '(not given)'),
      'Name: ' + who,
      'Contact: ' + contact,
      'Message: ' + (message || '(none)'),
      'Sent: ' + when + ' (Manila time)', '',
      'To reset the PIN: open https://laro.dunong.org/bakbakan/play/#admin , type the admin key if asked,',
      'then in "Admin: church account" type the code, a new PIN, and press Reset PIN.',
      'Then send the new PIN to the contact above. Check first that the person really belongs to that church.',
    ].join('\n');
    const mail = { to: ADMIN_EMAIL, from: { email: 'noreply@dunong.org', name: 'Dunong Laro' },
      subject: 'PIN reset request: ' + (c ? c.name : churchName || code) + (code ? ' (' + code + ')' : ''), text };
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact)) mail.replyTo = contact;
    try { await env.MAIL.send(mail); emailed = true; } catch (e) { emailed = false; }
    if (emailed) await env.DB.prepare('UPDATE feud_pin_requests SET emailed=1 WHERE id=?').bind(id).run();
  }
  return json(req, { ok: true });
}

async function feudAdmin(req, env, url) {
  if (!(await isAdmin(req, env))) return fail(req, 'Admin key not accepted.', 401);
  if (req.method === 'GET') {
    const r = await env.DB.prepare(`SELECT s.id, s.name, s.rounds, s.lang, s.uses, s.reports, s.hidden, s.updated_at, s.game, c.name AS church, c.code
      FROM feud_sets s JOIN feud_churches c ON c.id=s.church_id WHERE s.public=1 ORDER BY s.hidden DESC, s.reports DESC, s.updated_at DESC LIMIT 300`).all();
    return json(req, { ok: true, sets: r.results });
  }
  const b = await body(req);
  if (b.action === 'hide' || b.action === 'unhide') {
    await env.DB.prepare('UPDATE feud_sets SET hidden=?, reports=CASE WHEN ?=0 THEN 0 ELSE reports END WHERE id=?').bind(b.action === 'hide' ? 1 : 0, b.action === 'hide' ? 1 : 0, str(b.id, 40)).run();
    return json(req, { ok: true });
  }
  if (b.action === 'unpublish') {
    await env.DB.prepare('UPDATE feud_sets SET public=0 WHERE id=?').bind(str(b.id, 40)).run();
    return json(req, { ok: true });
  }
  if (b.action === 'pin-requests') {
    const r = await env.DB.prepare('SELECT id,code,found_name,church_name,contact_name,contact,message,created_at,done,emailed FROM feud_pin_requests ORDER BY done, created_at DESC LIMIT 100').all();
    return json(req, { ok: true, requests: r.results });
  }
  if (b.action === 'pin-request-done') {
    await env.DB.prepare('UPDATE feud_pin_requests SET done=1 WHERE id=?').bind(str(b.id, 40)).run();
    return json(req, { ok: true });
  }
  if (b.action === 'church') { // look up a church by code
    const c = await env.DB.prepare('SELECT id, code, name, kind, created_at FROM feud_churches WHERE code=?').bind(normCode(b.code)).first();
    if (!c) return fail(req, 'Church not found.', 404);
    const n = await env.DB.prepare('SELECT COUNT(*) AS n, SUM(public) AS pub FROM feud_sets WHERE church_id=?').bind(c.id).first();
    return json(req, { ok: true, code: c.code, name: c.name, kind: c.kind, created: c.created_at, sets: n.n, shared: n.pub || 0 });
  }
  if (b.action === 'delete-church') {
    const c = await env.DB.prepare('SELECT id FROM feud_churches WHERE code=?').bind(normCode(b.code)).first();
    if (!c) return fail(req, 'Church not found.', 404);
    await deleteChurch(env, c.id);
    return json(req, { ok: true, deleted: true });
  }
  if (b.action === 'pin') { // a church forgot its PIN
    const c = await env.DB.prepare('SELECT id FROM feud_churches WHERE code=?').bind(normCode(b.code)).first(), pin = normPin(b.pin);
    if (!c) return fail(req, 'Church not found.', 404);
    if (pin.length < 4 || pin.length > 8) return fail(req, 'The PIN must be 4 to 8 numbers.');
    await env.DB.batch([
      env.DB.prepare('UPDATE feud_churches SET pin_hash=? WHERE id=?').bind(await sha(c.id + ':' + pin), c.id),
      env.DB.prepare('DELETE FROM feud_sessions WHERE church_id=?').bind(c.id),
    ]);
    return json(req, { ok: true });
  }
  return fail(req, 'Unknown action');
}

/* Runs the clean-up at most once a day, after the first request of the day (no timer setup needed). */
async function dailyCleanup(env) {
  const day = now().slice(0, 10);
  const r = await env.DB.prepare(`INSERT INTO attempts(key,n,until) VALUES('cleanup-day',1,?)
    ON CONFLICT(key) DO UPDATE SET until=excluded.until, n=attempts.n+1 WHERE attempts.until < excluded.until`).bind(day).run();
  if (r.meta && r.meta.changes) await cleanup(env);
}

/* ---------- Bible Sabayan: live rooms (see live.js) ---------- */
const LIVE_ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ';
async function liveNew(req, env) {
  const ip = req.headers.get('CF-Connecting-IP') || 'x';
  if (await limited(env, 'live:' + ip, 30, 60)) return fail(req, 'Too many rooms from this connection. Please try again later.', 429);
  await failed(env, 'live:' + ip, 60);
  for (let i = 0; i < 6; i++) {
    let code = ''; for (const b of crypto.getRandomValues(new Uint8Array(5))) code += LIVE_ALPHA[b % LIVE_ALPHA.length];
    const host = token(), r = await env.LIVE.get(env.LIVE.idFromName(code)).fetch('https://live/create', { method: 'POST', body: JSON.stringify({ code, host }) });
    if ((await r.json()).ok) return json(req, { ok: true, code, host });
  }
  return fail(req, 'Could not open a room. Please try again.', 503);
}
const liveCode = url => str(url.searchParams.get('code'), 8).toUpperCase().replace(/[^A-Z]/g, '');
async function livePeek(req, env, url) {
  const code = liveCode(url); if (code.length !== 5) return fail(req, 'No such room', 404);
  const d = await (await env.LIVE.get(env.LIVE.idFromName(code)).fetch('https://live/peek')).json();
  return d.ok ? json(req, d) : fail(req, 'No such room', 404);
}
async function liveSocket(req, env, url) {
  const code = liveCode(url), o = req.headers.get('Origin');
  if (code.length !== 5) return new Response('No such room', { status: 404 });
  if (o && !ALLOWED_ORIGINS.includes(o)) return new Response('Not allowed', { status: 403 });
  return env.LIVE.get(env.LIVE.idFromName(code)).fetch(req);
}

export default {
  async scheduled(event, env, ctx) { ctx.waitUntil(cleanup(env)); },
  async fetch(req, env, ctx) {
    if (ctx && ctx.waitUntil) ctx.waitUntil(dailyCleanup(env).catch(() => {}));
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
    const url = new URL(req.url), p = url.pathname.replace(/\/+$/, '');
    try {
      if (p === '' || p === '/v1') return json(req, { ok: true, name: 'Dunong Basa records API' });
      if (req.method === 'POST') {
        if (p === '/v1/apply') return await apply(req, env);
        if (p === '/v1/join') return await join(req, env);
        if (p === '/v1/sync') return await sync(req, env);
        if (p === '/v1/coord/login') return await coordLogin(req, env);
        if (p === '/v1/coord/tutor') return await coordTutor(req, env, url);
        if (p === '/v1/coord/newcode') return await coordNewCode(req, env, url);
        if (p === '/v1/coord/erase') return await coordErase(req, env, url);
        if (p === '/v1/admin/act') return await adminAct(req, env);
        if (p === '/v1/laro/scores') return await laroAdd(req, env);
        if (p === '/v1/laro/delete') return await laroDelete(req, env);
        if (p === '/v1/laro/feud/new') return await feudNew(req, env);
        if (p === '/v1/laro/feud/answer') return await feudAnswer(req, env);
        if (p === '/v1/laro/feud/set') return await feudSet(req, env);
        if (p === '/v1/laro/feud/church/new') return await churchNew(req, env);
        if (p === '/v1/laro/feud/church/login') return await churchLogin(req, env);
        if (p === '/v1/laro/feud/church') return await churchAct(req, env);
        if (p === '/v1/laro/feud/library') return await libraryAct(req, env);
        if (p === '/v1/laro/feud/pin-request') return await pinRequest(req, env);
        if (p === '/v1/laro/feud/admin') return await feudAdmin(req, env, url);
        if (p === '/v1/laro/live/new') return await liveNew(req, env);
      }
      if (req.method === 'GET') {
        if (p === '/v1/laro/live/ws') return await liveSocket(req, env, url);
        if (p === '/v1/laro/live/room') return await livePeek(req, env, url);
        if (p === '/v1/me') return await me(req, env);
        if (p === '/v1/coord/summary') return await coordSummary(req, env, url);
        if (p === '/v1/coord/export.csv') return await coordExport(req, env, url);
        if (p === '/v1/admin/orgs') return await adminList(req, env);
        if (p === '/v1/laro/scores') return await laroList(req, env, url);
        if (p === '/v1/laro/feud/survey') return await feudGet(req, env, url);
        if (p === '/v1/laro/feud/results') return await feudResults(req, env, url);
        if (p === '/v1/laro/feud/church') return await churchMe(req, env);
        if (p === '/v1/laro/feud/library') return await libraryList(req, env, url);
        if (p === '/v1/laro/feud/admin') return await feudAdmin(req, env, url);
      }
      return fail(req, 'Not found', 404);
    } catch (e) {
      return fail(req, 'Something went wrong. Please try again.', 500);
    }
  },
};
