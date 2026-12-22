// StanCraft settings. Change the values here; you don't need to touch the rest of the code.
// Text can be one string, or { fr: "...", en: "..." } for both languages.
// An empty string "" means "not decided yet": the site says so instead of showing a broken link.

export default {
  server: {
    // What players type in Minecraft. Add ":port" only if it isn't 25565, e.g. "name.duckdns.org:25566".
    // While this ends in ".example" (or is empty), the site says the server is being prepared
    // and doesn't check any status.
    address: "stancraft.example",
    // Where the live status comes from: "mcsrvstat" or "mcstatus". The other one is used if the first fails.
    statusApi: "mcsrvstat",
    refreshSeconds: 60,
  },

  discord: {
    invite: "", // e.g. "https://discord.gg/abc123"
    whitelistChannel: "#whitelist",
  },

  // Leave name empty until a modpack is chosen. Once it has a name, the site shows the pack,
  // its changelog (data/changelog.json) and its mods (data/mods.json).
  modpack: {
    name: "",
    version: "",
    minecraft: "",
    loader: "", // e.g. "NeoForge"
    loaderVersion: "",
    released: "", // YYYY-MM-DD
    downloadUrl: "", // link to the .mrpack file, e.g. a GitHub release asset
    modrinthUrl: "", // optional: the pack's Modrinth page
  },

  site: {
    tagline: {
      fr: "Notre serveur Minecraft moddé. On construit, on explore et on joue ensemble, même quand on n'est que deux.",
      en: "Our modded Minecraft server. We build, explore and play together, even when it's just two of us.",
    },
    accent: "#34d399", // buttons, links and the aurora; pick a bright one, the button text is dark
  },
};
