# StanCraft

Website for the StanCraft Minecraft server: how to join, modpack and help, with the server's status and its history. French and English (the visitor's browser decides, and a button switches), dark, works on phones.

Plain HTML, CSS and JavaScript. No build step, so GitHub Pages can serve the folder as it is.

The first screen is a small block world drawn by the site itself. Its lights show the server's real state:

| Server | Scene |
|---|---|
| being prepared (`open: false`) | one window lit in the cabin |
| open, address kept on Discord (`open: true`) | windows and campfire lit |
| open, with the status history or a public address | windows and campfire lit, plus **one lantern for each player online** (up to 8) |
| off, or status unknown | everything dark |

## Run it locally

The page loads its data with `fetch`, so it needs a small local server rather than opening the file directly:

```sh
python -m http.server 4174
```

Then open <http://localhost:4174>.

### See every state

The page can be previewed in each state. `soon` and `open` show the real content, the others use made-up data. A yellow bar on the page says so and lets you switch.

- <http://localhost:4174/?preview=online> (add `&players=5` to choose how many)
- `?preview=live`, `closed` and `silent` show the real content with a made-up status history
- `?preview=empty`, `offline`, `unknown`, `pack` (a chosen modpack with mods and a changelog), `soon` and `open` (before and after the opening, with the address kept on Discord)
- `?server=play.wynncraft.com` checks a real server's status, to test the live part (local copy only), and `?feed=file.json` reads another status history

## Where things are

| File | What it holds |
|---|---|
| `config.js` | Server address, Discord link and channel, modpack, tagline, accent colour |
| `data/changelog.json` | Modpack changelog, one entry per version |
| `data/mods.json` | Mod list (generated, see below) |
| `assets/js/i18n.js` | All other text on the page, in French and English |
| `assets/js/scene.js` | The night scene |
| `assets/js/status.js` | The live status, with a public address |
| `assets/js/history.js` | The status history: one bar per day and the log |
| `assets/js/preview.js` | The made-up data for `?preview=` |
| `assets/share.png` | The picture Discord shows when someone posts the link |
| `tools/build_mods.py` | Builds `data/mods.json` from the modpack |

Any text in `config.js` or `data/` can be one string, or `{ "fr": "...", "en": "..." }` for both languages. If one language is missing, the other is shown.

## When something gets decided

Edit `config.js`. The page adapts on its own: each empty value `""` means "not decided yet", and the matching step in the join guide stays greyed out until you fill it in.

