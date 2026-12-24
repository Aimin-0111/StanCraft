import config from "../../config.js";
import { STRINGS } from "./i18n.js";
import { fetchStatus, renderMotd, validAddress } from "./status.js";
import { fetchFeed, statusFromFeed, renderHistory } from "./history.js";
import { createScene, MAX_LANTERNS } from "./scene.js";

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const params = new URLSearchParams(location.search);
const state = {
  lang: document.documentElement.lang === "en" ? "en" : "fr",
  status: { kind: "soon" },   // without an address: soon | open. With one: checking | online | offline | unknown
  checkedAt: null,
  feed: null,                 // the status history, or an Error
  data: {},                   // mods, changelog (or an Error)
  query: "",
  allMods: false,
  done: readDone(),           // ticked steps, e.g. ["1", "2"]
  preview: null,
};
let scene = null;

// Without an address in config.js, the site says to ask for it on Discord. ?server=play.example.com checks
// another server's status, to test the live part (local copy only).
// In the same way, ?feed=file.json tries another status history.
let address = "", statusAddress = "", feedUrl = null;
function readAddress() {
  address = (config.server.address || "").trim();
  if (!validAddress(address) || /\.example(:\d+)?$/i.test(address)) address = "";
  const local = ["localhost", "127.0.0.1"].includes(location.hostname);
  const other = local ? params.get("server") : null;
  feedUrl = safeUrl((local && params.get("feed")) || config.server.statusFeed);
  statusAddress = other && validAddress(other) ? other.trim() : address;
}
const isOpen = () => !!address || config.server.open === true;   // can players join?

// --- small helpers ---------------------------------------------------------

// French puts a non-breaking space before : ; ! ? and inside « ».
function typo(s) {
  return state.lang === "fr" ? s.replace(/ ([:;!?»])/g, "\u00a0$1").replace(/« /g, "«\u00a0").replace(/(\d) (?=\d{3}(?!\d))/g, "$1\u00a0") : s.replace(/([ap]\.m\.)\./g, "$1");   // no second full stop after "a.m."
}
function t(key, vars = {}) {
  const s = STRINGS[state.lang][key] ?? STRINGS.fr[key] ?? key;
  return typo(s.replace(/\{(\w+)\}/g, (_, k) => (k in vars ? vars[k] : `{${k}}`)));
}
// Content text: a string, or { fr, en }.
function pick(value) {
  if (value == null) return "";
  if (typeof value === "string") return value;
  const v = value[state.lang] ?? value.fr ?? value.en ?? "";
  return typeof v === "string" ? typo(v) : v.map(typo);
}
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === "text") node.textContent = v;
    else node.setAttribute(k === "class" ? "class" : k, v === true ? "" : v);
  }
  node.append(...children.filter((c) => c != null && c !== false));
  return node;
}
const locale = () => (state.lang === "fr" ? "fr-CA" : "en-CA");
function formatDay(s) {
  const [y, m, d] = String(s).split("-").map(Number);
  return new Intl.DateTimeFormat(locale(), { dateStyle: "long" }).format(new Date(y, (m || 1) - 1, d || 1));
}
const formatTime = (date) => new Intl.DateTimeFormat(locale(), { timeStyle: "short" }).format(date);
const newestFirst = (list) => list.map((v, i) => [v, i]).sort((a, b) => String(b[0].date).localeCompare(String(a[0].date)) || a[1] - b[1]).map(([v]) => v);

