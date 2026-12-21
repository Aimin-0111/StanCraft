import config from "../../config.js";
import { STRINGS } from "./i18n.js";
import { fetchStatus, renderMotd, validAddress } from "./status.js";

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const state = {
  lang: document.documentElement.lang === "en" ? "en" : "fr",
  status: { kind: "checking" }, // checking | online | offline | unknown | noaddress
  checkedAt: null,
  data: {},                     // news, mods, changelog, rules (or Error)
  modsQuery: "",
  newsOpen: false,
};

// A status preview for testing: ?server=play.example.com shows another server's status.
const previewAddress = new URLSearchParams(location.search).get("server");
const address = (config.server.address || "").trim();
const statusAddress = previewAddress && validAddress(previewAddress) ? previewAddress.trim() : address;

// --- text helpers ---

function t(key, vars = {}) {
  const s = STRINGS[state.lang][key] ?? STRINGS.fr[key] ?? key;
  return s.replace(/\{(\w+)\}/g, (_, k) => (k in vars ? vars[k] : `{${k}}`));
}

// Content text: a string, or { fr, en }.
function pick(value) {
  if (value == null) return "";
  if (typeof value === "string") return value;
  return value[state.lang] || value.fr || value.en || "";
}

function locale() {
  return state.lang === "fr" ? "fr-CA" : "en-CA";
}

function parseDay(s) {
  const [y, m, d] = String(s).split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function formatDay(s) {
  return new Intl.DateTimeFormat(locale(), { dateStyle: "long" }).format(parseDay(s));
}

function relative(date) {
  const secs = Math.round((date - Date.now()) / 1000);
  const rtf = new Intl.RelativeTimeFormat(locale(), { numeric: "auto" });
  if (Math.abs(secs) < 60) return rtf.format(secs, "second");
  const mins = Math.round(secs / 60);
  if (Math.abs(mins) < 60) return rtf.format(mins, "minute");
  return rtf.format(Math.round(mins / 60), "hour");
}

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === "class") node.className = v;
    else if (k === "text") node.textContent = v;
    else node.setAttribute(k, v === true ? "" : v);
  }
  node.append(...children.filter((c) => c != null && c !== false));
  return node;
}

// Allows https links and relative paths (like downloads/pack.mrpack); refuses javascript: and other schemes.
function safeUrl(url) {
  const u = String(url || "").trim();
  if (!u) return null;
  return /^https?:\/\//i.test(u) || !/^[a-z][a-z0-9+.-]*:/i.test(u) ? u : null;
}

// Tiny Markdown for news posts: paragraphs, "- " lists, **bold**, *italic*, `code`, [text](url).
// The text is escaped first, so a post can't inject HTML.
function markdown(src) {
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const inline = (s) => esc(s)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>")
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, text, url) => {
      const ok = /^(https?:\/\/|#)/.test(url);
      if (!ok) return text;
      const ext = url.startsWith("http") ? ' target="_blank" rel="noopener"' : "";
      return `<a href="${url}"${ext}>${text}</a>`;
    });
  return src.trim().split(/\n\s*\n/).map((block) => {
    const lines = block.split("\n");
    if (lines.every((l) => /^\s*[-*] /.test(l))) {
      return "<ul>" + lines.map((l) => `<li>${inline(l.replace(/^\s*[-*] /, ""))}</li>`).join("") + "</ul>";
    }
    return `<p>${lines.map(inline).join("<br>")}</p>`;
  }).join("");
}

// --- static text ---

