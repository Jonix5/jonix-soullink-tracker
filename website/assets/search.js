/* Clientseitige Volltextsuche für das Hilfezentrum.
   Reine Funktionen ohne DOM, damit dieselbe Logik im Browser und im Test (website/tools/check-site.mjs) läuft.
   Der Index (help/search-index.js) wird von website/tools/build-search-index.mjs aus den Artikeln erzeugt. */
(function(root){
  // Vereinheitlicht Groß/klein, Umlaute (ä zu a, ß zu ss) und Satzzeichen, damit "Firewall-Abfrage" auch "firewall abfrage" findet
  function norm(s){
    return String(s || '').toLowerCase()
      .replace(/ß/g, 'ss')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, ' ').trim();
  }
  function tokens(q){
    var t = norm(q).split(' ').filter(Boolean);
    // Ein-Buchstaben-Wörter nur behalten, wenn sonst nichts übrig bleibt (z. B. Suche nach "K")
    var long = t.filter(function(x){ return x.length > 1; });
    return long.length ? long : t;
  }
  function wordStart(hay, tok){ return (' ' + hay).indexOf(' ' + tok) !== -1; }
  function countStarts(hay, tok){
    var n = 0, i = -1, s = ' ' + hay, needle = ' ' + tok;
    while ((i = s.indexOf(needle, i + 1)) !== -1 && n < 5) n++;
    return n;
  }
  function escapeHtml(s){
    return String(s).replace(/[&<>"']/g, function(c){ return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]; });
  }
  // Längen-erhaltende Faltung (ä zu a, ß zu s, Satzzeichen zu Leerzeichen): Positionen bleiben identisch zum
  // Originaltext, so können Treffer im Original exakt markiert werden.
  function fold(s){
    var out = '';
    for (var i = 0; i < s.length; i++){
      var c = s[i].toLowerCase();
      if (c === 'ß') c = 's';
      else c = c.normalize('NFD').charAt(0);
      out += /[a-z0-9]/.test(c) ? c : ' ';
    }
    return out;
  }
  // Ausschnitt um den ersten Treffer, Treffer mit <mark> hervorgehoben (Text wird escaped)
  function snippet(text, toks, len){
    len = len || 170;
    var plain = String(text || '');
    var f = fold(plain), fs = ' ' + f;
    var pos = -1;
    for (var i = 0; i < toks.length && pos < 0; i++) pos = fs.indexOf(' ' + toks[i]);
    if (pos < 0) for (var j = 0; j < toks.length && pos < 0; j++) pos = f.indexOf(toks[j]);
    var start = Math.max(0, (pos < 0 ? 0 : pos) - 50);
    if (start > 0){ var sp = plain.indexOf(' ', start); if (sp !== -1 && sp - start < 20) start = sp + 1; }
    var end = Math.min(plain.length, start + len);
    // Trefferbereiche im Ausschnitt sammeln
    var marks = [];
    // norm() macht aus ß ein ss, fold() ein s – beide Schreibweisen markieren
    var alts = toks.concat(toks.filter(function(t){ return t.indexOf('ss') !== -1; }).map(function(t){ return t.replace(/ss/g, 's'); }));
    alts.forEach(function(tok){
      if (tok.length < 2) return;
      var k = start - 1;
      while ((k = f.indexOf(tok, k + 1)) !== -1 && k < end){ if (k >= start) marks.push([k, Math.min(end, k + tok.length)]); }
    });
    marks.sort(function(a, b){ return a[0] - b[0]; });
    var html = '', cur = start;
    marks.forEach(function(m){
      if (m[0] < cur) return;
      html += escapeHtml(plain.slice(cur, m[0])) + '<mark>' + escapeHtml(plain.slice(m[0], m[1])) + '</mark>';
      cur = m[1];
    });
    html += escapeHtml(plain.slice(cur, end));
    return (start > 0 ? '… ' : '') + html + (end < plain.length ? ' …' : '');
  }
  function search(index, query, lang, limit){
    var toks = tokens(query);
    if (!toks.length || !index) return [];
    lang = lang === 'de' ? 'de' : 'en';
    var hits = [];
    index.forEach(function(e){
      var t = norm(e.t && e.t[lang]), h = norm(e.h && e.h[lang]), x = norm(e.x && e.x[lang]), k = norm(e.k || '');
      var score = 0, ok = true;
      for (var i = 0; i < toks.length; i++){
        var tok = toks[i], s = 0;
        if (wordStart(t, tok)) s += 12; else if (t.indexOf(tok) !== -1) s += 5;
        if (wordStart(h, tok)) s += 9; else if (h.indexOf(tok) !== -1) s += 4;
        if (wordStart(k, tok)) s += 6;
        var c = countStarts(x, tok);
        if (c) s += 2 + c * 2; else if (x.indexOf(tok) !== -1) s += 1;
        if (!s){ ok = false; break; }
        score += s;
      }
      if (ok) hits.push({ entry: e, score: score });
    });
    hits.sort(function(a, b){ return b.score - a.score || (a.entry.u + a.entry.s).localeCompare(b.entry.u + b.entry.s); });
    return hits.slice(0, limit || 12).map(function(hh){
      var e = hh.entry;
      return {
        url: e.u + (e.s ? '#' + e.s : ''),
        title: (e.t && e.t[lang]) || '',
        section: (e.h && e.h[lang]) || '',
        snippet: snippet(e.x && e.x[lang], toks),
        score: hh.score
      };
    });
  }
  root.JXSearch = { norm: norm, fold: fold, tokens: tokens, search: search, snippet: snippet, escapeHtml: escapeHtml };
})(typeof window !== 'undefined' ? window : globalThis);
