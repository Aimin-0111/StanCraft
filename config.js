// StanCraft settings. Change the values here; you don't need to touch the rest of the code.
// Text can be one string, or { fr: "...", en: "..." } for both languages.
// An empty string "" means "not decided yet": the site says so instead of showing a broken link.

export default {
  server: {
    // On opening day, change false to true: the fire lights up and step 5 opens.
    open: true,
    // Stays empty: players get the address on Discord, because it leads to a home connection.
    // If an address is written here, everyone can see it: the site shows it with a copy button and checks
    // the live status. Add ":port" only if it isn't 25565.
    address: "",
    // The status history, published by the server's computer without the address or any player name (see the README).
    // Empty = no history: the site only says what "open" says.
    statusFeed: "https://raw.githubusercontent.com/Aimin-0111/stancraft-status/main/status.json",
    // Used only with an address. Where the live status comes from: "mcsrvstat" or "mcstatus". The other one is used if the first fails.
    statusApi: "mcsrvstat",
    refreshSeconds: 60,
  },

  discord: {
    invite: "", // optional, e.g. "https://discord.gg/abc123". Anyone who sees the site could use it.
    whitelistChannel: "#minecraft", // where players write their Java username (empty = step 3 stays closed)
  },

  // Everyone needs exactly the server's version. Empty name = "not chosen yet".
  // The mods are in data/mods.json, what we change on the server in data/changelog.json.
  modpack: {
    name: "All the Mods 10 Lite",
    version: "1.1.0",
    minecraft: "1.21.1",
    loader: "NeoForge",
    loaderVersion: "21.1.247",
    released: "2026-08-12", // YYYY-MM-DD
    // The page of that exact version (its "Install Via App" button opens the CurseForge app).
    downloadUrl: "https://www.curseforge.com/minecraft/modpacks/all-the-mods-10-lite/files/8632969",
    memory: 6, // GB to give the game
    about: {
      fr: "La version légère d'un très gros pack, avec des quêtes pour savoir par où commencer.",
      en: "The light version of a very big pack, with quests that show you where to start.",
    },
    highlights: {
      fr: [
        "**Machines et énergie :** Mekanism, Powah, Industrial Foregoing, XyCraft",
        "**Stockage :** Applied Energistics 2, Functional Storage, Sophisticated Backpacks",
        "**Magie :** Iron's Spells, Occultism, Malum, Apotheosis",
        "**Cuisine et ferme :** Farmer's Delight, Croptopia, Cooking for Blockheads",
        "**Exploration :** Waystones, Repurposed Structures, Artifacts, Relics",
      ],
      en: [
        "**Machines and power:** Mekanism, Powah, Industrial Foregoing, XyCraft",
        "**Storage:** Applied Energistics 2, Functional Storage, Sophisticated Backpacks",
        "**Magic:** Iron's Spells, Occultism, Malum, Apotheosis",
        "**Cooking and farming:** Farmer's Delight, Croptopia, Cooking for Blockheads",
        "**Exploration:** Waystones, Repurposed Structures, Artifacts, Relics",
      ],
    },
  },

  site: {
    tagline: {
      fr: "Notre serveur Minecraft moddé. On construit, on explore et on joue ensemble, même quand on n'est que deux.",
      en: "Our modded Minecraft server. We build, explore and play together, even when it's just two of us.",
    },
    accent: "#34d399", // buttons, links and the aurora; pick a bright one, the button text is dark
  },
};
