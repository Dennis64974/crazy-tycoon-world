// 🛡️ Going public (TASKS P4, P5, P10, P13): abuse limits per IP, chat/name filter, moderator commands, error log, analytics log.
// Used by server.js. Writes next to the save: errors.log, events.log (analytics: player ids only, no names or IPs),
// reports.txt (player /report), mod.log (moderator actions). Mutes/bans live in the save (p.mute, p.ban, W.mod.ipBans).
const fs = require('fs');
const path = require('path');

module.exports = function makeSafety({ dir }) {
  const file = (n) => path.join(dir, n);
  const append = (n, line) => fs.appendFile(file(n), line, (e) => { if (e) origError('safety: write failed', n, e.message); });

  // ---------- P10: error log (data/errors.log, read it with: npm run deploy -- errors) ----------
  const origError = console.error.bind(console);
  let errBytes = 0; try { errBytes = fs.statSync(file('errors.log')).size; } catch {}
  const errLine = (args) => `[${new Date().toISOString()}] ` + args.map((a) => (a instanceof Error ? a.stack || a.message : typeof a === 'string' ? a : (() => { try { return JSON.stringify(a); } catch { return String(a); } })())).join(' ') + '\n';
  console.error = (...args) => {
    origError(...args);
    try {
      const line = errLine(args).slice(0, 8000);
      if (errBytes + line.length > 2e6) { try { fs.renameSync(file('errors.log'), file('errors.old.log')); } catch {} errBytes = 0; }   /* keep it small: one old copy */
      errBytes += line.length; append('errors.log', line);
    } catch {}
  };
  process.on('uncaughtExceptionMonitor', (e, origin) => { try { fs.appendFileSync(file('errors.log'), errLine([`💥 CRASH (${origin})`, e])); } catch {} });   /* only watches: Node still crashes as before (and gets restarted) */

  // ---------- P13: analytics events (one JSON line each; scripts/analytics.js makes the report) ----------
  const event = (e, o) => append('events.log', JSON.stringify({ ts: Date.now(), e, ...o }) + '\n');

  // ---------- P4: abuse limits ----------
  /* The client's IP. Behind Caddy (or the Cloudflare tunnel) the socket comes from this machine, so the real IP is the last
     X-Forwarded-For entry, the one our own proxy added. X-Forwarded-For from anywhere else is ignored (anyone can fake it).
     A loopback connection with no proxy header is local (npm run check, load tests, playing on the PC): no limits. */
  const LOOP = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
  function clientIp(req) {
    const sock = (req.socket && req.socket.remoteAddress) || '';
    const xff = req.headers['x-forwarded-for'];
    if (LOOP.has(sock) && xff) { const ip = String(xff).split(',').pop().trim().replace(/^::ffff:/, ''); return { ip: ip || sock, local: false }; }
    return { ip: sock.replace(/^::ffff:/, ''), local: LOOP.has(sock) };
  }
  const LIMITS = { conns: 30, signupsPerHour: 8, signupsPerDay: 25, guestsPerHour: 6, guestsPerDay: 20, ipFails: 20, nameFails: 30, failWindow: 15 * 60e3, floodPerSec: 240 };
  const conns = new Map(), signups = new Map(), guests = new Map(), fails = new Map();
  const recent = (map, k, win) => { const now = Date.now(), a = (map.get(k) || []).filter((t) => now - t < win); if (a.length) map.set(k, a); else map.delete(k); return a; };
  setInterval(() => { for (const m of [signups, guests, fails]) for (const k of [...m.keys()]) recent(m, k, 86400e3); }, 10 * 60e3).unref();
  const connOpen = (ws) => { if (ws.local) return true; const n = (conns.get(ws.ip) || 0) + 1; if (n > LIMITS.conns) return false; conns.set(ws.ip, n); ws.counted = true; return true; };
  const connClose = (ws) => { if (!ws.counted) return; ws.counted = false; const n = (conns.get(ws.ip) || 1) - 1; if (n > 0) conns.set(ws.ip, n); else conns.delete(ws.ip); };
  function signupBlocked(ws) {
    if (ws.local) return '';
    const a = recent(signups, ws.ip, 86400e3), hour = a.filter((t) => Date.now() - t < 3600e3).length;
    return hour >= LIMITS.signupsPerHour || a.length >= LIMITS.signupsPerDay ? 'Too many new accounts from your network. Try again later.' : '';
  }
  const signupDone = (ws) => { if (!ws.local) { const a = recent(signups, ws.ip, 86400e3); a.push(Date.now()); signups.set(ws.ip, a); } };
  function guestBlocked(ws) {
    if (ws.local) return '';
    const a = recent(guests, ws.ip, 86400e3), hour = a.filter((t) => Date.now() - t < 3600e3).length;
    return hour >= LIMITS.guestsPerHour || a.length >= LIMITS.guestsPerDay ? 'Too many guest sessions from your network. Try again later or sign in.' : '';
  }
  const guestDone = (ws) => { if (!ws.local) { const a = recent(guests, ws.ip, 86400e3); a.push(Date.now()); guests.set(ws.ip, a); } };
  function authBlocked(ws, lname) {
    if (ws.local) return '';
    if (recent(fails, 'ip:' + ws.ip, LIMITS.failWindow).length >= LIMITS.ipFails) return 'Too many wrong tries from your network. Wait 15 minutes.';
    if (lname && recent(fails, 'n:' + lname, LIMITS.failWindow).length >= LIMITS.nameFails) return 'Too many wrong tries for this name. Wait 15 minutes.';
    return '';
  }
  const authFail = (ws, lname) => { if (ws.local) return; for (const k of ['ip:' + ws.ip, lname && 'n:' + lname]) if (k) { const a = recent(fails, k, LIMITS.failWindow); a.push(Date.now()); fails.set(k, a); } };

  // ---------- P5: word filter ----------
  const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', '@': 'a', $: 's', '!': 'i', '|': 'i', '€': 'e' };
  const norm = (t) => String(t).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[013578@$!|€]/g, (c) => LEET[c]).replace(/[^a-z]/g, '');
  const rx = (w) => w.split('').map((c) => c + '+').join('');   /* "fuck" also catches "fuuuck" */
  /* chat: a word is masked when it STARTS with one of these (so "fucking" too) … */
  const PREFIX = ['fuck', 'motherf', 'shit', 'cunt', 'bitch', 'whore', 'slut', 'pussy', 'dick', 'asshole', 'bastard', 'jizz', 'porn', 'penis', 'vagina',
    'nigg', 'fagg', 'faggot', 'fagot', 'kike', 'retard', 'tranny', 'wetback', 'raghead', 'towelhead', 'hitler', 'nazi', 'pedophil', 'twat', 'wank'];
  /* … or IS one of these (short words that hide inside normal words: "assassin", "title", "grapes") */
  const EXACT = ['ass', 'arse', 'tit', 'tits', 'cock', 'cocks', 'cum', 'fag', 'fags', 'rape', 'raped', 'raping', 'rapist', 'spic', 'chink', 'coon', 'gook', 'beaner', 'dyke', 'kys', 'nonce', 'pedo', 'nigga', 'niga', 'shite'];
  const CHAT_RX = new RegExp('^(' + PREFIX.map(rx).join('|') + ')|^(' + EXACT.map(rx).join('|') + ')$');
  const NAME_RX = new RegExp(PREFIX.map(rx).join('|'));   /* names: anywhere in the name ("xXfuckXx") */
  const RESERVED = /admin|moderator|official|system|server|staff/;   /* nobody poses as staff */
  /* '' = fine, otherwise why it isn't (usernames, guild names and tags) */
  function badName(t) {
    const n = norm(t), parts = String(t).toLowerCase().split(/[^a-z0-9]+/).map(norm).filter(Boolean);
    if (NAME_RX.test(n) || parts.some((w) => CHAT_RX.test(w)) || CHAT_RX.test(n)) return 'That name is not allowed. Pick a different one.';
    if (RESERVED.test(n)) return 'Names can\'t look like staff (admin, moderator…). Pick a different one.';
    return '';
  }
  /* chat text with bad words replaced by stars; links are not allowed either (scams) */
  const cleanChat = (text) => text.replace(/\S+/g, (w) => (CHAT_RX.test(norm(w)) ? '*'.repeat(Math.min(8, w.length)) : w))
    .replace(/\b(https?:\/\/|www\.)\S+/gi, '[link removed]');

  // ---------- P5: moderators, mute, kick, ban, report ----------
  const MODS = (process.env.MODS || 'dennis').toLowerCase().split(',').map((x) => x.trim()).filter(Boolean);   /* user 2026-12-07: moderator = dennis */
  const isMod = (p) => MODS.includes(String(p.name).toLowerCase());
  const lastIp = new Map();   /* player id -> IP of their latest connection (this run only; used for IP bans) */
  const muteLeft = (p) => Math.max(0, (p.mute || 0) - Date.now());
  const banOf = (p) => (p.ban && (!p.ban.until || p.ban.until > Date.now()) ? p.ban : null);
  const ipBanned = (W, ws) => { if (ws.local || !W.mod) return false; const b = W.mod.ipBans[ws.ip]; if (b && b.until && b.until < Date.now()) delete W.mod.ipBans[ws.ip]; return !!W.mod.ipBans[ws.ip]; };
  const mins = (ms) => (ms >= 86400e3 ? Math.ceil(ms / 86400e3) + ' day(s)' : ms >= 3600e3 ? Math.ceil(ms / 3600e3) + ' hour(s)' : Math.ceil(ms / 60e3) + ' min');
  const modLog = (by, what) => append('mod.log', `[${new Date().toISOString().slice(0, 16).replace('T', ' ')}] ${by}: ${what}\n`);
  function tailFile(name, n = 40) {
    try {
      const raw = fs.readFileSync(file(name), 'utf8');
      const lines = raw.split(/\r?\n/).filter(Boolean);
      return lines.slice(-Math.max(1, Math.min(200, n | 0 || 40)));
    } catch { return []; }
  }
  const tailReports = (n = 40) => tailFile('reports.txt', n);
  const tailModLog = (n = 40) => tailFile('mod.log', n);
  /* shared mod action execution for both chat slash commands and the WS modAct handler */
  function applyAction(actor, target, action, opts = {}, ctx = {}) {
    if (!actor || !isMod(actor)) return { ok: false, err: 'Only moderators can do that.' };
    if (!target) return { ok: false, err: 'Player not found.' };
    if (isMod(target) && action !== 'unmute' && action !== 'unban') return { ok: false, err: 'Moderators can\'t do that to each other.' };
    const now = Date.now(), ts = ctx.sessions && ctx.sessions.get(target.id);
    if (action === 'mute') {
      const m = Math.min(60 * 24 * 30, Math.max(1, parseInt(opts.dur, 10) || 60));
      const why = String(opts.reason || '').slice(0, 200);
      target.mute = now + m * 60e3;
      if (ts && ctx.toast) ctx.toast(ts, `🔇 A moderator muted you for ${mins(m * 60e3)}.`, 'err');
      modLog(actor.name, `mute ${target.name} ${m} min${why ? ': ' + why : ''}`);
      return { ok: true, msg: `🔇 ${target.name} is muted for ${mins(m * 60e3)}.` };
    }
    if (action === 'unmute') {
      delete target.mute;
      if (ts && ctx.toast) ctx.toast(ts, '🔊 A moderator unmuted you.', 'good');
      modLog(actor.name, `unmute ${target.name}`);
      return { ok: true, msg: `🔊 ${target.name} can chat again.` };
    }
    if (action === 'kick') {
      const why = String(opts.reason || '').slice(0, 200);
      if (ts) try { ts.ws.close(4003, 'A moderator disconnected you.' + (why ? ' ' + why : ' Please follow the rules.')); } catch {}
      if (ts) modLog(actor.name, `kick ${target.name}${why ? ': ' + why : ''}`);
      return { ok: true, msg: ts ? `👢 ${target.name} was disconnected.` : `${target.name} is not online.` };
    }
    if (action === 'ban') {
      const days = Math.max(0, parseInt(opts.dur, 10) || 0), why = String(opts.reason || '').slice(0, 200);
      target.ban = { at: now, until: days ? now + days * 86400e3 : 0, by: actor.name, why };
      const ip = lastIp.get(target.id);   /* the network too (7 days at most: IPs change hands) */
      if (ip && ctx.W && ctx.W.mod) ctx.W.mod.ipBans[ip] = { until: now + Math.min(days || 7, 7) * 86400e3, name: target.name, by: actor.name };
      for (const tok of target.tokens || []) if (ctx.tokens) ctx.tokens.delete(tok);
      target.tokens = [];
      if (ts) try { ts.ws.close(4003, 'This account is banned' + (why ? ': ' + why : '.')); } catch {}
      modLog(actor.name, `ban ${target.name} ${days ? days + 'd' : 'permanent'}${ip ? ' +ip' : ''}: ${why}`);
      return { ok: true, msg: `⛔ ${target.name} is banned ${days ? 'for ' + days + ' day(s)' : 'for good'}${ip ? ' (and their network for ' + Math.min(days || 7, 7) + ' days)' : ''}.` };
    }
    if (action === 'unban') {
      delete target.ban;
      if (ctx.W && ctx.W.mod && ctx.W.mod.ipBans) {
        for (const [ip, b] of Object.entries(ctx.W.mod.ipBans)) if (b.name === target.name) delete ctx.W.mod.ipBans[ip];
      }
      modLog(actor.name, `unban ${target.name}`);
      return { ok: true, msg: `✅ ${target.name} is unbanned.` };
    }
    if (action === 'forceRename') {
      const why = String(opts.reason || 'Please choose a different username.').trim().slice(0, 200) || 'Please choose a different username.';
      target.mustRename = { by: actor.name, at: now, reason: why };
      if (ts) {
        if (ctx.send) ctx.send(ts, { t: 'mustRename', by: actor.name, at: now, reason: why });
        if (ctx.send && ctx.meState) ctx.send(ts, ctx.meState(ts));
        if (ctx.toast) ctx.toast(ts, `✏️ A moderator requested you change your username: ${why}`, 'err');
      }
      modLog(actor.name, `forceRename ${target.name}: ${why}`);
      return { ok: true, msg: `✏️ ${target.name} must pick a new username.` };
    }
    return { ok: false, err: 'Unknown moderation action.' };
  }
  const reportAt = new Map();
  /* chat commands; returns true when the text was a command. ctx = { db, W, sessions, tokens, chatLog, send, meState, err, toast, sysChat } */
  function command(s, text, ctx) {
    if (!/^\/(report|mute|unmute|kick|ban|unban|rename|mods|help|rules)\b/i.test(text)) return false;
    const [cmd0, who = '', ...rest] = text.slice(1).split(/\s+/), cmd = cmd0.toLowerCase(), p = s.p, now = Date.now();
    const acct = ctx.db.accounts[who.toLowerCase()], t = acct && ctx.db.players[acct.id];
    if (cmd === 'help') { ctx.toast(s, '💬 /report name reason · /hidechat · /showchat · /rules' + (isMod(p) ? ' · mod: /mute name [min] · /unmute · /kick · /ban name [days] reason · /unban · /rename name [reason]' : '')); return true; }
    if (cmd === 'rules') { ctx.toast(s, '📜 Be kind. No hate, slurs, threats, spam, scams or cheating. Rules: /rules.html'); return true; }
    if (cmd === 'mods') { ctx.toast(s, '🛡️ Moderators: ' + MODS.join(', ')); return true; }
    if (cmd === 'report') {
      if (p.isGuest) { ctx.err(s, 'Save your account first to report a player.'); return true; }
      if (!t) { ctx.err(s, 'Usage: /report name what happened'); return true; }
      if (now - (reportAt.get(p.id) || 0) < 30e3) { ctx.err(s, 'You just sent a report. Wait a little.'); return true; }
      reportAt.set(p.id, now);
      const said = ctx.chatLog.filter((c) => c.from && c.from.replace(/^\[\w+\] /, '') === t.name).slice(-8).map((c) => c.text).join(' | ');
      append('reports.txt', `[${new Date(now).toISOString().slice(0, 16).replace('T', ' ')}] ${p.name} reported ${t.name}: ${rest.join(' ').slice(0, 500) || '(no reason)'} · their recent chat: ${said.slice(0, 1500) || '(none)'}\n`);
      ctx.toast(s, `🚩 Thanks. Your report about ${t.name} was sent to the moderators.`, 'good'); return true;
    }
    if (!isMod(p)) { ctx.err(s, 'Only moderators can do that. To report someone: /report name reason'); return true; }
    if (!t) { ctx.err(s, `No player called "${who}".`); return true; }
    let action = cmd, opts = {};
    if (cmd === 'mute') {
      const dur = /^\d+$/.test(rest[0] || '') ? +rest.shift() : 60;
      opts = { dur, reason: rest.join(' ') };
    } else if (cmd === 'kick') {
      opts = { reason: rest.join(' ') };
    } else if (cmd === 'ban') {
      const days = /^\d+$/.test(rest[0] || '') ? +rest.shift() : 0;
      opts = { dur: days, reason: rest.join(' ') };
    } else if (cmd === 'rename') {
      action = 'forceRename';
      opts = { reason: rest.join(' ') };
    }
    const res = applyAction(p, t, action, opts, ctx);
    if (!res.ok) ctx.err(s, res.err);
    else ctx.toast(s, res.msg, 'good');
    return true;
  }

  return { LIMITS, clientIp, connOpen, connClose, signupBlocked, signupDone, guestBlocked, guestDone, authBlocked, authFail, badName, cleanChat, isMod, muteLeft, banOf, ipBanned, lastIp, applyAction, tailReports, tailModLog, command, event, mins };
};
