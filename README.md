# StanCraft

Website for the StanCraft Minecraft server: live status, how to join, modpack and news. French and English, dark, works on phones.

Plain HTML, CSS and JavaScript. No build step, so GitHub Pages can serve the folder as it is.

The first screen is a small block world drawn by the site itself. Its lights show the server's real state:

| Server | Scene |
|---|---|
| being prepared (no address yet) | one window lit in the cabin |
| open | windows and campfire lit, plus **one lantern for each player online** (up to 8) |
| off, or status unknown | everything dark |

## Run it locally

The page loads its data with `fetch`, so it needs a small local server rather than opening the file directly:

```sh
python -m http.server 4174
```

Then open <http://localhost:4174>.

### See every state

The server doesn't exist yet, so there is a preview with made-up data. A yellow bar on the page says so and lets you switch.

- <http://localhost:4174/?preview=online> (add `&players=5` to choose how many)
- `?preview=empty`, `offline`, `unknown`, `pack` (a chosen modpack with mods and a changelog), `soon` (today's state)
- `?server=play.wynncraft.com` checks a real server's status, to test the live part

## Where things are

| File | What it holds |
|---|---|
| `config.js` | Server address, Discord link, modpack, tagline, accent colour |
| `data/news.json` | News posts |
| `data/changelog.json` | Modpack changelog, one entry per version |
| `data/mods.json` | Mod list (generated, see below) |
| `assets/js/i18n.js` | All other text on the page, in French and English |
| `assets/js/scene.js` | The night scene |
| `assets/js/status.js` | The live status |
| `assets/js/preview.js` | The made-up data for `?preview=` |
| `assets/share.png` | The picture Discord shows when someone posts the link |
| `tools/build_mods.py` | Builds `data/mods.json` from the modpack |

Any text in `config.js` or `data/` can be one string, or `{ "fr": "...", "en": "..." }` for both languages. If one language is missing, the other is shown.

## When something gets decided

Edit `config.js`. The page adapts on its own: each empty value `""` means "not decided yet", and the matching step in the join guide stays greyed out until you fill it in.

| Decision | Change | What happens |
|---|---|---|
| Discord link | `discord.invite` (and `whitelistChannel`) | Step 3 opens |
| Modpack | `modpack.name`, `version`, `minecraft`, `loader`, `released`, `downloadUrl` | The Modpack section shows the pack, and step 4 opens |
| Server address | `server.address`, e.g. `something.duckdns.org` | The live status starts, the copy button appears, and step 5 opens |

While the address ends in `.example`, the site says the server is being prepared and checks nothing. Add `:port` to the address only if the port isn't 25565.

`site.accent` is the main colour (buttons, links, aurora). Pick a bright one, because the text on buttons is dark.

## Add a news post

Add an entry in `data/news.json`. Posts are sorted by date, and the 3 newest show first.

```json
{
  "date": "2027-01-10",
  "title": { "fr": "Le serveur ouvre !", "en": "The server is open!" },
  "body": {
    "fr": "Premier paragraphe.\n\nDeuxième paragraphe avec du **gras** et un [lien](https://example.com).\n\n- une liste\n- de choses",
    "en": "First paragraph.\n\nSecond paragraph with **bold** and a [link](https://example.com).\n\n- a list\n- of things"
  }
}
```

The body is simple Markdown: `\n\n` starts a new paragraph, lines starting with `- ` make a list, and `**bold**`, `*italic*`, `` `code` `` and `[text](https://...)` work. HTML shows as plain text.

Watch the commas: every entry except the last one needs a `,` after its closing `}`.

## Release a modpack version

1. Export the pack from the Modrinth App (or Prism) as a `.mrpack`.
2. Upload it (for example as a GitHub release) and put the link in `modpack.downloadUrl`.
3. Update `modpack.version` and `modpack.released` in `config.js`.
4. Add an entry to `data/changelog.json`:

   ```json
   { "version": "1.1", "date": "2027-02-01", "changes": { "fr": ["Ajout de ..."], "en": ["Added ..."] } }
   ```
5. Update the mod list:

   ```sh
   python tools/build_mods.py path/to/the-pack.mrpack
   ```

The script reads the pack's `modrinth.index.json`, asks the Modrinth API for each mod's name, description and page, and writes `data/mods.json`. The descriptions are in English. To add a French one, write a `"fr"` next to the `"en"`; the script keeps it the next time you run it. Mods that aren't on Modrinth aren't in the index, so add them by hand if you want them listed.

`tools/sample.modrinth.index.json` is a made-up index to try the script without a real pack (use `--out somewhere-else.json`).

## How the live status works

The visitor's browser asks a public service about the server: [mcsrvstat.us](https://api.mcsrvstat.us) first, then [mcstatus.io](https://mcstatus.io) if the first one fails or takes more than 8 seconds. It checks when the page opens, then every 60 seconds while the tab is visible. Both services keep results for a minute or so, so a change can take a little time to appear.

## Publishing

In the GitHub repo: Settings → Pages → Deploy from a branch → `main`, `/ (root)`.

The address of `assets/share.png` is written in full in `index.html` (Discord needs that). Change it there if the site moves.

Privacy:
- No tracking, no forms, no cookies, and the fonts are in the repo. The language and the ticked steps are saved only in the visitor's browser. The status services see the visitor's IP address, like any site a browser contacts.
- `noindex` asks search engines not to list the page. The server address will point to a home connection, so share the link on Discord rather than on public pages.
- No real names on the site. Player names are Minecraft usernames, as reported by the server.

## Credits

Fonts: [Bricolage Grotesque](https://github.com/ateliertriay/bricolage) and [Figtree](https://github.com/erikdkennedy/figtree), under the SIL Open Font License (`assets/fonts/OFL.txt`). The scene is drawn by code, with no Minecraft textures or artwork.

## Made with AI assistance

This project was made with the help of an AI assistant (Claude, by Anthropic). The direction, choices and content are mine. Much of the code, the design research and this README were written with AI assistance.
