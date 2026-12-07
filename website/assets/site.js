/* Jonix Soullink Tracker – gemeinsames Seiten-Skript (alle Seiten)
   - Übersetzungen (window.JX_I18N aus i18n.js) auf data-i18n / data-i18n-html / data-i18n-attr anwenden
   - Sprach- und Theme-Umschalter (nur localStorage, keine Cookies)
   - Download-Knöpfe aus window.JX_CONFIG (config.js): Platzhalter => "Bald verfügbar", kein toter Link
   - Videos (Klick-zum-Laden über youtube-nocookie.com), Changelog, interaktive Installations-Mockups
   - Echte App-Bilder (img/shots, erzeugt von tools/make-screenshots.mjs): passende Sprache/Theme-Variante, Lightbox
   Bewusst ohne Framework und ohne Build, damit Jonix alles direkt im Editor pflegen kann. */
(function(){
  'use strict';
  var I18N = window.JX_I18N || { de:{}, en:{} };
  var CFG = window.JX_CONFIG || {};
  var doc = document, root = doc.documentElement;
  var PLACEHOLDER = '<PLATZHALTER>';

  function store(key, val){
    try { if (val === undefined) return localStorage.getItem(key); localStorage.setItem(key, val); } catch (e) { return null; }
    return null;
  }
  // Englisch-first: alles außer "de" ist Englisch (so steht es auch statisch im HTML)
  function lang(){ return root.lang === 'de' ? 'de' : 'en'; }
  function t(key){
    var l = lang();
    var v = I18N[l] && I18N[l][key];
    if (v == null) v = I18N.en[key];
    if (v == null) v = I18N.de[key];
    return v == null ? key : v;
  }
  // Gibt es den Schlüssel überhaupt? (Fehlt er – z. B. alte i18n.js aus dem Browser-Cache –, bleibt der statische
  // englische Text stehen statt des rohen Schlüssels.)
  function has(key){ return !!((I18N.en && I18N.en[key] != null) || (I18N.de && I18N.de[key] != null)); }
  // Einfache Platzhalter {name} in Übersetzungen
  function fmt(str, vars){ return String(str).replace(/\{(\w+)\}/g, function(m, k){ return vars && vars[k] != null ? vars[k] : m; }); }
  function tl(obj){ if (!obj) return ''; if (typeof obj === 'string') return obj; return obj[lang()] || obj.en || obj.de || ''; }
  // Wie tl, aber ohne Rückfall auf die andere Sprache: fehlt die englische Fassung eines Videos, zeigt die Karte "Video folgt"
  function perLang(v){ return v && typeof v === 'object' ? (v[lang()] || null) : (v || null); }
  function ytId(v){ var id = perLang(v); return id && /^[\w-]{11}$/.test(id) ? id : ''; }
  // Pfad-Präfix der aktuellen Seite ('' oder '../'), abgelesen am Stylesheet-Link
  function basePath(){ var l = doc.querySelector('link[href$="site.css"]'); return l ? l.getAttribute('href').replace(/assets\/site\.css$/, '') : ''; }
  // Vorschaubild (eigene Datei, kein YouTube-Aufruf) für das Video-Poster; {lang} in config.js wird ersetzt
  function thumbImg(v, prefix){
    var th = v && v.thumb ? String(v.thumb).replace('{lang}', lang()) : '';
    return th ? '<img class="vp-thumb" src="' + esc(prefix + th) + '" alt="" loading="lazy" decoding="async">' : '';
  }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]; }); }
  function $all(sel, ctx){ return Array.prototype.slice.call((ctx || doc).querySelectorAll(sel)); }
  // Pixel-Icons aus dem App-Set (16×16, einfarbig) für dynamisch gebaute Karten – keine Emojis
  var PX = {
    play: 'M3 1h2v1h-2zM3 2h4v1h-4zM3 3h6v1h-6zM3 4h8v1h-8zM3 5h10v1h-10zM3 6h11v1h-11zM3 7h11v1h-11zM3 8h10v1h-10zM3 9h8v1h-8zM3 10h6v1h-6zM3 11h4v1h-4zM3 12h2v1h-2z',
    clock: 'M5 1h6v1h-6zM3 2h2v1h-2zM11 2h2v1h-2zM2 3h1v1h-1zM7 3h2v1h-2zM13 3h1v1h-1zM2 4h1v1h-1zM7 4h2v1h-2zM13 4h1v1h-1zM1 5h1v1h-1zM7 5h2v1h-2zM14 5h1v1h-1zM1 6h1v1h-1zM7 6h2v1h-2zM14 6h1v1h-1zM1 7h1v1h-1zM7 7h5v1h-5zM14 7h1v1h-1zM1 8h1v1h-1zM14 8h1v1h-1zM2 9h1v1h-1zM13 9h1v1h-1zM2 10h1v1h-1zM13 10h1v1h-1zM3 11h2v1h-2zM11 11h2v1h-2zM5 12h6v1h-6z',
    eye: 'M5 3h6v1h-6zM3 4h2v1h-2zM11 4h2v1h-2zM2 5h1v1h-1zM7 5h2v1h-2zM13 5h1v1h-1zM1 6h1v1h-1zM6 6h4v1h-4zM14 6h1v1h-1zM0 7h1v1h-1zM6 7h4v1h-4zM15 7h1v1h-1zM1 8h1v1h-1zM6 8h4v1h-4zM14 8h1v1h-1zM2 9h1v1h-1zM7 9h2v1h-2zM13 9h1v1h-1zM3 10h2v1h-2zM11 10h2v1h-2zM5 11h6v1h-6z',
    close: 'M3 3h2v1h-2zM11 3h2v1h-2zM4 4h2v1h-2zM10 4h2v1h-2zM5 5h2v1h-2zM9 5h2v1h-2zM6 6h4v1h-4zM7 7h2v1h-2zM7 8h2v1h-2zM6 9h4v1h-4zM5 10h2v1h-2zM9 10h2v1h-2zM4 11h2v1h-2zM10 11h2v1h-2zM3 12h2v1h-2zM11 12h2v1h-2z',
    left: 'M9 3h2v1h-2zM8 4h2v1h-2zM7 5h2v1h-2zM6 6h2v1h-2zM5 7h2v1h-2zM5 8h2v1h-2zM6 9h2v1h-2zM7 10h2v1h-2zM8 11h2v1h-2zM9 12h2v1h-2z',
    right: 'M5 3h2v1h-2zM6 4h2v1h-2zM7 5h2v1h-2zM8 6h2v1h-2zM9 7h2v1h-2zM9 8h2v1h-2zM8 9h2v1h-2zM7 10h2v1h-2zM6 11h2v1h-2zM5 12h2v1h-2z'
  };
  function px(name, size){
    var d = PX[name]; if (!d) return '';
    size = size || 16;
    return '<svg class="px-ic" width="' + size + '" height="' + size + '" viewBox="0 0 16 16" shape-rendering="crispEdges" focusable="false" aria-hidden="true"><path fill="currentColor" d="' + d + '"/></svg>';
  }

  function cfgVars(){
    return {
      version: CFG.version || '',
      size: CFG.sizeMb ? String(CFG.sizeMb).replace('.', lang() === 'de' ? ',' : '.') + ' MB' : '',
      file: CFG.fileName || '',
      date: CFG.releaseDate ? formatDate(CFG.releaseDate) : ''
    };
  }
  function formatDate(iso){
    var d = new Date(iso + 'T12:00:00');
    if (isNaN(d)) return iso;
    try { return d.toLocaleDateString(lang() === 'de' ? 'de-DE' : 'en-GB', { day:'numeric', month:'long', year:'numeric' }); }
    catch (e) { return iso; }
  }

  function applyI18n(ctx){
    var vars = cfgVars();
    $all('[data-i18n]', ctx).forEach(function(el){ var k = el.getAttribute('data-i18n'); if (has(k)) el.textContent = fmt(t(k), vars); });
    $all('[data-i18n-html]', ctx).forEach(function(el){ var k = el.getAttribute('data-i18n-html'); if (has(k)) el.innerHTML = fmt(t(k), vars); });
    $all('[data-i18n-attr]', ctx).forEach(function(el){
      el.getAttribute('data-i18n-attr').split(';').forEach(function(pair){
        var p = pair.split(':'); if (p.length < 2) return;
        var k = p.slice(1).join(':').trim(); if (has(k)) el.setAttribute(p[0].trim(), fmt(t(k), vars));
      });
    });
    $all('[data-set-lang]').forEach(function(b){ b.setAttribute('aria-pressed', String(b.getAttribute('data-set-lang') === lang())); });
  }

  function setLang(l){
    root.lang = l === 'de' ? 'de' : 'en';
    store('soullinkWebLang', root.lang);
    applyI18n();
    renderDynamic();
    doc.dispatchEvent(new CustomEvent('jx:lang', { detail: root.lang }));
  }

  function setTheme(th){
    if (th === 'kanto') root.setAttribute('data-theme', 'kanto'); else root.removeAttribute('data-theme');
    store('soullinkWebTheme', th === 'kanto' ? 'kanto' : 'night');
    updateThemeBtn();
    updateShots();
  }
  function updateThemeBtn(){
    var light = root.getAttribute('data-theme') === 'kanto';
    $all('[data-theme-toggle]').forEach(function(b){
      b.setAttribute('aria-pressed', String(light));
      b.setAttribute('aria-label', t(light ? 'common.themeToNight' : 'common.themeToKanto'));
      b.setAttribute('title', t(light ? 'common.themeToNight' : 'common.themeToKanto'));
    });
  }

  /* ---------- Download-Knöpfe ---------- */
  function downloadReady(){ return !!CFG.downloadUrl && CFG.downloadUrl !== PLACEHOLDER && /^https?:\/\//.test(CFG.downloadUrl); }
  function renderDownloads(){
    var ready = downloadReady();
    doc.body.classList.toggle('dl-pending', !ready);
    $all('[data-download]').forEach(function(a){
      var label = a.querySelector('[data-dl-label]') || a;
      if (ready){
        a.setAttribute('href', CFG.downloadUrl);
        a.removeAttribute('aria-disabled');
        a.removeAttribute('tabindex');
        a.removeAttribute('role');
        label.textContent = t(a.getAttribute('data-download') === 'short' ? 'common.downloadShort' : 'common.download');
      } else {
        // Kein toter Link: Ohne href ist <a> weder Link noch fokussierbar – Screenreader lesen nur den Text
        // "Bald verfügbar", statt auf einem fokussierbaren "Link" zu landen, der nichts tut.
        a.removeAttribute('href');
        a.removeAttribute('role');
        a.removeAttribute('tabindex');
        a.setAttribute('aria-disabled', 'true');
        label.textContent = t('common.downloadSoon');
      }
    });
    var v = cfgVars();
    $all('[data-dl-meta]').forEach(function(el){
      var parts = [t('common.version') + ' ' + v.version];
      if (v.size) parts.push(v.size);
      parts.push(t('common.osShort'));
      if (v.date) parts.push(v.date);
      el.textContent = parts.join(' · ');
    });
    $all('[data-cfg]').forEach(function(el){
      var k = el.getAttribute('data-cfg');
      el.textContent = k === 'fileName' ? (CFG.fileName || '') : k === 'version' ? (CFG.version || '') : (v[k] || '');
    });
    $all('[data-sha]').forEach(function(box){
      box.hidden = !CFG.sha256;
      var code = box.querySelector('[data-sha-value]');
      if (code) code.textContent = CFG.sha256 || '';
    });
  }

  /* ---------- Videos ---------- */
  function renderVideos(){
    var grid = doc.getElementById('videoGrid');
    if (!grid) return;
    var list = CFG.videos || [];
    var prefix = grid.getAttribute('data-base') || '';
    grid.innerHTML = list.map(function(v){
      var id = ytId(v.youtubeId), has = !!id;
      var d = has && perLang(v.duration);
      var dur = d ? '<span class="pill pill-dim">' + esc(d) + '</span>' : '<span class="pill pill-dim">' + esc(t('vid.durationSoon')) + '</span>';
      return '<article class="card video scan" id="video-' + esc(v.id) + '">' +
        '<div class="video-frame" data-video="' + esc(id) + '">' +
          '<button type="button" class="video-poster' + (v.thumb ? ' has-thumb' : '') + '"' + (has ? '' : ' disabled') + ' aria-label="' + esc((has ? t('vid.play') : t('vid.soon')) + ': ' + tl(v.title)) + '">' +
            thumbImg(v, prefix) +
            '<span class="play" aria-hidden="true">' + px(has ? 'play' : 'clock', 32) + '</span>' +
            '<span class="vp-note">' + esc(has ? t('vid.clickToLoad') : t('vid.soon')) + '</span>' +
          '</button>' +
        '</div>' +
        '<div class="v-meta">' + dur + (has ? '' : ' <span class="pill pill-new">' + esc(t('vid.soonBadge')) + '</span>') + '</div>' +
        '<h2>' + esc(tl(v.title)) + '</h2>' +
        '<p>' + esc(tl(v.description)) + '</p>' +
        (v.help ? '<p><a class="more" href="' + esc(prefix + v.help) + '">' + esc(t('vid.toArticle')) + '</a></p>' : '') +
      '</article>';
    }).join('');
  }
  // Hilfe-Artikel: passendes Video oben einblenden. Zuordnung über videos[].help in config.js
  // ('help/obs-overlay.html' = Artikelanfang, 'download.html#umstieg' = Anfang dieses Abschnitts).
  // Ohne youtubeId in der aktuellen Sprache bleibt der Artikel ohne Video (kein "Video folgt" mitten im Text).
  function renderArticleVideos(){
    $all('.article-video').forEach(function(el){ el.parentNode.removeChild(el); });
    var art = doc.querySelector('article.prose[data-article]');
    if (!art) return;
    var here = location.pathname.replace(/\.html$/, '').replace(/\/$/, '/index');
    (CFG.videos || []).forEach(function(v){
      if (!v.help) return;
      var parts = v.help.split('#'), target = '/' + parts[0].replace(/\.html$/, '');
      if (here.substr(here.length - target.length) !== target) return;
      var id = ytId(v.youtubeId);
      var host = parts[1] ? art.querySelector('#' + parts[1]) : art;
      if (!id || !host) return;
      var d = perLang(v.duration);
      var fig = doc.createElement('figure');
      fig.className = 'article-video';
      fig.innerHTML = '<div class="video-frame" data-video="' + esc(id) + '">' +
          '<button type="button" class="video-poster' + (v.thumb ? ' has-thumb' : '') + '" aria-label="' + esc(t('vid.play') + ': ' + tl(v.title)) + '">' +
            thumbImg(v, basePath()) +
            '<span class="play" aria-hidden="true">' + px('play', 32) + '</span>' +
            '<span class="vp-note">' + esc(t('vid.clickToLoad')) + '</span>' +
          '</button>' +
        '</div>' +
        '<figcaption><b>' + esc(t('vid.inArticle')) + '</b><span>' + esc(tl(v.title)) + (d ? ' · ' + esc(d) : '') + '</span></figcaption>';
      var h2 = parts[1] && host.querySelector('h2');
      if (h2) h2.parentNode.insertBefore(fig, h2.nextSibling); else host.insertBefore(fig, host.firstChild);
    });
  }
  // Einbettung erst nach Klick: vorher keinerlei Verbindung zu YouTube/Google
  function onVideoClick(e){
    var btn = e.target.closest && e.target.closest('.video-poster');
    if (!btn || btn.disabled) return;
    var box = btn.parentNode, id = box.getAttribute('data-video');
    if (!/^[\w-]{11}$/.test(id)) return;
    var f = doc.createElement('iframe');
    f.src = 'https://www.youtube-nocookie.com/embed/' + id + '?autoplay=1&rel=0';
    f.title = btn.getAttribute('aria-label') || 'YouTube';
    f.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
    f.setAttribute('allowfullscreen', '');
    f.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    box.innerHTML = '';
    box.appendChild(f);
  }

  /* ---------- Changelog ---------- */
  function renderChangelog(){
    var box = doc.getElementById('changelogList');
    if (!box) return;
    box.innerHTML = (CFG.changelog || []).map(function(r, i){
      var items = (r.highlights && (r.highlights[lang()] || r.highlights.en || r.highlights.de)) || [];
      return '<article class="frame release" id="v' + esc(String(r.version).replace(/[^\w]+/g, '-')) + '">' +
        '<div class="release-head"><h2>' + esc(t('log.versionPrefix')) + ' ' + esc(r.version) + ' – ' + esc(tl(r.title)) + '</h2>' +
        (i === 0 ? '<span class="pill pill-new">' + esc(t('log.latest')) + '</span>' : '') +
        '<span class="pill pill-dim">' + esc(r.date ? formatDate(r.date) : t('log.dateSoon')) + '</span></div>' +
        (r.intro ? '<p>' + esc(tl(r.intro)) + '</p>' : '') +
        '<ul>' + items.map(function(x){ return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' +
      '</article>';
    }).join('');
  }

  /* ---------- Startseite: Screenshot-Galerie und Trailer (Platzhalter, bis echte Bilder in config.js stehen) ---------- */
  function renderShots(){
    var grid = doc.getElementById('shotGrid');
    if (!grid) return;
    var prefix = grid.getAttribute('data-base') || '';
    var html = '';
    var tr = CFG.trailer;
    if (tr){
      var trId = ytId(tr.youtubeId), has = !!trId;
      html += '<figure class="shot-fig wide">' +
        '<div class="video-frame" data-video="' + esc(trId) + '">' +
          '<button type="button" class="video-poster' + (tr.thumb ? ' has-thumb' : '') + '"' + (has ? '' : ' disabled') + ' aria-label="' + esc((has ? t('vid.play') : t('vid.soon')) + ': ' + tl(tr.title)) + '">' +
            thumbImg(tr, prefix) +
            '<span class="play" aria-hidden="true">' + px(has ? 'play' : 'clock', 32) + '</span>' +
            '<span class="vp-note">' + esc(has ? t('vid.clickToLoad') : t('idx.trailerSoon')) + '</span>' +
          '</button>' +
        '</div>' +
        '<figcaption><b>' + esc(tl(tr.title)) + '</b><span>' + esc(tl(tr.caption)) + '</span></figcaption>' +
      '</figure>';
    }
    html += (CFG.screenshots || []).map(function(s){
      var wide = /\/ov-[^\/]*$/.test(s.src || '');   // Overlay-Bilder sind 16:9, App-Bilder 16:10
      var alt = tl(s.alt) || tl(s.title);
      var body = s.src
        ? '<a class="shot' + (wide ? ' r169' : '') + '" href="' + esc(prefix + s.src.replace(/-800\.webp$/, '-1600.webp')) + '" data-lightbox="gallery" data-caption="' + esc(tl(s.title) + ' – ' + tl(s.caption)) + '">' +
            '<img data-shot src="' + esc(prefix + s.src) + '" alt="' + esc(alt) + '" width="800" height="' + (wide ? 450 : 500) + '" sizes="(max-width: 600px) 100vw, (max-width: 980px) 50vw, 400px" loading="lazy" decoding="async"></a>'
        : '<div class="shot ph" role="img" aria-label="' + esc(t('idx.shotSoon') + ': ' + tl(s.title)) + '">' +
            '<i class="corner tl"></i><i class="corner tr"></i><i class="corner bl"></i><i class="corner br"></i>' +
            px('eye', 32) + '<span class="ph-t">' + esc(t('idx.shotSoon')) + '</span><span class="ph-s">' + esc(t('idx.shotSize')) + '</span>' +
          '</div>';
      return '<figure class="shot-fig' + (s.wide ? ' wide' : '') + '" id="shot-' + esc(s.id) + '">' + body +
        '<figcaption><b>' + esc(tl(s.title)) + '</b><span>' + esc(tl(s.caption)) + '</span></figcaption></figure>';
    }).join('');
    grid.innerHTML = html;
    updateShots(grid);
  }

  /* ---------- Startseite: echter Screenshot im App-Fenster (Ausschnitt), das gezeichnete Mockup bleibt nur ohne JS ---------- */
  function renderHeroShot(){
    var slot = doc.getElementById('heroScreen');
    if (!slot || !CFG.heroScreenshot) return;
    var c = CFG.heroCrop || [0, 0, 1600, 1000];
    var big = CFG.heroScreenshot.replace(/-800\.webp$/, '-1600.webp');
    var link = slot.querySelector('a.shot-crop');
    if (!link){
      var toast = slot.querySelector('.app-toast');
      link = doc.createElement('a');
      link.className = 'shot-crop hero-shot';
      link.setAttribute('data-lightbox', 'hero');
      link.setAttribute('style', '--cx:' + c[0] + ';--cy:' + c[1] + ';--cw:' + c[2] + ';--ch:' + c[3]);
      link.innerHTML = '<img data-shot data-shot-w="1600" src="' + esc(big) + '" width="1600" height="1000" alt="" decoding="async" fetchpriority="high">';
      slot.innerHTML = '';
      slot.appendChild(link);
      if (toast) slot.appendChild(toast);   // "Ein wildes … erscheint" bleibt als gezeichnete Einblendung über dem echten Bild
      slot.classList.add('has-shot');
    }
    link.href = big;
    link.setAttribute('data-caption', t('idx.shotCap'));
    link.querySelector('img').alt = t('idx.shotAlt');
    updateShots(slot);
  }

  /* ---------- Echte App-Bilder: Varianten je Sprache und Theme ----------
     Dateinamen aus tools/make-screenshots.mjs: app-<ansicht>-<de|en>-<night|kanto>-<800|1600>.webp,
     Overlays ov-<name>-<de|en>-<800|1600>.webp (ohne Theme). Im HTML steht die englische Nacht-Variante
     (funktioniert ohne JS; in data-lang="de"-Blöcken die deutsche); hier wird auf Sprache (des umgebenden data-lang-Blocks bzw. der Seite) und Theme umgestellt. */
  var SHOT_RE = /-(de|en)(-(?:night|kanto))?-(800|1600)\.webp$/;
  function shotUrl(src, l, w){
    var th = root.getAttribute('data-theme') === 'kanto' ? 'kanto' : 'night';
    return String(src).replace(SHOT_RE, function(m, ol, hasTheme){ return '-' + l + (hasTheme ? '-' + th : '') + '-' + w + '.webp'; });
  }
  function updateShots(ctx){
    $all('img[data-shot]', ctx).forEach(function(img){
      if (!img.getAttribute('data-shot')) img.setAttribute('data-shot', img.getAttribute('src'));
      var base = img.getAttribute('data-shot');
      if (!SHOT_RE.test(base)) return;
      var blk = img.closest('[data-lang]');
      var l = blk ? (blk.getAttribute('data-lang') === 'de' ? 'de' : 'en') : lang();
      var big = shotUrl(base, l, 1600);
      if (img.getAttribute('data-shot-w') === '1600'){
        if (img.getAttribute('src') !== big) img.setAttribute('src', big);
      } else {
        var small = shotUrl(base, l, 800);
        if (img.getAttribute('src') !== small) img.setAttribute('src', small);
        img.setAttribute('srcset', small + ' 800w, ' + big + ' 1600w');
      }
      var a = img.closest('a[data-lightbox]');
      if (a) a.setAttribute('href', big);
    });
  }

  /* ---------- Lightbox für a[data-lightbox] (gleicher Wert = eine Gruppe mit Vor/Zurück) ---------- */
  var lb = null;
  function lightboxItems(group){
    return $all('a[data-lightbox="' + group + '"]').filter(function(a){ return a.getClientRects().length > 0; });
  }
  function buildLightbox(){
    var d = doc.createElement('dialog');
    d.className = 'lightbox';
    d.innerHTML = '<figure><img alt=""><figcaption></figcaption></figure>' +
      '<button type="button" class="lb-btn lb-close">' + px('close', 16) + '</button>' +
      '<button type="button" class="lb-btn lb-prev">' + px('left', 16) + '</button>' +
      '<button type="button" class="lb-btn lb-next">' + px('right', 16) + '</button>';
    doc.body.appendChild(d);
    var state = { dlg: d, items: [], i: 0 };
    function show(i){
      var n = state.items.length; if (!n) return;
      state.i = (i + n) % n;
      var a = state.items[state.i], im = a.querySelector('img');
      var img = d.querySelector('img');
      img.src = a.getAttribute('href');
      img.alt = im ? im.alt : '';
      d.querySelector('figcaption').textContent = a.getAttribute('data-caption') || (im ? im.alt : '');
      d.classList.toggle('single', n < 2);
    }
    state.show = show;
    d.querySelector('.lb-close').addEventListener('click', function(){ d.close(); });
    d.querySelector('.lb-prev').addEventListener('click', function(){ show(state.i - 1); });
    d.querySelector('.lb-next').addEventListener('click', function(){ show(state.i + 1); });
    d.addEventListener('click', function(e){ if (e.target === d) d.close(); });
    d.addEventListener('keydown', function(e){
      if (e.key === 'ArrowLeft'){ e.preventDefault(); show(state.i - 1); }
      if (e.key === 'ArrowRight'){ e.preventDefault(); show(state.i + 1); }
    });
    d.addEventListener('close', function(){ if (state.from && state.from.focus) state.from.focus(); });
    return state;
  }
  function onLightboxClick(e){
    var a = e.target.closest && e.target.closest('a[data-lightbox]');
    if (!a || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    if (!window.HTMLDialogElement) return;   // sehr alte Browser: normaler Link aufs große Bild
    e.preventDefault();
    if (!lb) lb = buildLightbox();
    lb.dlg.setAttribute('aria-label', t('lb.label'));
    lb.dlg.querySelector('.lb-close').setAttribute('aria-label', t('lb.close'));
    lb.dlg.querySelector('.lb-prev').setAttribute('aria-label', t('lb.prev'));
    lb.dlg.querySelector('.lb-next').setAttribute('aria-label', t('lb.next'));
    lb.items = lightboxItems(a.getAttribute('data-lightbox'));
    lb.from = a;
    lb.show(Math.max(0, lb.items.indexOf(a)));
    if (!lb.dlg.open) lb.dlg.showModal();
    lb.dlg.querySelector('.lb-close').focus();
  }

  /* ---------- Alte Tracker-Links (?room=… / ?overlay=1) freundlich abfangen ---------- */
  function legacyNotice(){
    var box = doc.getElementById('legacyNotice');
    if (!box) return;
    var q = location.search || '';
    if (/[?&](room|overlay|view)=/.test(q)){
      box.classList.add('show');
      var isOverlay = /[?&]overlay=1/.test(q);
      var p = box.querySelector('[data-legacy-text]');
      if (p) p.setAttribute('data-i18n', isOverlay ? 'idx.legacyOverlay' : 'idx.legacyRoom');
      applyI18n(box);
    }
  }

  /* ---------- Interaktive Mockups (Installationsanleitung) ---------- */
  function initMockups(){
    $all('.ss').forEach(function(ss){
      var more = ss.querySelector('.ss-more'), run = ss.querySelector('.ss-btn.run'), stop = ss.querySelector('.ss-btn.stop');
      if (more) more.addEventListener('click', function(){ ss.classList.add('expanded'); more.setAttribute('aria-expanded', 'true'); if (run){ run.classList.add('pulse'); run.focus(); } });
      if (run) run.addEventListener('click', function(){ ss.classList.add('ran'); run.classList.remove('pulse'); });
      if (stop) stop.addEventListener('click', function(){ ss.classList.remove('expanded', 'ran'); if (more){ more.setAttribute('aria-expanded', 'false'); more.focus(); } });
    });
    $all('[data-inst]').forEach(function(box){
      var tabs = $all('[role="tab"]', box), panes = $all('.pane', box);
      function show(i){
        tabs.forEach(function(b, j){ b.setAttribute('aria-selected', String(i === j)); b.tabIndex = i === j ? 0 : -1; });
        panes.forEach(function(p, j){ p.classList.toggle('on', i === j); p.hidden = i !== j; });
      }
      tabs.forEach(function(b, i){
        b.addEventListener('click', function(){ show(i); });
        b.addEventListener('keydown', function(e){
          var k = e.key, n = tabs.length;
          if (k === 'ArrowRight' || k === 'ArrowLeft'){ e.preventDefault(); var ni = (i + (k === 'ArrowRight' ? 1 : n - 1)) % n; show(ni); tabs[ni].focus(); }
        });
      });
      $all('[data-inst-next]', box).forEach(function(b){ b.addEventListener('click', function(){ var cur = tabs.findIndex(function(x){ return x.getAttribute('aria-selected') === 'true'; }); show(Math.min(tabs.length - 1, cur + 1)); }); });
      show(0);
    });
  }

  /* ---------- Kopieren-Knöpfe ---------- */
  function initCopy(){
    doc.addEventListener('click', function(e){
      var b = e.target.closest && e.target.closest('[data-copy]');
      if (!b) return;
      var src = doc.querySelector(b.getAttribute('data-copy'));
      if (!src) return;
      var text = src.textContent.trim();
      var done = function(){ var old = b.textContent; b.textContent = t('common.copied'); setTimeout(function(){ b.textContent = old; }, 1400); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function(){});
    });
  }

  function renderDynamic(){
    renderDownloads();
    renderVideos();
    renderArticleVideos();
    renderChangelog();
    renderShots();
    renderHeroShot();
    updateShots();
    updateThemeBtn();
    var y = doc.getElementById('year'); if (y) y.textContent = String(new Date().getFullYear());
  }

  function init(){
    applyI18n();
    renderDynamic();
    legacyNotice();
    initMockups();
    initCopy();
    $all('[data-set-lang]').forEach(function(b){ b.addEventListener('click', function(){ setLang(b.getAttribute('data-set-lang')); }); });
    $all('[data-theme-toggle]').forEach(function(b){ b.addEventListener('click', function(){ setTheme(root.getAttribute('data-theme') === 'kanto' ? 'night' : 'kanto'); }); });
    var tog = doc.querySelector('.nav-toggle'), nav = doc.getElementById('siteNav');
    if (tog && nav){
      tog.addEventListener('click', function(){ var open = nav.classList.toggle('open'); tog.setAttribute('aria-expanded', String(open)); });
      doc.addEventListener('keydown', function(e){ if (e.key === 'Escape' && nav.classList.contains('open')){ nav.classList.remove('open'); tog.setAttribute('aria-expanded', 'false'); tog.focus(); } });
    }
    doc.addEventListener('click', onVideoClick);
    doc.addEventListener('click', onLightboxClick);
  }

  window.JX = { t: t, lang: lang, setLang: setLang, setTheme: setTheme, applyI18n: applyI18n, downloadReady: downloadReady, esc: esc, tl: tl };
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init); else init();
})();
