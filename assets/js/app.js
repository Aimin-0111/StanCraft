import config from "../../config.js";
import { STRINGS } from "./i18n.js";
import { fetchStatus, renderMotd, validAddress } from "./status.js";
import { createScene, MAX_LANTERNS } from "./scene.js";

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const params = new URLSearchParams(location.search);
const state = {
  lang: document.documentElement.lang === "en" ? "en" : "fr",
  status: { kind: "soon" },   // soon | checking | online | offline | unknown
  checkedAt: null,
  data: {},                   // news, mods, changelog (or an Error)
  query: "",
  allMods: false,
  allNews: false,
  done: readDone(),           // ticked steps, e.g. ["1", "2"]
  preview: null,
};
let scene = null;

// The address is a placeholder until the server opens. ?server=play.example.com checks another
// server's status instead, to test the live part.
let address = "", statusAddress = "";
function readAddress() {
  address = (config.server.address || "").trim();
  if (!validAddress(address) || /\.example(:\d+)?$/i.test(address)) address = "";
  const other = params.get("server");
  statusAddress = other && validAddress(other) ? other.trim() : address;
}

// --- small helpers ---------------------------------------------------------

// French puts a non-breaking space before : ; ! ? and inside « ».
function typo(s) {
  return state.lang === "fr" ? s.replace(/ ([:;!?»])/g, "\u00a0$1").replace(/« /g, "«\u00a0") : s;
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

// Tiny Markdown for news posts: paragraphs, "- " lists, **bold**, *italic*, `code`, [text](url).
// The text is escaped first, so a post can't inject HTML.
function markdown(src) {
  const inline = (s) => escapeHtml(s)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>")
    .replace(/\[([^\]]+)\]\(((?:https?:\/\/|#)[^)\s]+)\)/g, (_, text, url) =>
      `<a href="${url}"${url.startsWith("#") ? "" : ' target="_blank" rel="noopener"'}>${text}</a>`);
  return src.trim().split(/\n\s*\n/).map((block) => {
    const lines = block.split("\n");
    return lines.every((l) => /^\s*[-*] /.test(l))
      ? `<ul>${lines.map((l) => `<li>${inline(l.replace(/^\s*[-*] /, ""))}</li>`).join("")}</ul>`
      : `<p>${lines.map(inline).join("<br>")}</p>`;
  }).join("");
}

// --- text that only depends on the language and config ---------------------

function renderText() {
  document.documentElement.lang = state.lang;
  document.title = t("page.title");
  const vars = { channel: escapeHtml(config.discord.whitelistChannel || "#whitelist") };
  for (const node of $$("[data-i18n]")) {
    const key = node.dataset.i18n;
    if (key.endsWith("_html")) node.innerHTML = t(key, vars);   // our own strings from i18n.js only
    else node.textContent = t(key);
  }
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
  if (!statusAddress) { state.status = { kind: "soon" }; renderStatus(); return; }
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

function renderStatus() {
  const s = state.status, on = s.kind === "online";
  const count = on ? s.players?.online ?? 0 : 0;
  const names = on ? s.players?.list || [] : [];
  $(".status").dataset.state = s.kind;
  $(".top").classList.toggle("lit", on);

  const title = !on ? t(`status.${s.kind}`) : count > 1 ? t("status.online.n", { n: count }) : t(`status.online.${count}`);
  const heading = $("[data-status-title]");
  if (heading.textContent !== title) heading.textContent = title;      // announced only when it changes

  const lines = [];
  const say = (key, vars) => lines.push(el("p", { text: t(key, vars) }));
  if (s.kind === "soon") { say("status.soon.1"); say("status.soon.2"); }
  if (s.kind === "offline") { say("status.offline.1", { address: statusAddress || address }); say("status.offline.2"); }
  if (s.kind === "unknown") { say("status.unknown.1"); say("status.unknown.2"); }
  if (on) {
    if (names.length) {
      const shown = names.slice(0, 12).join(", "), more = count - Math.min(12, names.length);
      say("status.who", { names: more > 0 ? t("status.who.more", { names: shown, n: more }) : shown });
    } else if (!count) say("status.nobody");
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
  if (state.checkedAt) $("[data-checked]").textContent = t(s.source ? "status.source" : "status.checked", { time: formatTime(state.checkedAt), source: s.source });

  $("[data-hero-cta]").textContent = t(address ? "hero.join" : "hero.prepare");
  $("[data-caption]").textContent = t(s.kind === "soon" ? "scene.soon" : "scene.live");
  $("[data-scene]").setAttribute("aria-label", t(on ? "scene.alt.on" : s.kind === "soon" ? "scene.alt.soon" : "scene.alt.dark", { n: Math.min(count, MAX_LANTERNS) }));
  // Before opening, one window is lit: someone is inside getting things ready.
  scene?.set({ windows: on || s.kind === "soon" ? 1 : 0, fire: on ? 1 : 0, lanterns: count });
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
  const open = { 1: true, 2: true, 3: !!invite, 4: !!(config.modpack.name && safeUrl(config.modpack.downloadUrl)), 5: !!address };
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
  const url = safeUrl(p.downloadUrl), modrinth = safeUrl(p.modrinthUrl);
  const meta = [
    p.version && t("pack.version", { version: p.version }) + (p.released ? `, ${t("pack.released", { date: formatDay(p.released) })}` : ""),
    p.minecraft && `Minecraft ${p.minecraft}`,
    p.loader && `${p.loader} ${p.loaderVersion || ""}`.trim(),
  ].filter(Boolean).join(". ");
  box.replaceChildren(...[
    el("p", { class: "pack-name", text: pick(p.name) }),
    meta && el("p", { class: "pack-meta", text: `${meta}.` }),
    el("div", { class: "pack-actions" },
      url ? el("a", { class: "btn btn-main", href: url, text: t("pack.download") }) : el("p", { class: "quiet", text: t("pack.soon") }),
      modrinth && el("a", { href: modrinth, target: "_blank", rel: "noopener", text: t("pack.modrinth") })),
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
      el("p", { text: pick(m.description) }));
  }) : [el("li", { class: "quiet", text: t("mods.none", { q: state.query.trim() }) })]));
}

// --- news ------------------------------------------------------------------

function renderNews() {
  const news = state.data.news, box = $("[data-news]"), more = $("[data-news-more]");
  if (!news) return;
  if (news instanceof Error || !news.length) {
    box.replaceChildren(el("p", { class: "quiet", text: t(news instanceof Error ? "error.load" : "news.none") }));
    more.hidden = true;
    return;
  }
  const posts = newestFirst(news);
  box.replaceChildren(...(state.allNews ? posts : posts.slice(0, 3)).map((p) => {
    const body = el("div", { class: "prose" });
    body.innerHTML = markdown(pick(p.body));
    return el("article", { class: "post" }, el("h3", { text: pick(p.title) }), el("time", { datetime: p.date, text: formatDay(p.date) }), body);
  }));
  more.hidden = posts.length <= 3;
  more.textContent = state.allNews ? t("news.less") : t("news.more", { n: posts.length });
}

// --- start -----------------------------------------------------------------

function renderAll() {
  renderText();
  renderStatus();
  renderJoin();
  renderPack();
  renderNews();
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

async function start() {
  if (/^#[0-9a-f]{6}$/i.test(config.site?.accent || "")) document.documentElement.style.setProperty("--accent", config.site.accent);

  if (params.has("preview")) {
    const { applyPreview, previewBar } = await import("./preview.js");
    state.preview = applyPreview(params.get("preview"), params, config);
    if (state.preview.status) state.status = state.preview.status;
    document.body.append(previewBar(params.get("preview"), state.lang));
  }
  readAddress();
  if (statusAddress && !state.preview) state.status = { kind: "checking" };

  $(".lang").addEventListener("click", () => {
    state.lang = state.lang === "fr" ? "en" : "fr";
    try { localStorage.setItem("stancraft-lang", state.lang); } catch { /* private window */ }
    renderAll();
  });
  for (const b of $$("[data-copy]")) b.addEventListener("click", () => copyAddress(b));
  for (const s of $$(".step")) $("input", s).addEventListener("change", (e) => toggleStep(s.dataset.step, e.target.checked));
  $("[data-refresh]").addEventListener("click", refreshStatus);
  $("[data-news-more]").addEventListener("click", () => { state.allNews = !state.allNews; renderNews(); });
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

  for (const name of ["news", "mods", "changelog"]) {
    loadJson(name).then((data) => {
      state.data[name] = state.preview?.data[name] ?? data;
      if (name === "news") renderNews(); else renderPack();
    });
  }

  if (!statusAddress || state.preview) return;
  refreshStatus();
  const every = Math.max(30, Number(config.server.refreshSeconds) || 60) * 1000;
  setInterval(() => { if (!document.hidden) refreshStatus(); }, every);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && state.checkedAt && Date.now() - state.checkedAt > every) refreshStatus();
  });
}

start();