// Allows https links and relative paths (like downloads/pack.mrpack); refuses javascript: and other schemes.
function safeUrl(url) {
  const u = String(url || "").trim();
  if (!u) return null;
  return /^https?:\/\//i.test(u) || !/^[a-z][a-z0-9+.-]*:/i.test(u) ? u : null;
}
const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// Tiny Markdown for the pack highlights: **bold**, *italic*, `code`, [text](url).
// The text is escaped first, so it can't inject HTML.
const inline = (s) => escapeHtml(s)
  .replace(/`([^`]+)`/g, "<code>$1</code>")
  .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
  .replace(/\*([^*]+)\*/g, "<em>$1</em>")
  .replace(/\[([^\]]+)\]\(((?:https?:\/\/|#)[^)\s]+)\)/g, (_, text, url) =>
    `<a href="${url}"${url.startsWith("#") ? "" : ' target="_blank" rel="noopener"'}>${text}</a>`);

// "in #minecraft on Discord", or "in the group" while no channel is set.
const ask = (channel) => (channel ? t("ask.channel", { channel }) : t("ask.group"));

// --- text that only depends on the language and config ---------------------

function renderText() {
  document.documentElement.lang = state.lang;
  document.title = t("page.title");
  const p = config.modpack;
  const values = { channel: config.discord.whitelistChannel, pack: pick(p.name), version: p.version, memory: p.memory || 6, mb: (p.memory || 6) * 1024, url: safeUrl(p.downloadUrl) || "#pack" };
  const vars = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, escapeHtml(v)]));
  values.ask = ask(values.channel);
  vars.ask = ask(vars.channel && `<code>${vars.channel}</code>`);
  for (const node of $$("[data-i18n]")) {
    const key = node.dataset.i18n;
    if (key.endsWith("_html")) node.innerHTML = t(key, vars);   // our own strings from i18n.js only
    else node.textContent = t(key, values);
  }
  $("[data-help-lead]").innerHTML = values.channel ? t("help.lead_html", vars) : t("help.lead.nochannel");
  // These two sections describe the chosen pack.
  for (const id of ["play", "help"]) $(`#${id}`).hidden = $(`.nav [href="#${id}"]`).hidden = !p.name;
  for (const node of $$("[data-i18n-attr]")) {
    const [attr, key] = node.dataset.i18nAttr.split(":");
    node.setAttribute(attr, t(key));
  }
  for (const node of $$("[data-config-text]")) {
    node.textContent = pick(node.dataset.configText.split(".").reduce((o, k) => o?.[k], config));
  }
  for (const node of $$("[data-address]")) node.textContent = address;
}

// --- status ----------------------------------------------------------------

async function refreshStatus() {
  if (state.preview) return;
  if (!statusAddress) return;
  const button = $("[data-refresh]");
  button.disabled = true;
  try {
    const s = await fetchStatus(statusAddress, config.server.statusApi);
    state.status = { ...s, kind: s.online ? "online" : "offline" };
  } catch {
    state.status = { kind: "unknown" };
  }
  state.checkedAt = new Date();
  renderStatus();
  setTimeout(() => { button.disabled = false; }, 4000);
}

async function refreshFeed() {
  try {
    state.feed = await fetchFeed(feedUrl);
  } catch (err) {
    console.warn(err);
    if (!state.feed) state.feed = err;            // keep the last good one, it says when it dates from
  }
  useFeed();
}

function useFeed() {
  const ok = state.feed && !(state.feed instanceof Error);
  if (!statusAddress && isOpen()) {
    state.status = ok ? statusFromFeed(state.feed) : { kind: "open" };
    state.checkedAt = ok ? new Date(state.feed.checked * 1000) : null;
    renderStatus();
  }
  showHistory();
}

function showHistory() {
  const ok = state.feed && !(state.feed instanceof Error), box = $("[data-history]");
  $("#history").hidden = !state.feed;
  for (const a of $$("[data-history-link]")) a.hidden = !ok;
  if (ok) renderHistory(box, state.feed, { t, el, locale });
  else if (state.feed) box.replaceChildren(el("p", { class: "quiet", text: t("history.error") }));
}

