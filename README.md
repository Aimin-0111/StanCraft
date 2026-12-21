# StanCraft

Website for the StanCraft Minecraft server: live status, how to join, modpack download, mod list, rules and whitelist, news. French and English, dark, works on phones.

Plain HTML, CSS and JavaScript. No build step, so it can go straight onto GitHub Pages.

## Run it locally

The page loads its data with `fetch`, so it needs a small local server rather than opening the file directly:

```sh
python -m http.server 4174
```

Then open <http://localhost:4174>.

To see what the status section looks like with a real online server, add `?server=` to the URL, for example <http://localhost:4174/?server=play.wynncraft.com>. This only changes which server the status comes from; the address shown on the page stays the one in `config.js`.

## Where things are

| File | What it holds |
|---|---|
| `config.js` | Server address, Discord link, modpack name, version and download link, tagline, accent colour |
| `data/news.json` | News posts |
| `data/changelog.json` | Modpack changelog, one entry per version |
| `data/mods.json` | Mod list (generated, see below) |
| `data/rules.json` | Server rules |
| `assets/js/i18n.js` | All other text on the page, in French and English |
| `tools/build_mods.py` | Builds `data/mods.json` from the modpack |

Any text in `config.js` or `data/` can be one string, or `{ "fr": "...", "en": "..." }` for both languages. If one language is missing, the other is shown.

## Change the config values

Open `config.js` and edit the values. The main ones:

- `server.address`: what players type in Minecraft, for example `something.duckdns.org`. Add `:port` only if the port isn't 25565. The placeholder `stancraft.example` never answers, so the site shows "offline" until you change it.
- `discord.invite`: the Discord invite link. Also set `discord.whitelistChannel` if the channel isn't `#whitelist`.
- `modpack.name`, `version`, `minecraft`, `loader`, `loaderVersion`, `released`: shown in the Modpack section.
- `modpack.downloadUrl`: link to the `.mrpack` file. A GitHub release asset works well. A file in the repo also works, e.g. `downloads/StanCraft-0.2.0.mrpack`.
- `modpack.modrinthUrl`: optional, the pack's Modrinth page.
- `site.accent`: the main colour. Pick a bright one, because the text on accent buttons is dark.

An empty string `""` means "not ready yet". The download and Discord buttons then say "coming soon" instead of being broken links.

## Add a news post

Add an entry at the top of `data/news.json`. The order in the file doesn't matter, posts are sorted by date.

```json
{
  "date": "2027-01-10",
  "tag": { "fr": "Serveur", "en": "Server" },
  "title": { "fr": "Le serveur ouvre !", "en": "The server is open!" },
  "body": {
    "fr": "Premier paragraphe.\n\nDeuxième paragraphe avec du **gras** et un [lien](https://example.com).\n\n- une liste\n- de choses",
    "en": "First paragraph.\n\nSecond paragraph with **bold** and a [link](https://example.com).\n\n- a list\n- of things"
  }
}
```

The body is simple Markdown: a blank line (`\n\n`) starts a new paragraph, and lines starting with `- ` make a list. `**bold**`, `*italic*`, `` `code` `` and `[text](https://...)` links work. HTML is not allowed and shows as plain text. Only the 3 newest posts are shown until the visitor clicks "show all".

Watch the commas: every entry except the last one needs a `,` after its closing `}`.

## Release a new modpack version

1. Export the pack from the Modrinth App (or Prism) as a `.mrpack`.
2. Upload it (for example as a GitHub release) and put the link in `modpack.downloadUrl`.
3. Update `modpack.version` and `modpack.released` in `config.js`.
4. Add an entry at the top of `data/changelog.json`. The entry whose version matches `config.js` gets the "current" badge.
5. Update the mod list (next section).

## Update the mod list

The mod list is generated from the pack's `modrinth.index.json`. You don't have to unzip anything: give the script the `.mrpack` file directly.

```sh
python tools/build_mods.py path/to/StanCraft-0.2.0.mrpack
```

It reads the mods in the pack and asks the Modrinth API for each one's name, one-line description and page. Then it writes `data/mods.json`. It also prints the pack's Minecraft and loader versions so you can check `config.js`.

The descriptions from Modrinth are in English. To add French ones, write a `"fr"` next to the `"en"` in `data/mods.json`:

```json
"description": {
  "en": "Food/hunger-related HUD improvements",
  "fr": "Affiche la saturation et la nourriture restante dans l'interface."
}
```

The script keeps the French descriptions you already wrote when you run it again (it matches mods by their Modrinth id). It also lists the mods that still have no French description.

Mods that aren't on Modrinth (files in the pack's `overrides`) aren't in the index and won't appear. Add them to `data/mods.json` by hand if you want them listed.

The current list is an example built from `tools/sample.modrinth.index.json` with `--placeholder`, which shows the "example list" note on the site. A normal run (without `--placeholder`) removes the note.

## Change the rules or the page text

- Rules: `data/rules.json`, one entry per rule, with a title and a text in each language.
- Everything else (buttons, headings, the join guide, the whitelist steps): `assets/js/i18n.js`. Each key exists in `fr` and `en`; change both.

## How the live status works

The visitor's browser asks a public status service about the server: [mcsrvstat.us](https://api.mcsrvstat.us) first, then [mcstatus.io](https://mcstatus.io) if the first one fails. The home server itself never serves the website. The status is checked when the page opens, then every 60 seconds while the tab is visible. Both services cache results for about a minute, so a change can take a minute or two to appear.

States: **online** (players, version, coloured message of the day, names if the server shares them), **offline** (the service reached nothing), **unknown** (neither service answered).

## Publishing (later)

Not done yet: there's no GitHub repo for this. When it's time, GitHub Pages can serve this folder as it is (Settings → Pages → deploy from branch, root folder). The empty `.nojekyll` file tells GitHub to serve the files without processing them.

Privacy notes:
- The site collects nothing: no forms, no analytics, no cookies. Only the language choice is saved in the visitor's own browser.
- The page has `<meta name="robots" content="noindex">` so search engines don't list it. The server address points to a home connection, so share the link through Discord rather than public pages.
- Don't put real names on the site. Player names in the status section are Minecraft usernames, as reported by the server.

## Made with AI assistance

This project was made with the help of an AI assistant (Claude, by Anthropic). The direction, choices and content are mine. Much of the code, the design research and this README were written with AI assistance.