function applyStaticText() {
  document.documentElement.lang = state.lang;
  for (const node of $$("[data-i18n]")) {
    const key = node.dataset.i18n;
    if (key.endsWith("_html")) node.innerHTML = t(key); // our own strings from i18n.js only
    else node.textContent = t(key);
  }
  for (const node of $$("[data-i18n-attr]")) {
    for (const pair of node.dataset.i18nAttr.split(",")) {
      const [attr, key] = pair.split(":");
      node.setAttribute(attr, t(key));
    }
  }
  for (const node of $$("[data-config-text]")) {
    const value = node.dataset.configText.split(".").reduce((o, k) => o?.[k], config);
    node.textContent = pick(value);
  }
  for (const node of $$("[data-address]")) node.textContent = address || "—";
  $("[data-wl-channel]").innerHTML = t("wl.s2_html", { channel: escapeHtml(config.discord.whitelistChannel || "#whitelist") });
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

// --- status ---

async function refreshStatus() {
  if (!statusAddress || !validAddress(statusAddress)) {
    state.status = { kind: "noaddress" };
    renderStatus();
    return;
  }
  const button = $("[data-refresh]");
  button.disabled = true;
  try {
    const s = await fetchStatus(statusAddress, config.server.statusApi);
    state.status = { kind: s.online ? "online" : "offline", ...s };
  } catch {
    state.status = { kind: "unknown" };
  }
  state.checkedAt = new Date();
  renderStatus();
  setTimeout(() => { button.disabled = false; }, 5000);
}

function renderStatus() {
  const s = state.status;
  const box = $(".status");
  box.dataset.state = s.kind;
  const label = {
    checking: t("status.checking"), online: t("status.online"), offline: t("status.offline"),
    unknown: t("status.unknown"), noaddress: t("status.noaddress"),
  }[s.kind];
  $("[data-status-label]").textContent = label;

  const note = $("[data-status-note]");
  const noteKey = { offline: "status.offline.note", unknown: "status.unknown.note" }[s.kind];
  note.hidden = !noteKey;
  if (noteKey) note.textContent = t(noteKey);

  const online = s.kind === "online";
  const players = online && s.players ? s.players : null;
  $("[data-status-players]").textContent = players ? `${players.online} / ${players.max}` : online ? "?" : "–";
  $("[data-status-meter]").style.width = players && players.max ? `${Math.min(100, (players.online / players.max) * 100)}%` : "0%";
  $("[data-status-version]").textContent = online && s.version
    ? s.version
    : `${config.modpack.loader} ${config.modpack.minecraft}`.trim();

  const motd = $("[data-status-motd]");
  if (online && s.motd && s.motd.length) renderMotd(s.motd, motd);
  else motd.textContent = "–";

  const list = $("[data-status-list]");
  list.replaceChildren();
  if (!online) list.append(el("span", { class: "muted", text: "–" }));
  else if (players && players.online === 0) list.append(el("span", { class: "muted", text: t("status.nobody") }));
  else if (players && players.list && players.list.length) {
    for (const name of players.list) list.append(el("span", { class: "player mono", text: name }));
    const extra = players.online - players.list.length;
    if (extra > 0) list.append(el("span", { class: "muted mono", text: `+${extra}` }));
  } else list.append(el("span", { class: "muted", text: t("status.hidden") }));

  // header chip and terminal
  const chip = $(".chip");
  chip.dataset.chip = s.kind;
  $(".chip-text", chip).textContent = online && players
    ? `${players.online}/${players.max}`
    : { checking: t("status.chip.checking"), online: t("status.online").toLowerCase(), offline: t("status.chip.offline") }[s.kind] || "?";
  chip.title = label;

  const term = $("[data-term-status]");
  term.replaceChildren(...[
    el("span", { class: `term-dot term-${s.kind}`, text: "●" }), " ",
    el("span", { text: label.toLowerCase() }),
    players ? el("span", { class: "muted", text: ` · ${t("term.players", players)}` }) : null,
  ].filter(Boolean));
  $("[data-term-pack]").textContent = `# ${config.modpack.name} v${config.modpack.version} · ${config.modpack.loader} ${config.modpack.minecraft}`;

  renderUpdated();
  const source = s.source || (config.server.statusApi === "mcstatus" ? "mcstatus.io" : "mcsrvstat.us");
  const parts = [t("status.source", { source, seconds: config.server.refreshSeconds || 60 })];
  if (statusAddress !== address) parts.push(t("status.preview", { address: statusAddress }));
  $("[data-status-source]").textContent = parts.join(" ");
}

function renderUpdated() {
  $("[data-status-updated]").textContent = state.checkedAt ? t("status.updated", { when: relative(state.checkedAt) }) : "";
}

// --- copy address ---

async function copyAddress(button) {
  const label = $("span", button);
  let ok = false;
  try {
    await navigator.clipboard.writeText(address);
    ok = true;
  } catch {
    // Older browsers, or no permission: select the text so the visitor can copy it.
    const target = button.parentElement.querySelector("[data-address]");
    if (target) {
      const range = document.createRange();
      range.selectNodeContents(target);
      const sel = getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      try { ok = document.execCommand("copy"); } catch { ok = false; }
    }
  }
  label.textContent = ok ? t("copied") : t("copy.failed");
  button.classList.toggle("done", ok);
  if (ok) $("[data-announce]").textContent = t("copy.announce");
  clearTimeout(button._timer);
  button._timer = setTimeout(() => {
    label.textContent = t("copy");
    button.classList.remove("done");
    $("[data-announce]").textContent = "";
  }, 1800);
}

// --- modpack ---

function renderPack() {
  const p = config.modpack;
  const url = safeUrl(p.downloadUrl);
  const modrinth = safeUrl(p.modrinthUrl);
  const facts = el("dl", { class: "facts" },
    el("div", {}, el("dt", { text: t("pack.minecraft") }), el("dd", { class: "mono", text: p.minecraft })),
    el("div", {}, el("dt", { text: t("pack.loader") }), el("dd", { class: "mono", text: `${p.loader} ${p.loaderVersion || ""}`.trim() })),
    p.released ? el("div", {}, el("dt", { text: t("pack.released") }), el("dd", { text: formatDay(p.released) })) : null,
  );
  const download = url
    ? el("a", { class: "btn btn-primary btn-big", href: url, download: true }, `↓ ${t("pack.download")}`)
    : el("span", { class: "btn btn-big btn-disabled", "aria-disabled": "true", text: t("pack.soon") });
  $("[data-pack]").replaceChildren(
    el("p", { class: "stat-label", text: t("pack.current") }),
    el("h3", { class: "pack-name" }, p.name, " ", el("span", { class: "badge mono", text: `v${p.version}` })),
    facts,
    el("div", { class: "row" }, download,
      modrinth ? el("a", { class: "btn", href: modrinth, target: "_blank", rel: "noopener", text: `${t("pack.modrinth")} ↗` }) : null),
  );

  const box = $("[data-changelog]");
  const log = state.data.changelog;
  if (log instanceof Error) { box.replaceChildren(el("p", { class: "muted", text: t("error.load") })); return; }
  if (!log) return;
  const entries = [...log].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const entry = (e) => el("article", { class: "log-entry" },
    el("h4", {},
      el("span", { class: "mono", text: `v${e.version}` }),
      e.version === p.version ? el("span", { class: "badge badge-accent", text: t("pack.latest") }) : null,
      el("span", { class: "muted log-date", text: e.date ? formatDay(e.date) : "" })),
    el("ul", {}, ...(pick(e.changes) || []).map((c) => el("li", { text: c }))),
  );
  const [first, ...rest] = entries;
  box.replaceChildren(
    first ? entry(first) : null,
    rest.length ? el("details", {}, el("summary", { text: `${t("pack.older")} (${rest.length})` }), ...rest.map(entry)) : null,
  );
}

// --- mods ---

function fold(s) {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function renderMods() {
  const list = $("[data-mods]");
  const data = state.data.mods;
  if (data instanceof Error) { list.replaceChildren(el("li", { class: "muted", text: t("error.load") })); return; }
  if (!data) return;
  $("[data-mods-placeholder]").hidden = !data.placeholder;
  const mods = data.mods || [];
  const q = fold(state.modsQuery.trim());
  const shown = q
    ? mods.filter((m) => fold([m.name, m.description?.fr, m.description?.en, ...(m.categories || [])].join(" ")).includes(q))
    : mods;
  $("[data-mods-count]").textContent = q
    ? t("mods.count.filtered", { n: shown.length, total: mods.length })
    : t("mods.count", { n: mods.length });
  if (!shown.length) { list.replaceChildren(el("li", { class: "muted mods-empty", text: t("mods.none") })); return; }
  list.replaceChildren(...shown.map((m) => {
    const url = safeUrl(m.url);
    const name = url ? el("a", { href: url, target: "_blank", rel: "noopener", text: m.name }) : m.name;
    const side = m.side === "client" || m.side === "server"
      ? el("span", { class: "tag tag-side", title: t(`mods.side.${m.side}.title`), text: t(`mods.side.${m.side}`) })
      : null;
    return el("li", { class: "mod" },
      el("div", { class: "mod-head" }, el("h3", {}, name), side),
      el("p", { text: pick(m.description) }),
      m.categories?.length ? el("div", { class: "tags" }, ...m.categories.map((c) => el("span", { class: "tag mono", text: c }))) : null,
    );
  }));
}

// --- rules + discord ---

function renderRules() {
  const box = $("[data-rules]");
  const rules = state.data.rules;
  if (rules instanceof Error) box.replaceChildren(el("li", { class: "muted", text: t("error.load") }));
  else if (rules) {
    box.replaceChildren(...rules.map((r) => el("li", { class: "rule" },
      el("h3", { text: pick(r.title) }), el("p", { text: pick(r.text) }))));
  }
  const invite = safeUrl(config.discord.invite);
  $("[data-discord]").replaceChildren(invite
    ? el("a", { class: "btn btn-discord", href: invite, target: "_blank", rel: "noopener", text: `${t("wl.discord")} ↗` })
    : el("span", { class: "btn btn-disabled", "aria-disabled": "true", text: t("wl.discord.soon") }));
}

// --- news ---

function renderNews() {
  const box = $("[data-news]");
  const more = $("[data-news-more]");
  const news = state.data.news;
  if (news instanceof Error) { box.replaceChildren(el("p", { class: "muted", text: t("error.load") })); return; }
  if (!news) return;
  const posts = [...news].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const limit = 3;
  const shown = state.newsOpen ? posts : posts.slice(0, limit);
  box.replaceChildren(...shown.map((p) => {
    const body = el("div", { class: "post-body" });
    body.innerHTML = markdown(pick(p.body));
    return el("article", { class: "post card" },
      el("p", { class: "post-meta mono" },
        el("time", { datetime: p.date, text: formatDay(p.date) }),
        p.tag ? el("span", { class: "tag", text: pick(p.tag) }) : null),
      el("h3", { text: pick(p.title) }),
      body);
  }));
  more.hidden = posts.length <= limit;
  more.textContent = state.newsOpen ? t("news.less") : t("news.more", { n: posts.length });
}

// --- language ---

function renderAll() {
  applyStaticText();
  renderStatus();
  renderPack();
  renderMods();
  renderRules();
  renderNews();
}

function setLang(lang) {
  state.lang = lang;
  try { localStorage.setItem("stancraft-lang", lang); } catch { /* private mode */ }
  renderAll();
}

// --- start ---

async function loadJson(path) {
  try {
    const res = await fetch(path, { cache: "no-cache" });
    if (!res.ok) throw new Error(`${path}: ${res.status}`);
    return await res.json();
  } catch (err) {
    console.error(err);
    return err instanceof Error ? err : new Error(String(err));
  }
}

function start() {
  if (config.site?.accent) document.documentElement.style.setProperty("--accent", config.site.accent);

  $(".lang").addEventListener("click", () => setLang(state.lang === "fr" ? "en" : "fr"));
  for (const b of $$("[data-copy]")) b.addEventListener("click", () => copyAddress(b));
  $("[data-refresh]").addEventListener("click", refreshStatus);
  $("[data-mods-search]").addEventListener("input", (e) => { state.modsQuery = e.target.value; renderMods(); });
  $("[data-news-more]").addEventListener("click", () => { state.newsOpen = !state.newsOpen; renderNews(); });

  renderAll();

  const names = ["news", "mods", "changelog", "rules"];
  Promise.all(names.map((n) => loadJson(`data/${n}.json`))).then((results) => {
    names.forEach((n, i) => { state.data[n] = results[i]; });
    renderPack();
    renderMods();
    renderRules();
    renderNews();
  });

  refreshStatus();
  const every = Math.max(30, Number(config.server.refreshSeconds) || 60) * 1000;
  setInterval(() => { if (!document.hidden) refreshStatus(); }, every);
  setInterval(renderUpdated, 10000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && state.checkedAt && Date.now() - state.checkedAt > every) refreshStatus();
  });
}

// Lets you re-render from the browser console after changing config values while testing.
window.StanCraft = { config, state, renderAll, refreshStatus };

start();
