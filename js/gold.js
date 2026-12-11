/*
 * gold.js — the gold records: every perfect song (every fact found) is
 * remembered, and every lobby hangs them on its wall (see lobby.js).
 *
 * Gold.add({ id, title, artist, mode }) remembers one (newest first, with
 * today's date); Gold.list() gives them back. They're kept in localStorage
 * under "upbeat.gold". Where that's blocked (private windows, strict
 * settings, a full store), they're kept in memory for as long as the page is
 * open instead: the records still hang in the lobby, just not for next time.
 */

const Gold = (() => {
  const KEY = 'upbeat.gold';
  const MAX = 300;          // the most remembered (the lobby shows the newest ~10 and counts the rest)
  let memory = null;        // the list, while localStorage can't be written (or read)

  const pad = (n) => String(n).padStart(2, '0');
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const text = (v, max) => String(v == null ? '' : v).slice(0, max);
  // One record as it's kept: only these fields, as short plain strings.
  function clean(e) {
    return {
      id: text(e.id, 80),
      title: text(e.title, 120),
      artist: text(e.artist, 120),
      date: /^\d{4}-\d\d-\d\d$/.test(e.date || '') ? e.date : today(),
      mode: e.mode === 'daily' ? 'daily' : 'unlimited',
    };
  }
  const valid = (e) => e && typeof e === 'object' && typeof e.title === 'string' && e.title.length > 0;

  function storage() {
    try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch (err) { return null; }   // (reading it can throw)
  }
  function list() {
    if (memory) return memory.slice();
    const store = storage();
    if (!store) return [];
    try {
      const saved = JSON.parse(store.getItem(KEY) || '[]');
      return Array.isArray(saved) ? saved.filter(valid).map(clean).slice(0, MAX) : [];
    } catch (err) {
      return [];   // blocked, or not ours: nothing remembered
    }
  }
  function add(entry) {
    if (!valid(entry)) return list();
    const next = [clean(entry), ...list()].slice(0, MAX);
    const store = storage();
    try {
      if (!store) throw new Error('no storage');
      store.setItem(KEY, JSON.stringify(next));
      memory = null;
    } catch (err) {
      memory = next;   // keep them for this visit
    }
    return next.slice();
  }

  return { add, list, KEY, MAX };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = { Gold };
