/* Läuft synchron im <head>, bevor die Seite gezeichnet wird: setzt Sprache und Theme sofort,
   damit weder der falsche Sprachblock (data-lang) noch das falsche Theme kurz aufblitzen.
   Die Website ist englisch-first: Das statische HTML ist Englisch (<html lang="en">), nur ein deutscher
   Browser (oder die gespeicherte Wahl "de") schaltet auf Deutsch. Nur localStorage-Präferenzen, keine Cookies. */
(function(){
  var d = document.documentElement, lang = null, theme = null;
  try { lang = localStorage.getItem('soullinkWebLang'); theme = localStorage.getItem('soullinkWebTheme'); } catch (e) {}
  if (lang !== 'de' && lang !== 'en') {
    var nav = (navigator.languages && navigator.languages[0]) || navigator.language || 'en';
    lang = /^de\b/i.test(nav) ? 'de' : 'en';
  }
  d.lang = lang;
  // Standard ist das dunkle Theme; "kanto" = helle Tracker-Farben
  if (theme === 'kanto') d.setAttribute('data-theme', 'kanto');
  d.className += ' js';
  // Alte OBS-Browserquellen zeigen noch auf /?overlay=1&room=… bzw. …&element=… (früher lief der Tracker hier).
  // Die bekämen sonst die komplette Startseite mit deckendem Hintergrund über das Spiel gelegt. Darum schon vor
  // dem ersten Zeichnen in den Overlay-Modus schalten: transparent, Seite aus, nur ein kleines Banner (site.css).
  if (/[?&](overlay=1|element=)/.test(location.search || '')) d.className += ' overlay-mode';
})();
