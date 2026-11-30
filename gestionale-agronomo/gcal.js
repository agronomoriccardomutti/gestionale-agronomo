/* Google Calendar ↔ verifiche: logica pura (nessuna rete, nessun DOM). Il pianificatore confronta gli elementi locali con gli eventi
   remoti e dice cosa fare; app.js esegue le chiamate. Testabile con Node. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./lib.js'));
  else root.GCal = factory(root.Lib);
})(typeof self !== 'undefined' ? self : this, function (L) {
  const TZ = 'Europe/Rome', KEY = 'gestionale';
  const nz = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const addMin = (hhmm, m) => { const [h, mi] = hhmm.split(':').map(Number), t = Math.min(23 * 60 + 59, h * 60 + mi + m); return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'); };

  /* elementi locali che vanno in Google: verifiche con data + impegni di tipo "Verifica" */
  function localItems(db) {
    const cl = (id) => { const c = (db.classi || []).find((x) => x.id === id); return c ? c.nome : ''; };
    const out = [];
    for (const r of db.verifiche || []) if (r.data) out.push({ key: 'verifiche:' + r.id, ek: 'verifiche', id: r.id, data: r.data, ora: '', titolo: 'Verifica ' + (r.titolo || '') + (r.classe ? ' – ' + cl(r.classe) : ''), updated: r.updated || '', gcalId: r.gcalId || '', gsync: r.gsync || '', gat: r.gat || '' });
    for (const r of db.impegni || []) if (r.data && /verific/i.test(r.tipo || '')) out.push({ key: 'impegni:' + r.id, ek: 'impegni', id: r.id, data: r.data, ora: r.ora || '', titolo: r.titolo || 'Verifica', updated: r.updated || '', gcalId: r.gcalId || '', gsync: r.gsync || '', gat: r.gat || '' });
    return out;
  }
  function eventBody(it) {
    const b = { summary: it.titolo, description: 'Gestionale Agronomo', extendedProperties: { private: { [KEY]: it.key } } };
    if (it.ora) { b.start = { dateTime: it.data + 'T' + it.ora + ':00', timeZone: TZ }; b.end = { dateTime: it.data + 'T' + addMin(it.ora, 60) + ':00', timeZone: TZ }; }
    else { b.start = { date: it.data }; b.end = { date: L.addDays(it.data, 1) }; }
    return b;
  }
  function parseEvent(ev) {
    const s = ev.start || {};
    return { id: ev.id, summary: ev.summary || '', data: s.date || (s.dateTime || '').slice(0, 10), ora: s.dateTime ? s.dateTime.slice(11, 16) : '', updated: ev.updated || '', key: ev.extendedProperties && ev.extendedProperties.private && ev.extendedProperties.private[KEY] || '', cancelled: ev.status === 'cancelled', description: ev.description || '' };
  }
  /* classe citata nel titolo (es. "Verifica 3A") */
  function matchClasse(summary, classi) {
    const s = nz(summary); let best = null;
    for (const c of classi || []) { const n = nz(c.nome); if (n && s.includes(n) && (!best || n.length > nz(best.nome).length)) best = c; }
    return best ? best.id : '';
  }
  function plan(items, remote, deleted) {
    const ev = remote.map(parseEvent).filter((e) => e.data);
    const byId = new Map(ev.map((e) => [e.id, e])), byKey = new Map(ev.filter((e) => e.key).map((e) => [e.key, e]));
    const ops = { create: [], push: [], pull: [], link: [], delLocal: [], delRemote: [], importNew: [] };
    const seen = new Set(), gone = new Set((deleted || []).map((d) => d.entity + ':' + d.id));
    for (const it of items) {
      const e = (it.gcalId && byId.get(it.gcalId)) || byKey.get(it.key);
      if (e) seen.add(e.id);
      if (!e) { if (it.gcalId) ops.delLocal.push(it); else ops.create.push(it); continue; }
      const differ = e.data !== it.data || (it.ek === 'impegni' && ((e.ora || '') !== (it.ora || '') || e.summary !== it.titolo));
      const remoteChanged = e.updated !== it.gsync, localChanged = !!it.updated && it.updated > (it.gat || '');
      if (!differ) ops.link.push({ it, e });
      else if (remoteChanged && !(localChanged && it.updated > e.updated)) ops.pull.push({ it, e });
      else ops.push.push({ it, e });
    }
    for (const e of ev) {
      if (seen.has(e.id)) continue;
      if (e.key) { if (!e.cancelled && gone.has(e.key)) ops.delRemote.push(e); continue; }
      if (!e.cancelled) ops.importNew.push(e);
    }
    return ops;
  }
  return { localItems, eventBody, parseEvent, matchClasse, plan, KEY, TZ };
});