| Decision | Change | What happens |
|---|---|---|
| Where to ask for a place | `discord.whitelistChannel` | Step 3 opens |
| Discord link (optional) | `discord.invite` | Step 3 also shows a link to join. Anyone who sees the site could use it |
| Modpack | `modpack.name`, `version`, `minecraft`, `loader`, `loaderVersion`, `released`, `downloadUrl`, `memory` | The Modpack section shows the pack, and step 4 opens |
| Opening day | `server.open: true` | The fire lights up, and step 5 opens and says to ask for the address on Discord |
| Status history | `server.statusFeed` | The top panel follows the real server, and the "Server status" section appears |
| Public address (we don't use it) | `server.address` | The live status starts, the copy button appears, and step 5 opens. Everyone can then see the address, which leads to a home connection |

While `server.address` is empty, the site never shows an address. Add `:port` to the address only if the port isn't 25565.

`site.accent` is the main colour (buttons, links, aurora). Pick a bright one, because the text on buttons is dark.

## Change the modpack or its version

The site describes a CurseForge pack: its buttons and step 4 lead to the page of one exact version.

Step 4 explains the installation for each launcher (`join.s4.` in `assets/js/i18n.js`, with the French copy in `index.html`). Only launchers that can install a CurseForge pack are listed. The Modrinth App can't, so its steps copy the pack from CurseForge. Its button names were checked in the source code of version 0.25.1 (December 2026). GDLauncher is left out: one mod it can't download stops the whole install, and nobody has tried this pack with it. If the new pack is on Modrinth, or a launcher renames its buttons, rewrite those steps.

1. In `config.js`, update `modpack.version`, `released`, `loaderVersion` and `downloadUrl` (the page of that version's file on CurseForge). For another pack, also the name, `about` and `highlights`, and the `play.` and `help.` texts (see the end of this section). The pack's name, version and link are also written in `index.html` (step 4, Modpack and Help), for visitors without JavaScript: change them there too.
2. If players have to do something, or if we changed something on the server, add an entry to `data/changelog.json` (with a comma between two entries):

   ```json
   [
     { "version": "1.1.1", "date": "2027-02-01", "changes": { "fr": ["Ajout de ..."], "en": ["Added ..."] } }
   ]
   ```
3. Update the mod list from an installed copy of the pack (in the CurseForge app: the pack's `⋮` menu → Open Folder, then its `mods` folder):

   ```sh
   python tools/build_mods.py "path/to/the/instance/mods" --server "path/to/the/server/mods"
   ```

The script reads the name, description and link that each mod carries, and writes `data/mods.json`. `--server` is optional: it marks the mods that only the server or only the players have. The descriptions are in English. To add a French one, write a `"fr"` next to the `"en"`; the script keeps it the next time you run it.

It also accepts a Modrinth pack (`.mrpack`), and then asks the Modrinth API for the descriptions. `tools/sample.modrinth.index.json` is a made-up index to try that (use `--out somewhere-else.json`).

The commands, limits and advice in the "In game" and "Help" sections are in `assets/js/i18n.js` (`play.` and `help.`), with the French copy in `index.html`. Check them when the server's settings or the pack change. Both sections are hidden while `modpack.name` is empty.

## How the status history works

The server's own computer checks the Minecraft server every minute: does it answer, is the internet up, does the address lead to it. When something is wrong, it finds the reason in the server's log. Every 5 minutes, or as soon as something changes, it publishes one small JSON file in a separate public repo, and `server.statusFeed` is the address of that file. The page reads it when it opens, then every 60 seconds while the tab is visible. GitHub keeps files for 5 minutes, so the page can be about 10 minutes late.

- The file has times, player counts and cause codes only: no address, no player names, no free text. `history.js` ignores anything it doesn't know.
- Planned stops (backup, restart, stopped by an admin, computer turned off) are kept apart from outages (crash, frozen, internet, address, sudden shutdown).
- No news for 20 minutes means the computer is off or cut off. The page says so, and the gap is explained in the log when the computer is back.
- If the file can't be read, the page only says what `server.open` says.

## How the live status works with a public address

It only works with a public `server.address`, so it is off. The visitor's browser asks a public service about the server: [mcsrvstat.us](https://api.mcsrvstat.us) first, then [mcstatus.io](https://mcstatus.io) if the first one fails or takes more than 8 seconds. It checks when the page opens, then every 60 seconds while the tab is visible. Both services keep results for a minute or so, so a change can take a little time to appear.

## Publishing

In the GitHub repo: Settings → Pages → Deploy from a branch → `main`, `/ (root)`.

After a push, browsers may keep the old files for about 10 minutes. To check right away, reload with Ctrl+F5.

The address of `assets/share.png` is written in full in `index.html` (Discord needs that). Change it there if the site moves.

Privacy:
- No tracking, no forms, no cookies, and the fonts are in the repo. The language and the ticked steps are saved only in the visitor's browser. With a public address, the status services would see the visitor's IP address, like any site a browser contacts.
- `noindex` asks search engines not to list the page. The server address leads to a home connection, so it is given on Discord only and never written in this repo.
- No real names on the site. Player names are Minecraft usernames, as reported by the server.

## Credits

Fonts: [Bricolage Grotesque](https://github.com/ateliertriay/bricolage) and [Figtree](https://github.com/erikdkennedy/figtree), under the SIL Open Font License (`assets/fonts/OFL.txt`). The scene is drawn by code, with no Minecraft textures or artwork.

## Made with AI assistance

This project was made with the help of an AI assistant (Claude, by Anthropic). The direction, choices and content are mine. Much of the code, the design research and this README were written with AI assistance.
