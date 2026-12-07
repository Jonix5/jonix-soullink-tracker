/* Hilfezentrum: Inhaltsverzeichnis, "War das hilfreich?" (nur lokal) und die Suche.
   Inhaltsverzeichnis entsteht aus <section id> + <h2> des Artikels, damit es nie veraltet.
   Die Suche nutzt JXSearch (assets/search.js) und den generierten Index window.JX_SEARCH_INDEX. */
(function(){
  'use strict';
  var doc = document;
  function t(k){ return window.JX ? window.JX.t(k) : k; }
  function lang(){ return doc.documentElement.lang === 'de' ? 'de' : 'en'; }
  function $all(sel, ctx){ return Array.prototype.slice.call((ctx || doc).querySelectorAll(sel)); }

  /* ---------- Inhaltsverzeichnis + Scrollspy ---------- */
  function buildToc(){
    var list = doc.getElementById('tocList');
    var article = doc.querySelector('.prose');
    if (!list || !article) return;
    var secs = $all('section[id]', article).filter(function(s){ return s.querySelector('h2'); });
    list.innerHTML = '';
    secs.forEach(function(s){
      var li = doc.createElement('li'), a = doc.createElement('a');
      a.href = '#' + s.id;
      // h2 enthält je Sprache einen <span data-lang>; das CSS blendet die andere Sprache aus
      a.innerHTML = s.querySelector('h2').innerHTML;
      li.appendChild(a); list.appendChild(li);
    });
    if (!('IntersectionObserver' in window)) return;
    var links = $all('a', list);
    var io = new IntersectionObserver(function(entries){
      entries.forEach(function(en){
        if (!en.isIntersecting) return;
        links.forEach(function(l){ l.classList.toggle('active', l.getAttribute('href') === '#' + en.target.id); });
      });
    }, { rootMargin: '-90px 0px -65% 0px' });
    secs.forEach(function(s){ io.observe(s); });
  }

  /* ---------- War das hilfreich? (nur localStorage, wird nirgends hingeschickt) ---------- */
  function initHelpful(){
    var box = doc.querySelector('[data-helpful]');
    if (!box) return;
    var key = 'soullinkWebHelpful_' + box.getAttribute('data-helpful');
    var thanks = box.querySelector('.thanks');
    function show(v){
      $all('button[data-vote]', box).forEach(function(b){ b.setAttribute('aria-pressed', String(b.getAttribute('data-vote') === v)); });
      if (thanks){
        thanks.hidden = !v;
        thanks.setAttribute('data-i18n', v === 'no' ? 'help.thanksNo' : 'help.thanksYes');
        if (window.JX) window.JX.applyI18n(box);
      }
    }
    var saved = null;
    try { saved = localStorage.getItem(key); } catch (e) {}
    show(saved);
    $all('button[data-vote]', box).forEach(function(b){
      b.addEventListener('click', function(){
        var v = b.getAttribute('data-vote');
        try { localStorage.setItem(key, v); } catch (e) {}
        show(v);
      });
    });
  }

  /* ---------- Suche (nur auf der Hilfe-Startseite) ---------- */
  function initSearch(){
    var input = doc.getElementById('helpSearch');
    var out = doc.getElementById('searchResults');
    var status = doc.getElementById('searchStatus');
    var cats = doc.getElementById('helpCategories');
    if (!input || !out || !window.JXSearch) return;
    var base = input.getAttribute('data-base') || '../';
    function run(){
      var q = input.value.trim();
      if (!q){ out.innerHTML = ''; status.textContent = ''; if (cats) cats.hidden = false; return; }
      var res = window.JXSearch.search(window.JX_SEARCH_INDEX || [], q, lang(), 12);
      if (cats) cats.hidden = res.length > 0;
      status.textContent = res.length ? t('help.resultsCount').replace('{n}', res.length) : t('help.noResults');
      out.innerHTML = res.map(function(r){
        var E = window.JXSearch.escapeHtml;
        return '<li><a href="' + E(base + r.url) + '">' +
          '<span class="r-t">' + E(r.title) + '</span>' +
          (r.section && r.section !== r.title ? '<span class="r-s">' + E(r.section) + '</span>' : '') +
          '<span class="r-x">' + r.snippet + '</span></a></li>';
      }).join('');
    }
    var timer = null;
    input.addEventListener('input', function(){ clearTimeout(timer); timer = setTimeout(run, 80); });
    input.form && input.form.addEventListener('submit', function(e){
      e.preventDefault();
      var first = out.querySelector('a');
      if (first) location.href = first.getAttribute('href'); else run();
    });
    // "/" fokussiert die Suche (wie auf vielen Doku-Seiten), außer man tippt gerade irgendwo
    doc.addEventListener('keydown', function(e){
      if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test((doc.activeElement || {}).tagName || '')){ e.preventDefault(); input.focus(); }
    });
    doc.addEventListener('jx:lang', run);
    var m = /[?&]q=([^&]*)/.exec(location.search);
    if (m){ try { input.value = decodeURIComponent(m[1].replace(/\+/g, ' ')); } catch (e) { input.value = m[1]; } run(); }
    window.JXHelpSearchRun = run;
  }

  // FAQ-Links wie faq.html#ports sollen die Antwort direkt aufgeklappt zeigen
  function openHashDetails(){
    var id = decodeURIComponent((location.hash || '').slice(1));
    if (!id) return;
    var el = doc.getElementById(id);
    if (el && el.tagName === 'DETAILS'){ el.open = true; if (el.scrollIntoView) el.scrollIntoView(); }
  }

  function init(){ buildToc(); initHelpful(); initSearch(); openHashDetails(); window.addEventListener('hashchange', openHashDetails); }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init); else init();
})();
