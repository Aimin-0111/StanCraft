// The status feed: a small file that the server's computer publishes every 5 minutes or so, with no address and
// no player names. It says if the server is open, how each day went, and why it was closed.
// Everything is checked here first, and causes are codes, so the file can't put its own text on the page.

const DAY = 86400, SILENT_AFTER = 20 * 60;      // no news for 20 minutes = the computer is off or cut off
const PLANNED = ["backup", "stopped", "restart", "off"];
const OUTAGE = ["crash", "frozen", "internet", "address", "power"];
export const SHOWN_DAYS = 30;

const seconds = (v) => (Number.isFinite(v) && v >= 0 ? v : 0);
const known = (cause) => PLANNED.includes(cause) || OUTAGE.includes(cause);

export async function fetchFeed(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(8000), cache: "no-cache" });
  if (!res.ok) throw new Error(`status feed: ${res.status}`);
  return readFeed(await res.json());
}

export function readFeed(d) {
  if (d?.v !== 1 || !Number.isFinite(d.checked)) throw new Error("status feed: unknown format");
  return {
    checked: d.checked,
    start: seconds(d.start) || d.checked,
    open: d.open === true,
    cause: known(d.cause) ? d.cause : null,
    since: seconds(d.since) || null,
    players: Math.min(999, Math.floor(seconds(d.players))),
    max: Math.floor(seconds(d.max)),
    backup: seconds(d.backup) || null,
    days: (Array.isArray(d.days) ? d.days : []).filter((x) => /^\d{4}-\d\d-\d\d$/.test(x?.d))
      .map((x) => ({ d: x.d, up: seconds(x.up), planned: seconds(x.planned), outage: seconds(x.outage), peak: Math.floor(seconds(x.peak)) })),
    log: (Array.isArray(d.log) ? d.log : []).filter((x) => known(x?.cause) && Number.isFinite(x.from))
      .map((x) => ({ from: x.from, to: Number.isFinite(x.to) ? x.to : null, cause: x.cause, planned: PLANNED.includes(x.cause) })),
  };
}

export const isSilent = (feed, now = Date.now() / 1000) => now - feed.checked > SILENT_AFTER;

// The same shape as the other status sources, for the panel at the top.
export function statusFromFeed(feed) {
  if (isSilent(feed)) return { kind: "offline", feed: true, light: "none", cause: "silent", since: feed.checked };
  if (!feed.open) return { kind: "offline", feed: true, light: PLANNED.includes(feed.cause) ? "plan" : "alarm", cause: feed.cause, since: feed.since };
  return { kind: "online", feed: true, players: { online: feed.players, max: feed.max, list: null }, version: null, motd: [] };
}

// --- the section at the bottom of the page ----------------------------------

