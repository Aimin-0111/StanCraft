// Made-up data to see how the site looks in each state, before the real server exists.
// Loaded only when the address has ?preview=..., and the page then shows a bar saying so.
//   ?preview=soon | open | online | empty | offline | unknown | pack      (&players=5 with online)

import { readFeed } from "./history.js";

const STATES = ["soon", "open", "live", "closed", "silent", "online", "empty", "offline", "unknown", "pack"];

// A made-up status history: 21 days, a few backups, one crash, nights with the computer off.
function sampleFeed(kind, players) {
  const now = Math.floor(Date.now() / 1000), H = 3600, D = 86400;
  const midnight = Math.floor(new Date().setHours(0, 0, 0, 0) / 1000);
  const days = Array.from({ length: 21 }, (_, i) => {
    const at = new Date((midnight - (20 - i) * D + 12 * H) * 1000);
    const total = i === 20 ? now - midnight : D, outage = i === 9 ? 40 * 60 : i === 15 ? 5 * H : 0;
    const planned = Math.min(total - outage, i % 4 === 1 ? 9 * H : i % 7 === 3 ? 20 * H : 90);
    return { d: `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}-${String(at.getDate()).padStart(2, "0")}`, up: total - planned - outage, planned, outage, peak: i % 5 };
  });
  const past = (ago, long, cause) => ({ from: now - ago, to: now - ago + long, cause });
  const log = [past(10 * H, 80, "backup"), past(2 * D, 9 * H, "off"), past(5 * D, 5 * H, "internet"), past(6 * D, 170, "restart"),
    past(8 * D, 2 * D, "stopped"), past(11 * D, 40 * 60, "crash"), past(12 * D, 75, "backup"), past(13 * D, 26 * H, "power")];
  if (kind === "closed") log.unshift({ from: now - 60, to: null, cause: "backup" });
  return {
    v: 1, checked: now - (kind === "silent" ? 3 * H : 120), start: now - 20 * D, open: kind !== "closed", cause: kind === "closed" ? "backup" : null,
    since: kind === "closed" ? now - 60 : null, players, max: 10, backup: now - 10 * H, days, log,
  };
}

export function applyPreview(name, params, config) {
  const kind = STATES.includes(name) ? name : "online";
  // The real content, with a made-up status history.
  if (kind === "live" || kind === "closed" || kind === "silent") {
    config.server.address = "";
    config.server.open = true;
    return { status: null, data: {}, feed: readFeed(sampleFeed(kind, Math.max(0, Math.min(20, Number(params.get("players") ?? 2) || 0)))) };
  }
  // The real content of config.js, before and after the opening, with the address kept on Discord.
  if (kind === "soon" || kind === "open") {
    config.server.address = "";
    config.server.open = kind === "open";
    return { status: null, data: {} };
  }

  config.server.address = "exemple.stancraft.test";
  config.discord.invite = config.discord.invite || "#join";
  const count = kind === "empty" ? 0 : Math.max(0, Math.min(20, Number(params.get("players") ?? 2) || 0));
  const online = {
    kind: "online", source: "preview", version: "1.2.3",
    players: { online: count, max: 20, list: Array.from({ length: count }, (_, i) => `Joueur_${i + 1}`) },
    motd: ["§aStanCraft §7| §fmessage d'exemple"],
  };
  const status = { online, empty: online, pack: online, offline: { kind: "offline", source: "preview" }, unknown: { kind: "unknown" } }[kind];

  Object.assign(config.modpack, {
    name: "Modpack d'exemple", version: "1.1", minecraft: "1.2.3", loader: "Loader", loaderVersion: "",
    released: "2026-01-15", downloadUrl: "#pack", about: "", highlights: null,
  });
  const mod = (i) => ({
    name: `Mod d'exemple ${i}`, url: "", side: i % 7 === 0 ? "server" : i % 5 === 0 ? "client" : "both",
    description: { fr: "Une phrase qui dit ce que le mod change dans le jeu.", en: "One sentence saying what the mod changes in the game." },
  });
  return {
    status,
    data: {
      mods: { mods: Array.from({ length: 30 }, (_, i) => mod(i + 1)) },
      changelog: [
        { version: "1.1", date: "2026-01-15", changes: { fr: ["Exemple d'ajout.", "Exemple de correction."], en: ["Example addition.", "Example fix."] } },
        { version: "1.0", date: "2026-01-08", changes: { fr: ["Première version."], en: ["First version."] } },
      ],
    },
  };
}

export function previewBar(current, lang) {
  const bar = document.createElement("nav");
  bar.className = "preview-bar";
  bar.setAttribute("aria-label", lang === "en" ? "Preview" : "Aperçu");
  const text = document.createElement("span");
  const real = current === "soon" || current === "open";
  text.textContent = lang === "en" ? `Preview${real ? "" : " with made-up data"}` : `Aperçu${real ? "" : " avec des données inventées"}`;
  bar.append(text);
  for (const s of STATES) {
    const a = document.createElement("a");
    a.href = `?preview=${s}`;
    a.textContent = s;
    if (s === current) a.setAttribute("aria-current", "page");
    bar.append(a);
  }
  return bar;
}
