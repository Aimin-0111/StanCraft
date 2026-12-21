// StanCraft settings. Change the values here; you don't need to touch the rest of the code.
// Text can be one string, or { fr: "...", en: "..." } for both languages.
// An empty string "" means "not ready yet": the site shows "coming soon" instead of a broken link.

export default {
  server: {
    // What players type in Minecraft. Add ":port" only if it isn't 25565, e.g. "name.duckdns.org:25566".
    // "stancraft.example" is a placeholder that never answers, so the site shows "offline".
    address: "stancraft.example",
    // Where the live status comes from: "mcsrvstat" or "mcstatus". The other one is used if the first fails.
    statusApi: "mcsrvstat",
    refreshSeconds: 60,
  },

  discord: {
    invite: "", // e.g. "https://discord.gg/abc123"
    whitelistChannel: "#whitelist",
  },

  modpack: {
    name: "StanCraft Pack",
    version: "0.1.0",
    minecraft: "1.21.1",
    loader: "NeoForge",
    loaderVersion: "21.1.77",
    released: "2026-12-21", // YYYY-MM-DD
    downloadUrl: "", // link to the .mrpack file, e.g. a GitHub release asset
    modrinthUrl: "", // optional: the pack's Modrinth page
  },

  site: {
    tagline: {
      fr: "Le serveur Minecraft moddé de la bande. Survie, exploration et projets à plusieurs.",
      en: "Our group's modded Minecraft server. Survival, exploring and building things together.",
    },
    accent: "#34d399", // main colour; pick a bright one, the button text is dark
  },
};
