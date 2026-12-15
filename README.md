# Crazy Tycoon World

A browser MMO tycoon game: a Node.js server and a three.js client sharing one procedurally generated world. Build factory
towers, mine ore, and take on raids alongside other players.

## Running it

```
npm install
npm start          # http://localhost:3001
```

`npm run check` runs the syntax checks and a headless Chrome smoke test. See `CLAUDE.md` for the other commands
(online tunnel, cloud deploy, admin scripts) and `DESIGN.md` for the game design.

## Assets

Most 3D models, textures and music in this repo are CC0. Credits are in the `CREDITS.txt` file in each folder
(`public/models`, `public/tex`, `public/music`, `public/ui`).

Some sounds and icons the game uses are licensed for use in games but **may not be redistributed**, so they are not in
this repo. Without them a fresh clone is missing those sounds and icons. To get them, download the packs from their
authors and copy the files in:

| Files | Pack | Where to get it |
|---|---|---|
| `public/sfx/*.ogg` | *Idle Tycoon SFX* v1 by Anonimous Studio (the `OGG` folder; names are listed in `public/sfx/CREDITS.txt`) | search itch.io for "Idle Tycoon SFX" |
| `public/ui/icons/*.png` (no prefix) | *Free Icon Pack v3.1 (Basic)* by gvesster | https://linktr.ee/gvesster |
| `public/ui/icons/g-*.png`, `o-*.png` | free icon sets by SunGraphica | https://www.gamedevmarket.net/member/sgasset |
| `public/ui/icons/t-*.png` | *Tycoon UI Icons v1* (`with_Background`) | search itch.io for "Tycoon UI Icons" |

The icons were renamed for the game, so the file names differ from the packs' own.
