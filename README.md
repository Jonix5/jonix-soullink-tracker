# Jonix Soullink Tracker

A free soullink & nuzlocke tracker for Windows. You and your partner share one room code, and every catch, death and team change shows up for both of you right away. Encounters can come straight from your emulator, and there's an OBS overlay if you stream your runs.

**Download:** [jonix-soullinktracker.com/download](https://jonix-soullinktracker.com/download) · **Discord:** [discord.gg/UNgnDh2gf7](https://discord.gg/UNgnDh2gf7) · **Status:** open beta

![Links view](website/img/shots/app-links-en-night-800.webp)

## Features

- **Live sync for two players.** Soullink with a shared room code, or solo nuzlocke. No account needed.
- **Auto-tracking from your emulator.** mGBA (English FireRed/LeafGreen) and BizHawk (Gen 4/5) report new encounters, and the tracker asks if you want to add them.
- **Level caps and battle briefings** for every main game from Gen 1 to 8: opponent teams, matchups and the chain risk for your links.
- **Routes in story order** with wild encounters per route, dupes greyed out.
- **Rules:** dupes clause, shiny clause, hard or soft level caps.
- **Graveyard, team builder, type chart, catch calculator, Pokédex** and an archive of past attempts.
- **OBS overlay** with a duo layout, death alerts and a run timer, served live from the tracker.
- English and German.

![Auto-tracking](website/img/shots/app-live-en-night-800.webp)

## Known issues

- Level-ups from auto-tracking aren't sent yet.
- English European Gen 4 ROMs (region code P) aren't detected yet.
- mGBA auto-tracking only works with English FireRed/LeafGreen. Everything else, including ROM hacks, you track by hand.
- Windows only for now.

Found a bug? Use **Report Bug** in the app or post in `#bug-reports` on Discord. Issues and pull requests here are welcome too.

## Project layout

| Path | What it is |
|---|---|
| `soullink-tracker.html` | The whole tracker UI in one file |
| `desktop/` | Electron app: local server, auto-update, emulator connection |
| `bridge/`, `lua/` | Emulator bridge and Lua scripts for mGBA / BizHawk |
| `data/` | Game data (encounters, map names) and the bundled supabase-js |
| `overlay-assets/` | Images for the OBS overlay |
| `website/` | Source of jonix-soullinktracker.com (static) |
| `tools/` | Tests and checks |
| `docs/` | Feature notes (mostly in German) |

## Run it from source

You need Windows 10/11 and Node.js 22 or newer.

```bash
cd desktop
npm install
npm start          # start the app
npm test           # unit tests
npm run dist       # build the installer (desktop/dist/)
```

Tracker tests: `cd tools && npm install`, then `node tools/check.mjs` from the repo root.

## Data and privacy

- The app needs no account and has no ads and no tracking.
- A shared room lives in a Supabase database (EU) so both players stay in sync. The key in the code is Supabase's public "anon" key, which every client app ships with. Rooms are protected by row level security, so a room can only be read or changed with its room code (see `docs/features/room-security.md`).
- The emulator connection only runs locally on your PC.

## AI disclosure

> The first version was mostly me. For the desktop app I used AI coding tools for the bigger features and problems and to clean up and restructure the code so it stays readable. Code this big is still new for me, so I'm learning it in my free time to do more on my own in the future. Ideas, features and testing are mine.
>
> — Jonix

## License

The code is licensed under the [GNU GPL v3](LICENSE). You can use, change and share it, as long as your version stays open source under the same license and keeps the credits.

This is a fan project and is not affiliated with or endorsed by Nintendo, Game Freak, Creatures or The Pokémon Company. Pokémon names, sprites, trainer and badge images and other game content belong to their respective owners and are **not** covered by the GPL.
