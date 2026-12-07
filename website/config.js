/* Jonix Soullink Tracker – Website-Konfiguration
   ------------------------------------------------------------------------------------------
   Das ist die EINZIGE Datei, die du für ein neues Release anfassen musst:
   Version, Download-Link, Größe, Datum, Videos und Changelog stehen hier.
   Alle Seiten lesen diese Werte beim Laden (window.JX_CONFIG) – kein Build-Schritt nötig.
   ------------------------------------------------------------------------------------------ */
window.JX_CONFIG = {
  // Aktuelle App-Version (muss zur Version im Installer passen, erscheint auf Knöpfen und im Changelog)
  version: '2.0.0-beta.4',

  // Direkter Link zur Setup-.exe (z. B. GitHub-Release-Asset oder Cloudflare R2).
  // Solange hier '<PLATZHALTER>' steht, zeigen alle Download-Knöpfe "Bald verfügbar" statt eines toten Links.
  downloadUrl: 'https://github.com/Jonix5/soullink-tracker-releases/releases/download/v2.0.0-beta.4/Jonix-Soullink-Tracker-Setup-2.0.0-beta.4.exe',

  // Dateiname, wie ihn der Browser nach dem Download anzeigt (Installationsanleitung, SmartScreen-Nachbau,
  // Get-FileHash-Befehl). Er kommt aus "artifactName" in desktop/package.json:
  // "Jonix-Soullink-Tracker-Setup-${version}.${ext}" – bei jeder neuen Version die Nummer mitziehen.
  fileName: 'Jonix-Soullink-Tracker-Setup-2.0.0-beta.4.exe',

  // Größe des Installers in MB (Zahl, z. B. 98.5) – null = wird nicht angezeigt.
  // Immer der echte Wert der hochgeladenen Datei (desktop/dist/…Setup-<version>.exe).
  sizeMb: 99.4,

  // Veröffentlichungsdatum als ISO-String 'YYYY-MM-DD' – null = wird nicht angezeigt
  releaseDate: '2026-12-07',

  // SHA-256-Prüfsumme der .exe (Großbuchstaben, wie PowerShell Get-FileHash sie ausgibt) – null = ausgeblendet.
  // Ersetzt ein Stück weit die fehlende Code-Signatur: wer will, kann die Datei damit selbst prüfen.
  sha256: '92AA661F3EDE7286E8F79A2EC2EC286DDD2F00830E8C342E0E2CE217EEDAD998',

  /* Echte App-Bilder liegen in img/shots/ und werden von tools/make-screenshots.mjs erzeugt (Demo-Raum, keine echten Daten):
       app-<ansicht>-<de|en>-<night|kanto>-<800|1600>.webp  und  ov-<name>-<de|en>-<800|1600>.webp
     Hier steht immer die englische Nacht-Variante in 800 px (Englisch ist die Grundsprache der Website);
     site.js wählt Sprache, Theme (Hell-Umschalter) und Größe selbst.
     Neu erzeugen: node website/tools/make-screenshots.mjs */

  // Startseite, App-Fenster oben rechts: Bild + Ausschnitt [x, y, Breite, Höhe] in Pixeln des 1600×1000-Bildes.
  // null = das gezeichnete CSS-Mockup bleibt stehen (so sieht es auch ohne JavaScript aus).
  heroScreenshot: 'img/shots/app-cockpit-en-night-800.webp',
  heroCrop: [0, 0, 1130, 706],

  /* Galerie "So sieht es aus" auf der Startseite (Klick = große Ansicht).
     src = Bild relativ zu website/ (siehe oben) – null = gestrichelter Platzhalter. alt = Bildbeschreibung DE/EN (Pflicht).
     wide = volle Breite. Overlay-Bilder (ov-…) sind 16:9, App-Bilder 16:10. */
  screenshots: [
    { id: 'links', src: 'img/shots/app-links-en-night-800.webp', wide: false,
      title: { de: 'Links', en: 'Links' },
      caption: { de: 'Alle Paare eines Runs auf einen Blick – hier mit offenem Editor für Spitzname, Level und Shiny.', en: 'Every pair of a run at a glance – here with the editor open for nickname, level and shiny.' },
      alt: { de: 'Links-Ansicht: zwölf Routen mit je einem Pokémon von Jonix und Maze, Level, Typen und Status; der Editor für Vertania-Wald ist aufgeklappt', en: 'Links view: twelve routes with one Pokémon each for Jonix and Maze, level, types and status; the editor for Viridian Forest is open' } },
    { id: 'cockpit', src: 'img/shots/app-cockpit-en-night-800.webp', wide: false,
      title: { de: 'Cockpit', en: 'Cockpit' },
      caption: { de: 'Nächster Kampf mit Level-Cap, Sync mit dem Partner, LIVE-Status, Team und Orden.', en: 'Next battle with level cap, sync with your partner, LIVE status, team and badges.' },
      alt: { de: 'Cockpit: Level-Cap 21 für Misty, Kennzahlen des Runs, Sync-Karte mit Jonix und Maze online, Live-Tracking verbunden, Team und Orden', en: 'Cockpit: level cap 21 for Misty, run figures, sync card with Jonix and Maze online, live tracking connected, team and badges' } },
    { id: 'briefing', src: 'img/shots/app-briefing-en-night-800.webp', wide: false,
      title: { de: 'Briefing', en: 'Briefing' },
      caption: { de: 'Geprüfte Kampfliste, Gegner-Team, Kettenrisiko und Matchups vor dem nächsten Arenakampf.', en: 'Verified battle list, opponent team, chain risk and matchups before the next gym battle.' },
      alt: { de: 'Briefing zu Misty: Kampfliste links, Gegner Sterndu und Starmie mit Level, Kettenrisiko-Liste und Matchup-Matrix', en: 'Briefing for Misty: battle list on the left, opponents Staryu and Starmie with levels, chain risk list and matchup matrix' } },
    { id: 'routen', src: 'img/shots/app-routes-en-night-800.webp', wide: false,
      title: { de: 'Routen & Encounter', en: 'Routes & encounters' },
      caption: { de: 'Alle Orte in Story-Reihenfolge, dazu die wilden Pokémon je Route mit Dupes und Chancen.', en: 'Every location in story order, plus the wild Pokémon per route with dupes and rates.' },
      alt: { de: 'Routen-Ansicht: Liste der Orte mit Status-Farben, rechts die Encounter-Tabelle des Vertania-Walds', en: 'Routes view: list of locations with status colours, on the right the encounter table of Viridian Forest' } },
    { id: 'friedhof', src: 'img/shots/app-graveyard-en-night-800.webp', wide: false,
      title: { de: 'Friedhof', en: 'Graveyard' },
      caption: { de: 'Jeder gefallene Link mit Ursache, Killer und Opfer – und einer kleinen Statistik.', en: 'Every fallen link with cause, killer and victim – plus a small statistic.' },
      alt: { de: 'Friedhof mit drei Grab-Karten, jeweils beide Pokémon, Ursache, Killer und Datum, darüber vier Kennzahlen', en: 'Graveyard with three grave cards, each with both Pokémon, cause, killer and date, four figures above' } },
    { id: 'team', src: 'img/shots/app-team-en-night-800.webp', wide: false,
      title: { de: 'Team-Builder', en: 'Team builder' },
      caption: { de: 'Das Team beider Spieler, verfügbare Links und die Schwächen-Analyse.', en: 'Both players\' teams, available links and the weakness analysis.' },
      alt: { de: 'Team-Builder mit je sechs Pokémon für Jonix und Maze, verfügbaren Links und Team-Schwächen-Analyse', en: 'Team builder with six Pokémon each for Jonix and Maze, available links and team weakness analysis' } },
    { id: 'live', src: 'img/shots/app-live-en-night-800.webp', wide: false,
      title: { de: 'LIVE aus dem Emulator', en: 'LIVE from the emulator' },
      caption: { de: 'mGBA meldet eine Begegnung, der Tracker fragt, ob er sie eintragen soll.', en: 'mGBA reports an encounter, the tracker asks whether to add it.' },
      alt: { de: 'LIVE-Tab mit verbundener Bridge und Dialog: Ein wildes Traumato erscheint auf Route 11 – Eintragen oder Ignorieren', en: 'LIVE tab with the bridge connected and a dialog: a wild Drowzee appeared on Route 11 – add or ignore' } },
    { id: 'stream', src: 'img/shots/app-stream-en-night-800.webp', wide: false,
      title: { de: 'Stream-Tab', en: 'Stream tab' },
      caption: { de: 'Layout, Stil und Farben wählen, Live-Vorschau ansehen, URL in OBS ziehen.', en: 'Pick layout, style and colours, watch the live preview, drag the URL into OBS.' },
      alt: { de: 'Stream-Tab mit Live-Vorschau des Duo-Overlays und Auswahl für Layout, Stil, Farben und Sprites', en: 'Stream tab with a live preview of the duo overlay and choices for layout, style, colours and sprites' } },
    { id: 'overlay', src: 'img/shots/ov-duo-clean-en-800.webp', wide: false,
      title: { de: 'Overlay: Duo · Clean Dark', en: 'Overlay: Duo · Clean Dark' },
      caption: { de: 'Zwei Spielfenster, zwei Kameras, Links, nächster Kampf, Run-Timer und Friedhof.', en: 'Two game windows, two cameras, links, next battle, run timer and graveyard.' },
      alt: { de: 'OBS-Overlay im Duo-Layout, Stil Clean Dark: zwei Spielbilder, Kamera-Platzhalter, Links in der Mitte, Misty als nächster Kampf, Timer und Friedhof', en: 'OBS overlay in the duo layout, Clean Dark style: two game screens, camera placeholders, links in the middle, Misty as next battle, timer and graveyard' } },
    { id: 'overlay-pixel', src: 'img/shots/ov-duo-pixel-en-800.webp', wide: false,
      title: { de: 'Overlay: GBA-Pixel', en: 'Overlay: GBA pixel' },
      caption: { de: 'Dasselbe Layout im Stil GBA-Pixel mit Pixel-Schrift und Pixel-Ecken.', en: 'The same layout in the GBA pixel style with pixel font and pixel corners.' },
      alt: { de: 'OBS-Overlay im Duo-Layout, Stil GBA-Pixel', en: 'OBS overlay in the duo layout, GBA pixel style' } },
    { id: 'overlay-alert', src: 'img/shots/ov-alert-death-en-800.webp', wide: false,
      title: { de: 'Tod-Alert', en: 'Death alert' },
      caption: { de: 'Stirbt ein Link, blendet das Overlay einen Alert ein – mit beiden Pokémon und Ursache.', en: 'When a link dies, the overlay shows an alert – with both Pokémon and the cause.' },
      alt: { de: 'Tod-Alert im Overlay: Link gefallen, Tod Nummer 4, Glut und Shelly in Grau, Ursache Volltreffer', en: 'Death alert in the overlay: link fallen, death number 4, Ember and Shelly in grey, cause critical hit' } }
  ],

  // Trailer oben in der Galerie (youtubeId wie bei den Videos, null = Platzhalter "Video folgt")
  trailer: {
    youtubeId: 'NZ9J8TjOzKI',
    thumb: 'img/thumbs/trailer-en.webp',   // Vorschaubild (videos/tools/thumbs.mjs), nur EN wie das Video
    title: { de: 'Der Tracker in 30 Sekunden', en: 'The tracker in 30 seconds' },
    caption: { de: 'Raum erstellen, Begegnung aus dem Emulator übernehmen, Overlay im Stream.', en: 'Create a room, take over an encounter from the emulator, overlay on stream.' }
  },

  links: {
    coffee: 'https://buymeacoffee.com/jonixsoullinktracker',
    // Community-Discord (offene Beta: Fragen, Bug-Meldungen, Partnersuche) – dauerhafte Einladung, steht so im
    // Footer jeder Seite, auf download.html und im Hilfezentrum (check-site.mjs prüft, dass alle Links hierauf zeigen)
    discord: 'https://discord.gg/UNgnDh2gf7'
  },

  /* Videos: youtubeId = die 11 Zeichen aus der YouTube-Adresse (…watch?v=XXXXXXXXXXX), eine für beide
     Sprachen oder { de, en }. null (bzw. fehlende Sprache) = Karte zeigt "Video folgt".
     Eingebettet wird erst nach Klick über youtube-nocookie.com. duration als 'm:ss', { de, en } oder null.
     thumb = Vorschaubild auf der Karte (eigene Datei, {lang} wird ersetzt), erzeugt mit videos/tools/thumbs.mjs. */
  videos: [
    {
      id: 'installation',
      thumb: 'img/thumbs/installation-{lang}.webp',
      youtubeId: { de: 'NoXzde6oAUI', en: 'PRxl1JcLYb8' },
      duration: { de: '1:28', en: '1:30' },
      title: { de: 'In wenigen Minuten startklar', en: 'Ready in a few minutes' },
      description: {
        de: 'Download, SmartScreen-Hinweis, Installation und dein erster Raum – einmal komplett durchgespielt.',
        en: 'Download, the SmartScreen notice, installation and your first room – the whole path in one go.'
      },
      help: 'download.html'
    },
    {
      id: 'soullink-basics',
      thumb: 'img/thumbs/soullink-basics-{lang}.webp',
      youtubeId: { de: 'JAzaPBUNaJ4', en: 'M9nYNFkveu8' },
      duration: { de: '1:32', en: '1:34' },
      title: { de: 'Soullink zu zweit: Raum, Links, Friedhof', en: 'Soullink as a duo: room, links, graveyard' },
      description: {
        de: 'Partner einladen, Begegnungen eintragen, Links besiegeln und was passiert, wenn einer fällt.',
        en: 'Invite your partner, log encounters, seal links and what happens when one of them falls.'
      },
      help: 'help/links-graveyard.html'
    },
    {
      id: 'mgba',
      thumb: 'img/thumbs/mgba-{lang}.webp',
      youtubeId: { de: 'FgWzan533k4', en: 'iJyJUOTW0D8' },
      duration: { de: '1:20', en: '1:23' },
      title: { de: 'Auto-Tracking mit mGBA einrichten', en: 'Setting up auto-tracking with mGBA' },
      description: {
        de: 'Lua-Skript laden, Spieler zuordnen und Begegnungen aus FeuerRot/BlattGrün automatisch übernehmen.',
        en: 'Load the Lua script, assign your player and take over encounters from FireRed/LeafGreen automatically.'
      },
      help: 'help/auto-tracking-mgba.html'
    },
    {
      id: 'ds',
      thumb: 'img/thumbs/ds-{lang}.webp',
      youtubeId: { de: 'drSAeR7eTVo', en: 'XeRirbEhqaY' },
      duration: { de: '1:24', en: '1:26' },
      title: { de: 'DS-Auto-Tracking mit BizHawk (Beta)', en: 'DS auto-tracking with BizHawk (beta)' },
      description: {
        de: 'BizHawk einrichten, DS-Skript laden und Begegnungen aus Platin oder Schwarz/Weiß übernehmen.',
        en: 'Set up BizHawk, load the DS script and take over encounters from Platinum or Black/White.'
      },
      help: 'help/ds-auto-tracking.html'
    },
    {
      id: 'obs',
      thumb: 'img/thumbs/obs-{lang}.webp',
      youtubeId: { de: 'kNPlW5MVXYk', en: 't1snJuKZHro' },
      duration: { de: '1:33', en: '1:34' },
      title: { de: 'OBS-Overlay 2.0 für Streamer', en: 'OBS overlay 2.0 for streamers' },
      description: {
        de: 'Browser-Quelle anlegen, Layout wählen, Run-Timer starten und Alerts testen.',
        en: 'Add a browser source, pick a layout, start the run timer and test your alerts.'
      },
      help: 'help/obs-overlay.html'
    },
    {
      id: 'start-menu',
      thumb: 'img/thumbs/start-menu-{lang}.webp',
      youtubeId: { de: 'P5ABT9YSf1o', en: 'c5JhLKWiM3s' },
      duration: { de: '1:02', en: '1:04' },
      title: { de: 'Tastenkürzel', en: 'Shortcuts' },
      description: {
        de: 'Neue Route mit N, Tabs mit L/G/T/C/M und Strg+Alt+N direkt aus dem Spiel heraus.',
        en: 'New route with N, tabs with L/G/T/C/M and Ctrl+Alt+N straight from inside your game.'
      },
      help: 'help/shortcuts.html'
    },
    {
      id: 'umstieg',
      thumb: 'img/thumbs/umstieg-{lang}.webp',
      youtubeId: { de: 'Zy_IKXdJ8Jo', en: 'Uxe0PSmKVw0' },
      duration: '0:43',
      title: { de: 'Umstieg von der Browser-Version', en: 'Moving over from the browser version' },
      description: {
        de: 'Raumcode eingeben, fertig: So nimmst du deinen laufenden Run in die Desktop-App mit.',
        en: 'Enter your room code and you are done: how to take your running challenge into the desktop app.'
      },
      help: 'download.html#umstieg'
    }
  ],

  /* Changelog: neueste Version zuerst. highlights = kurze Stichpunkte je Sprache. */
  changelog: [
    {
      version: '2.0.0-beta.4',
      date: '2026-12-07',
      title: { de: 'Partner finden & Open Source', en: 'Find a partner & open source' },
      intro: {
        de: 'Noch keinen Soullink-Partner? Im Startmenü und beim Schritt „Partner einladen“ führt jetzt ein Link direkt in unseren Discord. Außerdem ist der Quellcode jetzt offen auf GitHub. Ältere Betas aktualisieren sich automatisch.',
        en: 'No Soullink partner yet? The start menu and the “Invite your partner” step now link straight to our Discord. The source code is now open on GitHub, too. Older betas update themselves.'
      },
      highlights: {
        de: ['„Noch keinen Partner? Im Discord einen finden“ im Startmenü und in den Ersten Schritten', 'Quellcode offen auf GitHub (GPL-3.0)', 'mGBA-Skript: Protokolldatei ohne festen Ordnerpfad'],
        en: ['“No partner yet? Find one on our Discord” in the start menu and the first steps', 'Source code open on GitHub (GPL-3.0)', 'mGBA script: log file without a fixed folder path']
      }
    },
    {
      version: '2.0.0-beta.3',
      date: '2026-10-29',
      title: { de: 'Discord in der App', en: 'Discord in the app' },
      intro: {
        de: 'Unten in der Seitenleiste und im Fenster „Bug melden“ gibt es jetzt einen Link zu unserem Discord. Ältere Betas aktualisieren sich automatisch.',
        en: 'There is now a link to our Discord at the bottom of the sidebar and in the Report Bug window. Older betas update themselves.'
      },
      highlights: {
        de: ['„Discord beitreten“ unten in der Seitenleiste', '„Discord öffnen“ im Fenster „Bug melden“ – öffnet im normalen Browser'],
        en: ['“Join the Discord” at the bottom of the sidebar', '“Open Discord” in the Report Bug window – opens in your normal browser']
      }
    },
    {
      version: '2.0.0-beta.2',
      date: '2026-10-29',
      title: { de: 'Sicherheits-Update', en: 'Security update' },
      intro: {
        de: 'Gemeinsame Räume lassen sich jetzt nur noch mit ihrem Raumcode lesen oder ändern. Wer beta.1 installiert hat, bekommt das Update automatisch.',
        en: 'Shared rooms can now only be read or changed with their room code. If you installed beta.1, the app updates itself.'
      },
      highlights: {
        de: ['Räume sind in der Datenbank nur noch mit dem passenden Raumcode erreichbar und lassen sich nicht mehr auflisten'],
        en: ['Rooms in the database can only be reached with the matching room code and can no longer be listed']
      }
    },
    {
      version: '2.0.0-beta.1',
      date: '2026-10-12',
      title: { de: 'Die Desktop-App (offene Beta)', en: 'The desktop app (open beta)' },
      intro: {
        de: 'Der Tracker zieht vom Browser auf deinen PC: ein Programm für Windows, das beim Spielen mitläuft, deine Begegnungen aus mGBA und BizHawk mitliest und dein Stream-Overlay direkt ausliefert. Deine bestehenden Räume bleiben erhalten.',
        en: 'The tracker moves from the browser to your PC: a Windows program that runs alongside your game, reads your encounters from mGBA and BizHawk and serves your stream overlay directly. Your existing rooms are kept.'
      },
      highlights: {
        de: [
          'Installierbares Windows-Programm (Windows 10/11, 64-bit) mit Symbol im Infobereich und globalen Tastenkürzeln',
          'Neuer Look „Kanto Nacht“ (dunkel) und „Kanto Tag“ (hell) mit Pixel-Icons statt Emojis',
          'Auto-Tracking mit mGBA für FeuerRot/BlattGrün – ohne Node.js, die Brücke läuft in der App',
          'Neu (Beta): DS-Auto-Tracking mit BizHawk für Diamant/Perl/Platin, HeartGold/SoulSilver, Schwarz/Weiß und Schwarz 2/Weiß 2',
          'Kampflisten und Level-Caps aller 18 Editionen (Gen 1–8) doppelt gegen Quellen geprüft',
          'Echte Orden je Region und Trainerbilder beim nächsten Kampf',
          'Encounter je Route mit Methode, Level, Rate und ausgegrauten Dupes',
          'Kampf-Briefing gegen Arenaleiter und Top Vier mit Export in den Schadensrechner',
          'Regel-Engine: Dupes-, Shiny- und Species-Clause, harter oder weicher Level-Cap, Primärtyp-Regel',
          'OBS-Overlay 2.0 direkt aus der App: Layouts, Bausteine, Alerts und gemeinsamer Run-Timer',
          'Todes-Dialog (Ursache, Killer, Level), Friedhof, Momente-Timeline und Versuch-Archiv',
          'Spitznamen, Shiny, Geschlecht, Notizen und deutsche Pokémon-Namen',
          'Alle bestehenden Räume funktionieren weiter: Raumcode in der App eingeben, fertig'
        ],
        en: [
          'Installable Windows program (Windows 10/11, 64-bit) with a tray icon and global shortcuts',
          'New look “Kanto Night” (dark) and “Kanto Day” (light) with pixel icons instead of emojis',
          'Auto-tracking with mGBA for FireRed/LeafGreen – no Node.js, the bridge runs inside the app',
          'New (beta): DS auto-tracking with BizHawk for Diamond/Pearl/Platinum, HeartGold/SoulSilver, Black/White and Black 2/White 2',
          'Battle lists and level caps of all 18 editions (Gen 1–8) checked twice against sources',
          'Real badges per region and trainer pictures for the next battle',
          'Encounters per route with method, level, rate and greyed-out dupes',
          'Battle briefing against gym leaders and the Elite Four with export to the damage calculator',
          'Rules engine: dupes, shiny and species clause, hard or soft level cap, primary type rule',
          'OBS overlay 2.0 straight from the app: layouts, elements, alerts and a shared run timer',
          'Death dialog (cause, killer, level), graveyard, moments timeline and attempt archive',
          'Nicknames, shiny, gender, notes and German Pokémon names',
          'All existing rooms keep working: enter your room code in the app and you are done'
        ]
      }
    },
    {
      version: '1.x',
      date: null,
      title: { de: 'Die Browser-Version', en: 'The browser version' },
      intro: {
        de: 'Der ursprüngliche Tracker lief direkt auf jonix-soullinktracker.com. Er wird durch die Desktop-App ersetzt.',
        en: 'The original tracker ran directly on jonix-soullinktracker.com. It is replaced by the desktop app.'
      },
      highlights: {
        de: [
          'Geteilte Räume per Raumcode für Soullink und Nuzlocke',
          '18 Editionen von Rot/Blau bis Schwert/Schild inklusive Formen und Mega-Entwicklungen',
          'Team-Builder mit Schwächen-Analyse, Pokédex-Sperren, Level-Caps und Fangrechner',
          'Erstes Stream-Overlay für OBS'
        ],
        en: [
          'Shared rooms via room code for Soullink and Nuzlocke',
          '18 editions from Red/Blue to Sword/Shield including forms and Mega Evolutions',
          'Team Builder with weakness analysis, Pokédex locks, level caps and a catch calculator',
          'First stream overlay for OBS'
        ]
      }
    }
  ]
};