// "11:40", or "Dec 22, 22:56" when it isn't today.
const formatMoment = (date) => (date.toDateString() === new Date().toDateString() ? formatTime(date)
  : new Intl.DateTimeFormat(locale(), { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(date));

function renderStatus() {
  const s = state.status, on = s.kind === "online", lit = on || s.kind === "open";
  const count = on ? s.players?.online ?? 0 : 0;
  const names = on ? s.players?.list || [] : [];
  $(".status").dataset.state = s.kind;
  $(".status").dataset.light = s.light || { online: "good", open: "good", soon: "plan", offline: "alarm" }[s.kind] || "none";
  $(".top").classList.toggle("lit", lit);

  const title = !on ? t(`status.${s.kind}`) : count > 1 ? t("status.online.n", { n: count }) : t(`status.online.${count}`);
  const heading = $("[data-status-title]");
  if (heading.textContent !== title) heading.textContent = title;      // announced only when it changes

  const lines = [];
  const say = (key, vars) => lines.push(el("p", { text: t(key, vars) }));
  const where = { ask: ask(config.discord.whitelistChannel) };
  if (s.kind === "soon") { say("status.soon.1"); say("status.soon.2", where); }
  if (s.kind === "open") { say("status.open.1", where); say("status.open.2"); }
  if (s.kind === "offline" && s.feed) {
    if (s.cause) say("status.why", { cause: t(`cause.${s.cause}`), time: formatMoment(new Date((s.since || state.feed.checked) * 1000)) });
    say("status.offline.2");
  } else if (s.kind === "offline") { say("status.offline.1", { address: statusAddress || address }); say("status.offline.2"); }
  if (s.kind === "unknown") { say("status.unknown.1"); say("status.unknown.2"); }
  if (on) {
    if (names.length) {
      const shown = names.slice(0, 12).join(", "), more = count - Math.min(12, names.length);
      say("status.who", { names: more > 0 ? t("status.who.more", { names: shown, n: more }) : shown });
    } else if (!count) say("status.nobody");
    if (s.feed && !address) say("status.open.1", where);
    if (s.version) say("status.version", { version: s.version });
    if (s.motd?.some((l) => l.trim())) {
      const motd = el("span");
      renderMotd(s.motd, motd);
      lines.push(el("p", {}, t("status.motd"), motd));
    }
  }
  $("[data-status-log]").replaceChildren(...lines);

  $("[data-address-row]").hidden = !address;
  $("[data-checked-row]").hidden = !state.checkedAt;
  $("[data-refresh]").hidden = !statusAddress && !state.preview?.status;
  if (state.checkedAt) $("[data-checked]").textContent = t(s.source ? "status.source" : "status.checked", { time: formatMoment(state.checkedAt), source: s.source });

  $("[data-hero-cta]").textContent = t(isOpen() ? "hero.join" : "hero.prepare");
  $("[data-caption]").textContent = t(s.kind === "soon" || s.kind === "open" ? `scene.${s.kind}` : "scene.live");
  $("[data-scene]").setAttribute("aria-label", t(on ? "scene.alt.on" : s.kind === "soon" || s.kind === "open" ? `scene.alt.${s.kind}` : "scene.alt.dark", { n: Math.min(count, MAX_LANTERNS) }));
  // Before opening, one window is lit: someone is inside getting things ready.
  scene?.set({ windows: lit || s.kind === "soon" ? 1 : 0, fire: lit ? 1 : 0, lanterns: count });
}

// --- copy the address ------------------------------------------------------

async function copyAddress(button) {
  let ok = false;
  try {
    await navigator.clipboard.writeText(address);
    ok = true;
  } catch {
    // Older browsers, or no permission: select the text so the visitor can copy it.
    const range = document.createRange();
    range.selectNodeContents($("[data-address]", button.parentElement));
    const sel = getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    try { ok = document.execCommand("copy"); } catch { /* stays false */ }
  }
  const label = $("span", button);
  label.textContent = t(ok ? "copied" : "copy.failed");
  button.classList.toggle("done", ok);
  $("[data-announce]").textContent = label.textContent;
  clearTimeout(button.timer);
  button.timer = setTimeout(() => {
    label.textContent = t("copy");
    button.classList.remove("done");
    $("[data-announce]").textContent = "";
  }, 2200);
}

// --- how to join -----------------------------------------------------------

function readDone() {
  try { return JSON.parse(localStorage.getItem("stancraft-steps")) || []; } catch { return []; }
}

function renderJoin() {
  const invite = safeUrl(config.discord.invite);
  const open = { 1: true, 2: true, 3: !!config.discord.whitelistChannel, 4: !!(config.modpack.name && safeUrl(config.modpack.downloadUrl)), 5: isOpen() };
  for (const part of $$("[data-address-part]")) part.hidden = (part.dataset.addressPart === "public") !== !!address;
  $("[data-discord-row]").hidden = !invite;
  if (invite) $("[data-discord]").href = invite;
  const steps = $$(".step");
  for (const step of steps) {
    const n = step.dataset.step, box = $("input", step);
    step.classList.toggle("waiting", !open[n]);
    box.disabled = !open[n];
    box.checked = open[n] && state.done.includes(n);
    for (const part of $$("[data-when]", step)) part.hidden = (part.dataset.when === "open") !== open[n];
  }
  const ready = steps.filter((s) => open[s.dataset.step]).length;
  $("[data-join-lead]").textContent = t(ready === steps.length ? "join.lead.all" : "join.lead.part", { n: ready, total: steps.length });
  const all = steps.every((s) => $("input", s).checked);
  $("[data-join-progress]").textContent = t(all ? "join.progress.all" : "join.progress");
}

function toggleStep(n, checked) {
  state.done = state.done.filter((x) => x !== n).concat(checked ? n : []);
  try { localStorage.setItem("stancraft-steps", JSON.stringify(state.done)); } catch { /* private window */ }
  renderJoin();
}

// --- modpack and mods ------------------------------------------------------

function renderPack() {
  const p = config.modpack, box = $("[data-pack]");
  if (!p.name) {
    box.replaceChildren(
      el("p", { class: "big", text: t("pack.none") }),
      el("p", { text: t("pack.none.1") }),
      el("p", { class: "quiet", text: t("pack.none.2") }));
    return;
  }
  const url = safeUrl(p.downloadUrl), highlights = [pick(p.highlights)].flat().filter(Boolean);
  const meta = [
    p.version && t("pack.version", { version: p.version }) + (p.released ? `, ${t("pack.released", { date: formatDay(p.released) })}` : ""),
    p.minecraft && `Minecraft ${p.minecraft}`,
    p.loader && `${p.loader} ${p.loaderVersion || ""}`.trim(),
  ].filter(Boolean).join(". ");
  box.replaceChildren(...[
    el("p", { class: "pack-name", text: pick(p.name) }),
    meta && el("p", { class: "pack-meta", text: `${meta}.` }),
    p.about && el("p", { text: pick(p.about) }),
    highlights.length ? el("ul", { class: "highlights" }, ...highlights.map((h) => {
      const li = el("li");
      li.innerHTML = inline(h);
      return li;
    })) : null,
    el("div", { class: "pack-actions" },
      url ? el("a", { class: "btn btn-main", href: url, target: "_blank", rel: "noopener", text: t("pack.download", { version: p.version }) }) : el("p", { class: "quiet", text: t("pack.soon") }),
      url && el("a", { href: "#join", text: t("pack.how") })),
    url && el("p", { class: "quiet", text: t("pack.same") }),
    ...changelog(), ...modList(),
  ].filter(Boolean));
  if (state.data.mods?.mods?.length) showMods();
}

function changelog() {
  const log = state.data.changelog;
  if (log instanceof Error) return [el("p", { class: "quiet", text: t("error.load") })];
  if (!log?.length) return [];
  const [first, ...rest] = newestFirst(log).map((e) => el("div", { class: "release" },
    el("h4", {}, e.version, e.date ? el("span", { text: formatDay(e.date) }) : null),
    el("ul", {}, ...[pick(e.changes)].flat().map((c) => el("li", { text: c })))));
  return [el("h3", { class: "sub", text: t("pack.changelog") }), first,
    rest.length ? el("details", {}, el("summary", { text: t("pack.older") }), ...rest) : null];
}

function modList() {
  const data = state.data.mods;
  if (data instanceof Error) return [el("p", { class: "quiet", text: t("error.load") })];
  if (!data?.mods?.length) return [];
  const input = el("input", { type: "search", placeholder: t("mods.search"), "aria-label": t("mods.search"), autocomplete: "off", spellcheck: "false" });
  input.value = state.query;
  input.addEventListener("input", () => { state.query = input.value; showMods(); });
  const more = el("button", { class: "link", type: "button", "data-mods-all": true, text: t("mods.all", { n: data.mods.length }) });
  more.addEventListener("click", () => { state.allMods = true; showMods(); $(`.mods li:nth-child(13)`)?.focus(); });
  return [el("h3", { class: "sub", text: t("mods.title") }),
    t("mods.note") ? el("p", { class: "quiet mods-note", text: t("mods.note") }) : null,
    el("div", { class: "search" }, input, el("span", { "data-mods-count": true, "aria-live": "polite" })),
    el("ul", { class: "mods" }), more];
}

const fold = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

function showMods() {
  const mods = state.data.mods.mods, q = fold(state.query.trim());
  const found = q ? mods.filter((m) => fold([m.name, m.description?.fr, m.description?.en, ...(m.categories || [])].join(" ")).includes(q)) : mods;
  const shown = q || state.allMods ? found : found.slice(0, 12);
  $("[data-mods-count]").textContent = q ? t("mods.count.filtered", { n: found.length, total: mods.length }) : t("mods.count", { n: mods.length });
  $("[data-mods-all]").hidden = shown.length === found.length;
  $(".mods").replaceChildren(...(found.length ? shown.map((m) => {
    const url = safeUrl(m.url);
    return el("li", { tabindex: "-1" },
      el("h4", {}, url ? el("a", { href: url, target: "_blank", rel: "noopener", text: m.name }) : m.name,
        m.side === "client" || m.side === "server" ? el("small", { text: t(`mods.side.${m.side}`) }) : null),
      el("p", { lang: m.description?.[state.lang] ? null : "en", text: pick(m.description) }));
  }) : [el("li", { class: "quiet", text: t("mods.none", { q: state.query.trim() }) })]));
}

// --- start -----------------------------------------------------------------

function renderAll() {
  renderText();
  renderStatus();
  renderJoin();
  renderPack();
  showHistory();
}

async function loadJson(name) {
  try {
    const res = await fetch(`data/${name}.json`, { cache: "no-cache" });
    if (!res.ok) throw new Error(`data/${name}.json: ${res.status}`);
    return await res.json();
  } catch (err) {
    console.error(err);
    return err instanceof Error ? err : new Error(String(err));
  }
}

const useFeedIfAny = () => { if (state.feed) useFeed(); };

async function start() {
  if (/^#[0-9a-f]{6}$/i.test(config.site?.accent || "")) document.documentElement.style.setProperty("--accent", config.site.accent);

  if (params.has("preview")) {
    const { applyPreview, previewBar } = await import("./preview.js");
    state.preview = applyPreview(params.get("preview"), params, config);
    if (state.preview.status) state.status = state.preview.status;
    if (state.preview.feed) state.feed = state.preview.feed;
    document.body.append(previewBar(params.get("preview"), state.lang));
  }
  readAddress();
  if (!state.preview?.status) state.status = { kind: statusAddress ? "checking" : isOpen() ? "open" : "soon" };

  $(".lang").addEventListener("click", () => {
    state.lang = state.lang === "fr" ? "en" : "fr";
    try { localStorage.setItem("stancraft-lang", state.lang); } catch { /* private window */ }
    renderAll();
  });
  for (const b of $$("[data-copy]")) b.addEventListener("click", () => copyAddress(b));
  for (const s of $$(".step")) $("input", s).addEventListener("change", (e) => toggleStep(s.dataset.step, e.target.checked));
  $("[data-refresh]").addEventListener("click", refreshStatus);
  const stick = () => $(".top").classList.toggle("stuck", scrollY > 40);
  addEventListener("scroll", stick, { passive: true });
  stick();

  // On phones the camp sits between the intro and the status panel, and the scene ends behind the panel.
  const panel = $(".status"), hero = $(".hero"), narrow = matchMedia("(max-width: 859px)");
  const campY = () => (narrow.matches ? panel.offsetTop - 92 : 0);
  const fit = () => hero.style.setProperty("--scene-h", narrow.matches ? `${panel.offsetTop + 56}px` : "100%");
  new ResizeObserver(fit).observe($(".intro"));
  fit();
  try { scene = createScene($("[data-scene]"), { accent: config.site?.accent, campY }); } catch (err) { console.error(err); }   // the page works without it
  renderAll();
  document.documentElement.classList.remove("swap");

  for (const name of ["mods", "changelog"]) {
    loadJson(name).then((data) => {
      state.data[name] = state.preview?.data[name] ?? data;
      renderPack();
    });
  }

  if (state.preview) return useFeedIfAny();
  const every = Math.max(30, Number(config.server.refreshSeconds) || 60) * 1000;
  let lastLook = 0;
  const look = () => {
    if (document.hidden || Date.now() - lastLook < every - 1000) return;
    lastLook = Date.now();
    if (statusAddress) refreshStatus();
    if (feedUrl) refreshFeed();
  };
  look();
  setInterval(look, every);
  document.addEventListener("visibilitychange", look);
}

start();
