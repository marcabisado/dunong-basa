// Bible Sabayan (laro.dunong.org/sabayan): live rooms for the phone quiz.
// One Durable Object per room. The host screen and every phone keep one WebSocket open to it.
// The room keeps the score: it stamps each answer with its own clock, so phones cannot change their time or points.
import { DurableObject } from 'cloudflare:workers';

const MAX_PLAYERS = 250, IDLE_MS = 3 * 3600e3, GRACE_MS = 600;
const BAD = ['puta', 'gago', 'tanga', 'bobo', 'tarantado', 'pakyu', 'ulol', 'leche', 'fuck', 'shit', 'bitch', 'sex', 'porn', 'dick', 'pussy', 'nigg'];
const txt = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const rid = n => { const a = 'abcdefghjkmnpqrstuvwxyz23456789'; let s = ''; const r = crypto.getRandomValues(new Uint8Array(n)); for (const b of r) s += a[b % a.length]; return s; };

export class LiveRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.s = null; this.ans = null;
    // Phones send 'ping' to keep their link open; the answer goes out without waking the room.
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async load() { if (!this.s) this.s = (await this.ctx.storage.get('s')) || null; return this.s; }
  save() { return this.ctx.storage.put('s', this.s); }
  async answers() {
    if (!this.ans) { this.ans = new Map(); for (const [k, v] of await this.ctx.storage.list({ prefix: 'a:' })) this.ans.set(k.slice(2), v); }
    return this.ans;
  }
  async clearAnswers() { const a = await this.answers(); if (a.size) await this.ctx.storage.delete([...a.keys()].map(k => 'a:' + k)); this.ans = new Map(); }

  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname.endsWith('/create')) {
      const b = await req.json();
      if (await this.load()) return Response.json({ ok: false });
      this.s = { code: b.code, host: b.host, phase: 'lobby', teams: null, title: '', locked: false, players: {}, q: null, n: 0, seq: 0, last: Date.now() };
      await this.save(); await this.ctx.storage.setAlarm(Date.now() + IDLE_MS);
      return Response.json({ ok: true });
    }
    const s = await this.load();
    if (url.pathname.endsWith('/peek')) return Response.json(s ? { ok: true, phase: s.phase, teams: s.teams, title: s.title, locked: s.locked, players: Object.keys(s.players).length } : { ok: false });
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
    if (!s) return new Response('No such room', { status: 404 });
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].serializeAttachment({ role: '' });
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  /* ---------- sending ---------- */
  socks(role, pid) { return this.ctx.getWebSockets().filter(w => { const a = w.deserializeAttachment() || {}; return a.role === role && (pid === undefined || a.pid === pid); }); }
  send(ws, o) { try { ws.send(JSON.stringify(o)); } catch (e) {} }
  toHost(o) { const m = JSON.stringify(o); for (const w of this.socks('h')) { try { w.send(m); } catch (e) {} } }
  online() { const on = new Set(); for (const w of this.socks('p')) on.add(w.deserializeAttachment().pid); return on; }
  roster() { const on = this.online(), P = this.s.players; return Object.keys(P).map(id => ({ id, n: P[id].n, tm: P[id].tm, sc: P[id].sc, on: on.has(id) })); }
  ranks() { const P = this.s.players, ids = Object.keys(P).sort((a, b) => P[b].sc - P[a].sc || P[a].j - P[b].j), r = {}; ids.forEach((id, i) => { r[id] = i > 0 && P[ids[i - 1]].sc === P[id].sc ? r[ids[i - 1]] : i + 1; }); return { ids, r }; }
  teamTable() {
    const s = this.s; if (!s.teams) return null;
    return s.teams.map((name, i) => { const m = Object.values(s.players).filter(p => p.tm === i); return { i, name, n: m.length, avg: m.length ? Math.round(m.reduce((a, p) => a + p.sc, 0) / m.length) : 0 }; }).sort((a, b) => b.avg - a.avg);
  }
  qPublic(q) { return { i: q.i, n: this.s.n, text: q.text, ch: q.ch, time: q.time, left: Math.max(0, q.ends - GRACE_MS - Date.now()) }; }
  hostState() { const s = this.s; return { t: 'state', code: s.code, phase: s.phase, teams: s.teams, title: s.title, locked: s.locked, n: s.n, players: this.roster(), q: s.q && s.phase !== 'lobby' ? { i: s.q.i, left: Math.max(0, s.q.ends - GRACE_MS - Date.now()) } : null, res: s.res || null, final: s.phase === 'final' ? this.finalHost() : null }; }
  finalHost() { const rk = this.ranks(), P = this.s.players; return { all: rk.ids.map(id => ({ n: P[id].n, tm: P[id].tm, sc: P[id].sc, rank: rk.r[id] })), teams: this.teamTable() }; }
  playerState(pid) {
    const s = this.s, p = s.players[pid], o = { t: 'you', id: pid, k: p.k, name: p.n, tm: p.tm, score: p.sc, phase: s.phase, teams: s.teams, title: s.title, n: s.n };
    if (s.phase === 'q') { o.q = this.qPublic(s.q); o.picked = this.ans && this.ans.has(pid) ? this.ans.get(pid).c : null; }
    if (s.phase === 'reveal' || s.phase === 'final') { const rk = this.ranks(); o.res = this.resFor(pid, rk); if (s.phase === 'final') o.final = this.finalFor(pid, rk); }
    return o;
  }
  resFor(pid, rk) { const s = this.s, p = s.players[pid]; return { i: s.q ? s.q.i : -1, right: s.q ? s.q.right : -1, yours: p.la == null ? -1 : p.la, ok: !!p.ok, gain: p.g || 0, score: p.sc, rank: rk.r[pid], of: rk.ids.length, streak: p.st || 0 }; }
  finalFor(pid, rk) { const s = this.s, P = s.players; return { rank: rk.r[pid], of: rk.ids.length, score: P[pid].sc, top: rk.ids.slice(0, 3).map(id => ({ n: P[id].n, sc: P[id].sc })), teams: this.teamTable(), tm: P[pid].tm }; }

  /* ---------- messages ---------- */
  async webSocketMessage(ws, raw) {
    let m; try { m = JSON.parse(typeof raw === 'string' ? raw : ''); } catch (e) { return; }
    const s = await this.load(); if (!s || !m || typeof m.t !== 'string') return;
    const at = ws.deserializeAttachment() || {};
    if (m.t === 'ping') { this.send(ws, { t: 'pong' }); return; }
    if (m.t === 'host') {
      if (m.key !== s.host) { this.send(ws, { t: 'err', e: 'key' }); ws.close(4001, 'key'); return; }
      ws.serializeAttachment({ role: 'h' }); await this.answers(); s.last = Date.now();
      this.send(ws, this.hostState()); if (s.phase === 'q') this.send(ws, { t: 'count', a: this.ans.size, of: this.online().size });
      return;
    }
    if (m.t === 'join') return this.join(ws, m);
    if (at.role === 'p') { if (m.t === 'ans') return this.answer(at.pid, m); return; }
    if (at.role !== 'h') return;
    s.last = Date.now();
    if (m.t === 'cfg') {
      if (s.phase !== 'lobby') return;
      const teams = Array.isArray(m.teams) ? m.teams.slice(0, 6).map(x => txt(x, 24)).filter(Boolean) : null;
      s.teams = teams && teams.length >= 2 ? teams : null; s.title = txt(m.title, 60);
      for (const p of Object.values(s.players)) if (!s.teams) p.tm = -1; else if (!(p.tm >= 0 && p.tm < s.teams.length)) p.tm = -1;
      await this.save(); this.toHost(this.hostState());
      for (const w of this.socks('p')) this.send(w, this.playerState(w.deserializeAttachment().pid));
    } else if (m.t === 'lock') { s.locked = !!m.on; await this.save(); this.toHost(this.hostState()); }
    else if (m.t === 'kick') { await this.kick(txt(m.id, 12)); }
    else if (m.t === 'q') { await this.ask(m); }
    else if (m.t === 'reveal') { if (s.phase === 'q') await this.reveal(); }
    else if (m.t === 'final') { await this.final(); }
    else if (m.t === 'again') {
      for (const p of Object.values(s.players)) { p.sc = 0; p.st = 0; p.g = 0; p.ok = false; p.la = null; }
      s.phase = 'lobby'; s.q = null; s.res = null; s.n = 0; await this.clearAnswers(); await this.save(); this.toHost(this.hostState());
      for (const w of this.socks('p')) this.send(w, this.playerState(w.deserializeAttachment().pid));
    } else if (m.t === 'close') { await this.shut('closed'); }
  }

  async join(ws, m) {
    const s = this.s; await this.answers();
    let pid = txt(m.id, 12), p = pid && s.players[pid];
    if (p && p.k !== m.k) p = null;
    if (!p) {
      if (s.locked || s.phase === 'final') { this.send(ws, { t: 'err', e: 'locked' }); return; }
      if (Object.keys(s.players).length >= MAX_PLAYERS) { this.send(ws, { t: 'err', e: 'full' }); return; }
      let name = txt(m.name, 16); const low = name.toLowerCase().replace(/[^a-z]/g, '');
      if (!name || BAD.some(b => low.includes(b))) { this.send(ws, { t: 'err', e: 'name' }); return; }
      const used = new Set(Object.values(s.players).map(x => x.n.toLowerCase())); let n2 = name, c = 2;
      while (used.has(n2.toLowerCase())) n2 = name.slice(0, 13) + ' ' + c++;
      let tm = -1; if (s.teams) { tm = Number.isInteger(m.team) && m.team >= 0 && m.team < s.teams.length ? m.team : -1; if (tm < 0) { this.send(ws, { t: 'err', e: 'team', teams: s.teams }); return; } }
      pid = rid(8); p = s.players[pid] = { n: n2, k: rid(12), tm, sc: 0, st: 0, g: 0, ok: false, la: null, j: s.seq++ };
      await this.save();
    }
    for (const w of this.socks('p', pid)) if (w !== ws) { try { w.close(4002, 'moved'); } catch (e) {} }
    ws.serializeAttachment({ role: 'p', pid });
    this.send(ws, this.playerState(pid));
    this.toHost({ t: 'players', players: this.roster() });
  }

  async kick(pid) {
    const s = this.s; if (!s.players[pid]) return;
    for (const w of this.socks('p', pid)) { this.send(w, { t: 'err', e: 'kicked' }); try { w.close(4003, 'kicked'); } catch (e) {} }
    delete s.players[pid]; const a = await this.answers(); if (a.has(pid)) { a.delete(pid); await this.ctx.storage.delete('a:' + pid); }
    await this.save(); this.toHost({ t: 'players', players: this.roster() });
  }

  async ask(m) {
    const s = this.s; if (s.phase === 'q') return;
    const q = m.q || {}, ch = (Array.isArray(q.ch) ? q.ch : []).slice(0, 4).map(x => txt(x, 120)).filter(Boolean);
    const right = Number.isInteger(q.right) ? q.right : -1, time = Math.max(5, Math.min(120, Math.round(+q.time) || 20));
    if (ch.length < 2 || right < 0 || right >= ch.length || !txt(q.text, 300)) return;
    await this.clearAnswers();
    for (const p of Object.values(s.players)) { p.g = 0; p.ok = false; p.la = null; }
    s.n = Math.max(1, Math.min(200, Math.round(+m.n) || 1));
    s.q = { i: Math.max(0, Math.round(+m.i) || 0), text: txt(q.text, 300), ch, right, time, ref: txt(q.ref, 60), start: Date.now(), ends: Date.now() + time * 1000 + GRACE_MS };
    s.phase = 'q'; s.res = null; await this.save(); await this.ctx.storage.setAlarm(s.q.ends);
    const pub = { t: 'q', q: this.qPublic(s.q) };
    for (const w of this.socks('p')) this.send(w, pub);
    this.toHost({ t: 'asked', i: s.q.i, left: s.q.time * 1000 }); this.toHost({ t: 'count', a: 0, of: this.online().size });
  }

  async answer(pid, m) {
    const s = this.s; if (s.phase !== 'q' || !s.players[pid] || m.i !== s.q.i) return;
    const a = await this.answers(); if (a.has(pid)) return;
    const c = Number.isInteger(m.c) ? m.c : -1, now = Date.now(); if (c < 0 || c >= s.q.ch.length || now > s.q.ends) return;
    const v = { c, at: now }; a.set(pid, v); await this.ctx.storage.put('a:' + pid, v);
    for (const w of this.socks('p', pid)) this.send(w, { t: 'ack', i: s.q.i, c });
    const on = this.online(); this.toHost({ t: 'count', a: a.size, of: on.size });
    if ([...on].every(id => a.has(id))) await this.reveal();
  }

  async reveal() {
    const s = this.s; if (s.phase !== 'q') return;
    const a = await this.answers(), q = s.q, dist = q.ch.map(() => 0), span = q.time * 1000;
    for (const [pid, p] of Object.entries(s.players)) {
      const v = a.get(pid);
      if (!v) { p.st = 0; p.g = 0; p.ok = false; p.la = null; continue; }
      dist[v.c]++; p.la = v.c;
      if (v.c === q.right) { const left = Math.max(0, Math.min(1, (q.start + span - v.at) / span)); p.st = (p.st || 0) + 1; p.ok = true; p.g = Math.round(500 + 500 * left) + 50 * Math.min(4, p.st - 1); p.sc += p.g; }
      else { p.st = 0; p.g = 0; p.ok = false; }
    }
    s.phase = 'reveal'; const rk = this.ranks(), P = s.players;
    s.res = { i: q.i, right: q.right, ref: q.ref, dist, answered: a.size, top: rk.ids.slice(0, 10).map(id => ({ n: P[id].n, tm: P[id].tm, sc: P[id].sc, g: P[id].g, st: P[id].st })), teams: this.teamTable(), fastest: this.fastest(a, q) };
    await this.save(); await this.ctx.storage.setAlarm(Date.now() + IDLE_MS);
    for (const w of this.socks('p')) { const pid = w.deserializeAttachment().pid; if (P[pid]) this.send(w, { t: 'res', res: this.resFor(pid, rk) }); }
    this.toHost({ t: 'res', res: s.res, players: this.roster() });
  }
  fastest(a, q) { let best = null; for (const [pid, v] of a) if (v.c === q.right && this.s.players[pid] && (!best || v.at < best.at)) best = { at: v.at, n: this.s.players[pid].n }; return best ? { n: best.n, ms: best.at - q.start } : null; }

  async final() {
    const s = this.s; if (s.phase === 'q') await this.reveal();
    s.phase = 'final'; await this.save(); const rk = this.ranks(), P = s.players;
    for (const w of this.socks('p')) { const pid = w.deserializeAttachment().pid; if (P[pid]) this.send(w, { t: 'final', final: this.finalFor(pid, rk) }); }
    this.toHost(Object.assign({ t: 'final' }, this.finalHost()));
  }

  async shut(why) {
    for (const w of this.ctx.getWebSockets()) { this.send(w, { t: 'err', e: why }); try { w.close(4004, why); } catch (e) {} }
    await this.ctx.storage.deleteAll(); this.s = null; this.ans = null;
  }

  async webSocketClose(ws) { const at = ws.deserializeAttachment() || {}; if (at.role === 'p' && (await this.load())) this.toHost({ t: 'players', players: this.roster() }); }
  async webSocketError(ws) { return this.webSocketClose(ws); }

  async alarm() {
    const s = await this.load(); if (!s) return;
    if (s.phase === 'q' && s.q) { if (Date.now() >= s.q.ends) await this.reveal(); else await this.ctx.storage.setAlarm(s.q.ends); return; }
    if (Date.now() - s.last >= IDLE_MS - 1000) await this.shut('expired'); else await this.ctx.storage.setAlarm(s.last + IDLE_MS);
  }
}