export function renderHistory(box, feed, { t, el, locale }) {
  const now = Date.now() / 1000, silent = isSilent(feed, now);
  const date = (s, options) => new Intl.DateTimeFormat(locale(), options).format(new Date(s * 1000));
  const clock = (s) => date(s, { timeStyle: "short" });
  const day = (s) => date(s, { day: "numeric", month: "short" });
  const sameDay = (a, b) => new Date(a * 1000).toDateString() === new Date(b * 1000).toDateString();
  const time = (s) => {
    const m = Math.round(s / 60), h = Math.floor(m / 60), d = Math.floor(h / 24);
    if (m < 1) return t("history.under");
    if (h < 1) return t("history.min", { m });
    if (d < 2) return m % 60 ? t("history.hmin", { h, m: String(m % 60).padStart(2, "0") }) : t("history.h", { h });
    return t("history.days", { d });
  };

  // One bar per day. Green is the share of the day the server was open, yellow the planned stops, red the outages.
  const byDay = new Map(feed.days.map((x) => [x.d, x]));
  const list = Array.from({ length: SHOWN_DAYS }, (_, i) => {
    const at = new Date();
    at.setHours(12, 0, 0, 0);
    at.setDate(at.getDate() - (SHOWN_DAYS - 1 - i));
    const key = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}-${String(at.getDate()).padStart(2, "0")}`;
    return { at: at / 1000, ...byDay.get(key) };
  });
  const bars = list.map((x) => {
    const total = x.up + x.planned + x.outage;
    if (!total) return el("i", { class: "none" });
    const up = (x.up / total) * 100, bad = x.outage ? Math.max(8, (x.outage / total) * 100) : 0;
    return el("i", { style: `--up:${Math.min(up, 100 - bad).toFixed(1)}%;--bad:${bad.toFixed(1)}%` });
  });
  const detail = el("p", { class: "day", "aria-live": "polite" });
  const chart = el("div", { class: "bars", tabindex: "0", role: "group", "aria-label": t("history.chart", { n: SHOWN_DAYS }) }, ...bars);
  let chosen = SHOWN_DAYS - 1;
  const choose = (i) => {
    chosen = Math.max(0, Math.min(SHOWN_DAYS - 1, i));
    bars.forEach((b, k) => b.classList.toggle("on", k === chosen));
    const x = list[chosen], parts = [];
    if (x.up + x.planned + x.outage) {
      parts.push(t("history.day.up", { time: time(x.up) }));
      if (x.planned >= 60) parts.push(t("history.day.planned", { time: time(x.planned) }));
      parts.push(x.outage ? t("history.day.outage", { time: time(x.outage) }) : t("history.day.fine"));
      if (x.peak) parts.push(t(x.peak > 1 ? "history.day.peak.n" : "history.day.peak.1", { n: x.peak }));
    } else parts.push(t("history.day.none"));
    const name = chosen === SHOWN_DAYS - 1 ? t("history.today") : date(x.at, { day: "numeric", month: "long" });
    detail.replaceChildren(el("strong", { text: t("history.day", { day: name }) }), ` ${parts.join(", ")}.`);
  };
  const at = (e) => {
    const r = chart.getBoundingClientRect();
    choose(Math.floor(((e.clientX - r.left) / r.width) * SHOWN_DAYS));
  };
  chart.addEventListener("pointermove", at);
  chart.addEventListener("pointerdown", at);
  chart.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") choose(SHOWN_DAYS - 1); });
  chart.addEventListener("keydown", (e) => {
    const go = { ArrowLeft: chosen - 1, ArrowRight: chosen + 1, Home: 0, End: SHOWN_DAYS - 1 }[e.key];
    if (go == null) return;
    e.preventDefault();
    choose(go);
  });
  choose(chosen);

  // Planned stops (backups, computer off) don't count against the server.
  const up = list.reduce((n, x) => n + (x.up || 0), 0), bad = list.reduce((n, x) => n + (x.outage || 0), 0);
  const share = up + bad ? Math.floor((up / (up + bad)) * 1000) / 10 : null;
  const percent = share == null ? "" : new Intl.NumberFormat(locale(), { maximumFractionDigits: 1 }).format(share);

  const word = silent ? "silent" : feed.open ? "open" : PLANNED.includes(feed.cause) ? "planned" : "outage";
  const entry = (x) => {
    const end = x.to ?? null;
    const when = `${day(x.from)}, ${clock(x.from)}` + (end == null ? "" : ` – ${sameDay(x.from, end) ? "" : `${day(end)}, `}${clock(end)}`);
    const tag = end == null ? "now" : x.planned ? "planned" : "outage";
    return el("li", { class: x.planned ? "" : "bad" },
      el("span", { class: "what" }, el("strong", { text: t(`cause.${x.cause}`) }), " ", el("small", { text: t(`history.tag.${tag}`) })),
      el("span", { class: "when", text: end == null ? when : `${when} (${time(end - x.from)})` }));
  };
  const log = silent ? [{ from: feed.checked, to: null, cause: "silent", planned: true }, ...feed.log.filter((x) => x.to != null)] : feed.log;
  const recent = log.slice(0, 6), older = log.slice(6);

  box.replaceChildren(...[
    el("div", { class: "now", "data-now": word },
      el("strong", { text: t("history.name") }), el("span", { text: t(`history.now.${word}`) })),
    chart,
    el("div", { class: "scale" }, el("span", { text: t("history.ago", { n: SHOWN_DAYS }) }), el("span", { text: t("history.today") })),
    el("div", { class: "legend" }, ...[["good", "open"], ["plan", "planned"], ["alarm", "outage"]].map(([light, key]) =>
      el("span", { style: `--light:var(--${light})`, text: t(`history.legend.${key}`) }))),
    detail,
    percent && el("p", { class: "quiet", text: t("history.share", { percent }) }),
    feed.backup && el("p", { class: "quiet", text: t("history.backup", { date: date(feed.backup, { day: "numeric", month: "long" }), time: clock(feed.backup) }) }),
    el("h3", { class: "sub", text: t("history.log") }),
    recent.length ? el("ul", { class: "events" }, ...recent.map(entry))
      : el("p", { class: "quiet", text: t("history.empty", { date: date(feed.start, { dateStyle: "long" }) }) }),
    older.length ? el("details", {}, el("summary", { text: t("history.older", { n: older.length }) }), el("ul", { class: "events" }, ...older.map(entry))) : null,
  ].filter(Boolean));
}
