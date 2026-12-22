// Live server status from a public API, fetched by the visitor's browser.
// Both APIs are turned into the same shape:
//   { online, players: { online, max, list: [names] | null }, version, motd: [lines], source }

const ADDRESS = /^[a-z0-9.-]+(:\d{1,5})?$/i;

// Give up on a service that takes more than 8 seconds, so a slow connection still gets an answer.
const get = (url) => fetch(url, { signal: AbortSignal.timeout(8000) });

const APIS = {
  async mcsrvstat(address) {
    const res = await get(`https://api.mcsrvstat.us/3/${address}`);
    if (!res.ok) throw new Error(`mcsrvstat ${res.status}`);
    const d = await res.json();
    return {
      online: d.online === true,
      players: d.players ? {
        online: d.players.online ?? 0,
        max: d.players.max ?? 0,
        list: Array.isArray(d.players.list) ? d.players.list.map((p) => p.name) : null,
      } : null,
      version: d.version || null,
      motd: d.motd ? (d.motd.raw || d.motd.clean || []) : [],
      source: "mcsrvstat.us",
    };
  },

  async mcstatus(address) {
    const res = await get(`https://api.mcstatus.io/v2/status/java/${address}`);
    if (!res.ok) throw new Error(`mcstatus ${res.status}`);
    const d = await res.json();
    return {
      online: d.online === true,
      players: d.players ? {
        online: d.players.online ?? 0,
        max: d.players.max ?? 0,
        list: Array.isArray(d.players.list) && d.players.list.length ? d.players.list.map((p) => p.name_clean) : null,
      } : null,
      version: d.version ? d.version.name_clean : null,
      motd: d.motd && d.motd.raw ? d.motd.raw.split("\n") : [],
      source: "mcstatus.io",
    };
  },
};

export function validAddress(address) {
  return typeof address === "string" && ADDRESS.test(address.trim());
}

// Tries the preferred API, then the other one. Throws only if both fail.
export async function fetchStatus(address, preferred = "mcsrvstat") {
  const order = preferred === "mcstatus" ? ["mcstatus", "mcsrvstat"] : ["mcsrvstat", "mcstatus"];
  let lastError;
  for (const name of order) {
    try {
      return await APIS[name](address.trim());
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError;
}

// --- MOTD with Minecraft § formatting codes, built with DOM nodes (never innerHTML) ---

// The game's darkest colours are lightened here so they stay readable on the dark panel.
const COLORS = {
  0: "#7d8b99", 1: "#7b8cff", 2: "#3fc75a", 3: "#2fc0c0", 4: "#ff6b6b", 5: "#d873d8", 6: "#ffaa00", 7: "#b4bec8",
  8: "#8794a1", 9: "#8f9bff", a: "#55ff55", b: "#55ffff", c: "#ff5555", d: "#ff55ff", e: "#ffff55", f: "#ffffff",
};

export function renderMotd(lines, into) {
  into.replaceChildren();
  for (const line of lines) {
    const row = document.createElement("div");
    let style = {};
    let text = "";
    const flush = () => {
      if (!text) return;
      const span = document.createElement("span");
      span.textContent = text;
      if (style.color) span.style.color = style.color;
      if (style.bold) span.style.fontWeight = "700";
      if (style.italic) span.style.fontStyle = "italic";
      const deco = [style.underline && "underline", style.strike && "line-through"].filter(Boolean).join(" ");
      if (deco) span.style.textDecoration = deco;
      row.append(span);
      text = "";
    };
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch !== "§" || i + 1 >= line.length) { text += ch; continue; }
      const code = line[i + 1].toLowerCase();
      // Hex colour: §x§R§R§G§G§B§B
      if (code === "x" && /^(§[0-9a-f]){6}$/i.test(line.slice(i + 2, i + 14))) {
        flush();
        style = { color: `color-mix(in srgb, #${line.slice(i + 2, i + 14).replace(/§/g, "")} 75%, white)` };
        i += 13;
        continue;
      }
      flush();
      if (COLORS[code]) style = { color: COLORS[code] };
      else if (code === "l") style = { ...style, bold: true };
      else if (code === "o") style = { ...style, italic: true };
      else if (code === "n") style = { ...style, underline: true };
      else if (code === "m") style = { ...style, strike: true };
      else if (code === "r") style = {};
      i += 1;
    }
    flush();
    if (!row.childNodes.length) row.textContent = "\u00a0";
    into.append(row);
  }
}
