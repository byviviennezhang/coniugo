import {
  verbs,
  verbById,
  tenses,
  people,
  defaultSettings,
  makeCards,
  answersFor,
  checkAnswer,
} from "./data.mjs";
import {
  reviewCard,
  nextQueue,
} from "./scheduler.mjs";
import { newVerbLimits, normalizeSettings, validSettings, automaticPlan, newStudySession, refreshStudySession, continueStudySession, newPracticeSession, answerPractice } from "./study.mjs";
import { cardCue, personLabel, displayAnswer } from "./presentation.mjs";
import { rotationMemory, rememberCard } from "./rotation.mjs";
import { createBrowserVoice } from "./browser-voice.mjs";
import { createVoicePlayer } from "./voice-player.mjs";
import { levels, settingsForLevel } from "./levels.mjs";
import { APPEARANCE_KEY, readAppearance, applyAppearance } from "./appearance.mjs";
const KEY = "italoverse.verb.v1";
const app = document.querySelector("#app"),
  modal = document.querySelector("#modal");
const escape = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const icons = {
  study: '<path d="m9 5 10 7-10 7V5Z"/>',
  verbs:
    '<path d="M4 5h6a3 3 0 0 1 3 3v13a4 4 0 0 0-4-2H4V5Zm16 0h-4a3 3 0 0 0-3 3v13a4 4 0 0 1 4-2h3V5Z"/>',
  guide: '<circle cx="12" cy="12" r="9"/><path d="m15 9-2 4-4 2 2-4 4-2Z"/>',
  stats: '<path d="M5 20v-6m7 6V5m7 15V9"/>',
  settings:
    '<path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z"/><path d="m9 3-.5 2-2 .9-2-.5-2 3 1.5 1.6v3L2.5 15l2 3 2-.4 2 .9.5 2.5h4l.6-2.5 2-.9 2 .4 2-3-1.5-2v-3L20 8.4l-2-3-2 .5-2-.9-.5-2h-4Z"/>',
  sound:
    '<path d="m11 5-6 4H2v6h3l6 4V5Zm4 3a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="1"/>',
  loading: '<path d="M20 12a8 8 0 1 1-8-8"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
};
const icon = (name) =>
  `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] || ""}</svg>`;
const voicePlayer = (__PAGES__ ? createBrowserVoice : createVoicePlayer)({
  onError: (message) => toast(message),
  onState: ({ key, preparing }) => {
    document.querySelectorAll('[data-voice-key]').forEach((button) => {
      const active = button.dataset.voiceKey === key;
      button.innerHTML = icon(active ? (preparing ? "loading" : "stop") : "sound");
      button.classList.toggle("audio-preparing", active && preparing);
      button.setAttribute("aria-label", active ? "Stop audio" : button.dataset.listenLabel);
      button.setAttribute("aria-busy", String(active && preparing));
      button.setAttribute("aria-pressed", String(active));
    });
  },
});
function speaker(selection, word, className = "") {
  const [field, value] = Object.entries(selection)[0];
  return `<button class="icon-button ${className}" data-voice-${field === "verbId" ? "verb" : "card"}="${escape(value)}" data-voice-key="${field}:${escape(value)}" data-listen-label="Listen to ${escape(word)}" aria-label="Listen to ${escape(word)}">${icon("sound")}</button>`;
}
let stored;
try {
  stored = JSON.parse(localStorage.getItem(KEY) || "null");
} catch {}
let state = {
  settings: structuredClone(defaultSettings),
  settingsAt: "1970-01-01T00:00:00.000Z",
  events: [],
  progress: {},
  session: null,
  ...stored,
};
state.settings = normalizeSettings(state.settings);
let syncReady = __PAGES__;
let page = "study",
  search = "",
  verbLimit = 60,
  filter = "all",
  refTense = "presente",
  revealed = false,
  typed = "",
  typedResult = null,
  syncStatus = __PAGES__ ? "Saved in this browser" : "Connecting…",
  syncing = false,
  syncAgain = false,
  saveFailed = false,
  focusAfterRender = false;
let theme = readAppearance();
function refreshAppearance() {
  applyAppearance(theme);
  document.querySelectorAll('[data-theme-mode]').forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.themeMode === theme));
  });
}
setInterval(() => { if (theme === "auto") refreshAppearance(); }, 60_000);
const today = () => new Date().toLocaleDateString("en-CA");
const dueCount = () =>
  Object.values(state.progress).filter((p) => Date.parse(p.due) <= Date.now())
    .length;

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    saveFailed = false;
  } catch {
    saveFailed = true;
    toast(__PAGES__ ? "Couldn’t save progress. Export a backup before closing." : "Device storage is full. Keep this page open until progress syncs.");
  }
}
function toast(message) {
  const el = document.querySelector("#toast");
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove("show"), 4200);
}
function rebuild() {
  state.progress = {};
  for (const event of [...state.events].sort(
    (a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id),
  ))
    state.progress[event.cardId] = reviewCard(
      state.progress[event.cardId],
      event.again,
      new Date(event.at),
    );
}
async function sync() {
  if (__PAGES__) {
    syncStatus = saveFailed ? "Not saved · export a backup" : "Saved in this browser";
    updateSync();
    return;
  }
  if (syncing) {
    syncAgain = true;
    return;
  }
  syncing = true;
  syncStatus = "Saving…";
  updateSync();
  try {
    const response = await fetch("./api/sync", {
      method: "POST",
      signal: AbortSignal.timeout(10000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        events: state.events,
        preferences: { settings: state.settings, at: state.settingsAt },
      }),
    });
    if (!response.ok) throw Error("Sync failed");
    const remote = await response.json();
    const merged = new Map(state.events.map((e) => [e.id, e]));
    for (const event of remote.events) merged.set(event.id, event);
    state.events = [...merged.values()];
    rebuild();
    if (remote.preferences && remote.preferences.at > state.settingsAt) {
      state.settings = normalizeSettings(remote.preferences.settings);
      state.settingsAt = remote.preferences.at;
    }
    const oldCard = current()?.id;
    checkSession();
    if (current()?.id !== oldCard) {
      revealed = false;
      typed = "";
      typedResult = null;
      render();
    }
    persist();
    scheduleDueCheck();
    syncStatus = remote.storageLabel || "Saved on this Mac";
  } catch {
    syncStatus = saveFailed
      ? "Not saved · export a backup"
      : "Saved on this device · sync pending";
  } finally {
    const firstSync = !syncReady;
    syncReady = true;
    syncing = false;
    updateSync();
    if (firstSync) render();
    if (syncAgain) {
      syncAgain = false;
      void sync();
    }
  }
}
function updateSync() {
  document
    .querySelectorAll("[data-sync]")
    .forEach((el) => (el.textContent = syncStatus));
}
let dueTimer;
function checkSession() {
  if (state.session)
    state.session = refreshStudySession(state.session, state.settings, state.events, state.progress);
}
function scheduleDueCheck() {
  clearTimeout(dueTimer);
  const deadlines = (state.session?.pending || [])
    .map((c) => Date.parse(state.progress[c.id]?.due))
    .filter(Number.isFinite);
  if (state.settings.studyMode === "auto") {
    deadlines.push(automaticPlan(state.settings, state.events, state.progress).nextAt);
  }
  if (deadlines.length) {
    const wait = Math.max(1, Math.min(...deadlines) - Date.now());
    dueTimer = setTimeout(
      () => {
        const old = current()?.id;
        checkSession();
        if (current()?.id !== old) {
          revealed = false;
          typed = "";
          typedResult = null;
        }
        persist();
        render();
      },
      Math.min(wait, 2147483647),
    );
  }
}
function current() {
  return state.session?.queue?.[0];
}
function startSession(options = {}) {
  if (options.verbs) {
    state.settings.verbs = options.verbs;
    state.settings.studyMode = "custom";
    state.settingsAt = new Date().toISOString();
  }
  const available = (state.settings.studyMode === "auto" ? verbs.map(v => v.id) : state.settings.verbs).some(v => makeCards({ ...state.settings, verbs: [v] }).length);
  if (!available) {
    toast("Choose a verb, tense and person.");
    openSettings();
    return;
  }
  state.session = ((options.continue || state.settings.level === 'custom') ? continueStudySession : newStudySession)(state.settings, state.events, state.progress, Date.now(), state.session);
  revealed = false;
  typed = "";
  typedResult = null;
  page = "study";
  persist();
  render();
  void sync();
}
function rate(again) {
  const card = current();
  if (!card || !revealed) return;
  if (state.session.practice) {
    state.session = answerPractice(state.session, again);
    const scheduled = newStudySession(state.settings, state.events, state.progress, Date.now(), state.session);
    if (scheduled.queue.length) state.session = scheduled;
    revealed = false;
    typed = "";
    typedResult = null;
    persist();
    render();
    return;
  }
  const at = new Date().toISOString();
  const event = { id: crypto.randomUUID(), cardId: card.id, again, at };
  state.events.push(event);
  state.progress[card.id] = reviewCard(
    state.progress[card.id],
    again,
    new Date(at),
  );
  state.session.queue = nextQueue(
    state.session.queue.slice(1),
    card,
    again,
    state.progress,
  );
  state.session.pending = (state.session.pending || []).filter(
    (c) => c.id !== card.id,
  );
  if ([1, 3].includes(state.progress[card.id].state) || again)
    state.session.pending.push(card);
  state.session.done++;
  state.session[again ? "again" : "good"]++;
  state.session.seen = [...new Set([...(state.session.seen || []), card.id])];
  state.session.rotation = rememberCard(rotationMemory(state.session), card);
  state.session = refreshStudySession(state.session, state.settings, state.events, state.progress, Date.now(), false);
  revealed = false;
  typed = "";
  typedResult = null;
  persist();
  render();
  void sync();
}
function shell(content) {
  return `<main id="main-content" class="main-view ${page === "study" ? "study-view" : ""}">${content}</main><nav class="bottom-nav" aria-label="Main navigation">${[
    ["study", "Study"],
    ["verbs", "Verbs"],
    ["guide", "Guide"],
  ]
    .map(
      ([id, label]) =>
        `<button data-page="${id}" class="${page === id ? "active" : ""}" ${page === id ? 'aria-current="page"' : ""}>${icon(id)}<span>${label}</span></button>`,
    )
    .join(
      "",
    )}<button class="nav-settings" data-action="settings" aria-label="Settings">${icon("settings")}</button></nav>`;
}
function study() {
  if (!syncReady && !stored) return '<section class="empty-state"><h1>Loading…</h1></section>';
  const s = state.session,
    c = current();
  if (!s)
    return `<section class="empty-state"><h1>Nothing due</h1><button class="secondary" data-action="settings">Choose verbs</button></section>`;
  if (!c) return completeCard();
  return `<div class="study-count" aria-label="${s.practice ? "Practice. " : ""}Card ${s.done + 1} of ${s.done + s.queue.length}">${s.practice ? "Practice · " : ""}${s.done + 1} / ${s.done + s.queue.length}</div>${practiceCard(c)}`;
}
function practiceCard(c) {
  const word = revealed ? displayAnswer(c) : c.verb;
  const cue = cardCue(c);
  return `<article class="flashcard ${revealed ? "revealed" : ""}" ${!revealed && state.settings.mode === "recall" ? `role="button" tabindex="0" data-action="reveal" aria-label="${escape(cue)}. ${escape(c.verb)}. Reveal answer"` : ""}><div class="flash-face"><div class="flash-prompt"><p class="card-meta" lang="it">${escape(cue)}</p><h1 class="flash-word" lang="it" ${revealed ? 'role="status"' : ""}>${escape(word)}</h1></div>${revealed && typedResult !== null ? `<p class="typed-result ${typedResult ? "correct" : ""}" role="status">${typedResult ? '<span aria-label="Correct">✓</span>' : `<del lang="it">${escape(typed)}</del>`}</p>` : ""}${revealed ? `${speaker({ cardId: c.id }, word, "word-audio")}` : state.settings.mode === "type" ? `<form id="answer-form"><label class="sr-only" for="answer-input">Italian answer</label><input id="answer-input" name="answer" placeholder="…" aria-label="Italian answer" lang="it" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false"><div class="accents">${["à", "è", "é", "ì", "ò", "ù"].map(a => `<button type="button" data-accent="${a}">${a}</button>`).join("")}</div><div class="type-actions"><button class="secondary" type="submit">Check</button><button class="icon-button" type="button" data-action="reveal" aria-label="Show answer">${icon("arrow")}</button></div></form>` : ''}</div><div class="card-actions">${revealed ? `<button class="secondary" data-rate="again">Again</button><button class="primary" data-rate="good">Got it</button>` : '<span class="card-action-space" aria-hidden="true"></span>'}</div></article>`;
}

function completeCard() {
  const scheduled = newStudySession(state.settings, state.events, state.progress, Date.now(), state.session);
  const practice = newPracticeSession(state.settings, state.progress);
  return `<section class="empty-state"><h1>Done</h1>${scheduled.queue.length || practice.queue.length
    ? '<button class="primary" data-action="continue">Continue studying</button>'
    : '<button class="secondary" data-action="settings">Choose verbs</button>'}</section>`;
}
function library() {
  const matches = verbs.filter(
    (v) =>
      (v.id + " " + v.en).toLowerCase().includes(search.toLowerCase()) &&
      (filter === "all" ||
        (filter === "selected" && (state.settings.studyMode === "auto" ? !state.settings.pausedVerbs.includes(v.id) && (state.settings.priorityVerbs.includes(v.id) || Object.keys(state.progress).some(id => id.startsWith(v.id + ":"))) : state.settings.verbs.includes(v.id))) ||
        (filter === "irregular" && v.irregular) ||
        filter === v.group),
  );
  return `<h1 class="page-title">Verbs <span class="small muted">${verbs.length}</span></h1><div class="library-tools"><input id="verb-search" type="search" aria-label="Search verbs" placeholder="Search" value="${escape(search)}"><select id="verb-filter" aria-label="Filter verbs">${[
    ["all", "All"],
    ["selected", state.settings.studyMode === "auto" ? "Learning" : "Selected"],
    ["irregular", "Irregular"],
    ["are", "-are"],
    ["ere", "-ere"],
    ["ire", "-ire"],
  ]
    .map(
      ([v, l]) =>
        `<option value="${v}" ${filter === v ? "selected" : ""}>${l}</option>`,
    )
    .join(
      "",
    )}</select></div><div class="verb-list">${matches.slice(0, verbLimit).map((v) => `<button class="verb-row" data-verb="${v.id}"><strong lang="it">${v.id}</strong><span>${escape(v.en)}</span>${icon("arrow")}</button>`).join("") || '<p class="empty-state">No verbs found</p>'}</div>${matches.length > verbLimit ? '<button class="secondary full" data-action="more-verbs">More</button>' : ''}`;
}
function guide() {
  return `<h1 class="page-title">Guide</h1><div class="guide-list">${Object.entries(
    tenses,
  )
    .map(
      ([id, t]) =>
        `<button data-tense-guide="${id}"><span><strong>${t.label}</strong><small>${t.en}</small></span>${icon("arrow")}</button>`,
    )
    .join(
      "",
    )}</div><details class="note"><summary>Passato prossimo / imperfetto</summary><p><strong>Ho studiato</strong> — a completed event.<br><strong>Studiavo</strong> — a habit or background.</p><p lang="it">Mentre mangiavo, Anna è arrivata.</p><p>While I was eating, Anna arrived.</p></details>`;
}
function stats() {
  return `<h2>Progress</h2><div class="stats-grid">${[
    [state.events.length, "Attempts"],
    [Object.keys(state.progress).length, "Forms"],
    [dueCount(), "Due"],
  ]
    .map(
      ([n, label]) => `<div><strong>${n}</strong><span>${label}</span></div>`,
    )
    .join("")}</div>`;
}
function credits() {
  return `<h2>Credits</h2>${__PAGES__ ? '<div class="credits-links"><a href="https://github.com/byviviennezhang/coniugo" target="_blank" rel="noreferrer">Coniugo by Vivienne Zhang ↗</a><a href="./notices.txt" target="_blank" rel="noreferrer">Licenses ↗</a></div>' : ''}<section class="credits-section"><h3>Original Anki deck</h3><p>Inspired by <em>Ultimate Italian Conjugation</em> and the KOFI method, created by Andy (Lisardo). Adapted here for A2 practice with a separately maintained verb set.</p><div class="credits-links"><a href="https://ankiweb.net/shared/info/1891639832" target="_blank" rel="noreferrer">Anki deck ↗</a><a href="https://www.asiteaboutnothing.net/w_ultimate_italian_conjugation.php" target="_blank" rel="noreferrer">Lisardo’s manual ↗</a></div></section><section class="credits-section"><h3>Review scheduling</h3><p>ts-fsrs</p></section><section class="credits-section"><h3>Verb bank</h3><p>Complete Italian collection: Ian Hamlin’s verb-data and Wiktionary contributors, CC BY-SA 3.0. Refreshed tables are CC BY-SA 4.0. The source snapshot is pinned to a repository commit; refreshed entries link to their checked page revision. The original forms were cross-checked with Morph-it! by Marco Baroni and Eros Zanchetta, and Wikizionario.</p><div class="credits-links"><a href="https://github.com/ian-hamlin/verb-data" target="_blank" rel="noreferrer">Verb data ↗</a><a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0 ↗</a></div><div class="credits-links"><a href="https://docs.sslmit.unibo.it/doku.php?id=resources:morph-it" target="_blank" rel="noreferrer">Morph-it! ↗</a><a href="https://it.wiktionary.org" target="_blank" rel="noreferrer">Wikizionario ↗</a></div></section>`;
}
function render() {
  voicePlayer.stop();
  checkSession();
  scheduleDueCheck();
  app.innerHTML = shell(
    page === "study"
      ? study()
      : page === "verbs"
        ? library()
        : page === "guide"
          ? guide()
          : stats(),
  );
  if (page === "verbs" && focusAfterRender) {
    const el = document.querySelector("#verb-search");
    el.focus();
    el.setSelectionRange(search.length, search.length);
    focusAfterRender = false;
  }
}
function openDialog(content) {
  voicePlayer.stop();
  modal.innerHTML = `<div class="dialog-top"><button class="icon-button" data-action="close" aria-label="Close">${icon("close")}</button></div>${content}`;
  if (!modal.open) modal.showModal();
}
function openVerb(id) {
  const v = verbById[id],
    t = refTense;
  openDialog(
    `<div class="verb-detail-heading"><div><h2 lang="it">${v.id}</h2><p>${escape(v.en)}${v.usage ? ` · ${escape(v.usage)}` : ""}</p></div>${speaker({ verbId: v.id }, v.id)}</div><select id="reference-tense" data-current-verb="${id}" aria-label="Tense">${Object.entries(
      tenses,
    )
      .map(
        ([key, x]) =>
          `<option value="${key}" ${t === key ? "selected" : ""}>${x.label}</option>`,
      )
      .join(
        "",
      )}</select><table class="conjugation-table"><caption class="sr-only">${v.id}: ${tenses[t].label}</caption><tbody>${people
      .map((p, i) => {
        const a = answersFor(v, t, i);
        return `<tr><th scope="row">${personLabel({tense: t, person: i})}</th><td lang="it">${escape(a.join(" / ") || "—")}</td><td>${a.length ? `${speaker({ cardId: `${v.id}:${t}:${i}` }, a[0])}` : ""}</td></tr>`;
      })
      .join(
        "",
      )}</tbody></table><div class="dialog-actions"><button class="primary" data-practice-verb="${id}" ${Object.values(v.forms).some(a => a.some(Boolean)) ? "" : "disabled"}>Study</button><button class="secondary" data-toggle-verb="${id}">${state.settings.studyMode === "auto" ? (state.settings.priorityVerbs.includes(v.id) ? "Prioritized" : "Prioritize") : (state.settings.verbs.includes(v.id) ? "Remove" : "Add")}</button></div><details class="note"><summary>Details</summary><p>Participle: <span lang="it">${escape(v.participle || "—")}</span><br>Auxiliary: <span lang="it">${escape(v.aux || "—")}</span></p><a href="${v.source}" target="_blank" rel="noreferrer">Dictionary ↗</a>${state.settings.studyMode === "auto" ? `<button class="setting-row" data-pause-verb="${id}">${state.settings.pausedVerbs.includes(id) ? "Resume" : "Pause"} ${icon("arrow")}</button>` : ""}</details>`,
  );
}
function guideExample({ example, translation }) {
  return `<div class="example-block"><p lang="it">${escape(example)}</p><span>${escape(translation)}</span></div>`;
}
function openTense(id) {
  const t = tenses[id];
  openDialog(
    `<h2>${t.label}</h2><p>${t.description}</p>${guideExample(t)}${t.followUp ? `<details class="settings-detail" style="margin-bottom: 20px"><summary>One condition…</summary>${guideExample(t.followUp)}</details>` : ""}<button class="primary full" data-practice-tense="${id}">Study</button>`,
  );
}
let settingsVerbDraft = new Set(), settingsVerbSearch = "", settingsVerbLimit = 60, settingsCustomTenses = [], settingsDraftLevel = "custom";
function settingsVerbChoices() {
  const found = verbs.filter(v => (v.id + " " + v.en).toLowerCase().includes(settingsVerbSearch.toLowerCase()));
  return found.slice(0, settingsVerbLimit).map(v => `<label><input type="checkbox" name="verb" value="${v.id}" ${settingsVerbDraft.has(v.id) ? "checked" : ""}><span lang="it">${v.id}</span></label>`).join("")
    + (found.length > settingsVerbLimit ? '<button type="button" class="secondary" data-action="more-settings-verbs">More</button>' : '');
}
function changeDraftLevel(id) {
  const selected = [...modal.querySelectorAll('[name="tense"]:checked')].map(el => el.value);
  const next = settingsForLevel({ ...state.settings, level: settingsDraftLevel, tenses: selected, customTenses: settingsCustomTenses }, id);
  settingsDraftLevel = id; settingsCustomTenses = next.customTenses;
  modal.querySelector('[name="level"]').value = id;
  modal.querySelectorAll('[name="tense"]').forEach(el => { el.checked = next.tenses.includes(el.value); });
  if (id === 'custom') modal.querySelector('#tense-choices').open = true;
}
function openSettings() {
  settingsVerbDraft = new Set(state.settings.verbs); settingsVerbSearch = ""; settingsVerbLimit = 60;
  settingsCustomTenses = [...state.settings.customTenses]; settingsDraftLevel = state.settings.level;
  openDialog(
    `<h2>Settings</h2><fieldset class="appearance"><legend>Appearance</legend><div class="appearance-options" role="group" aria-label="Appearance">${[["light", "Day"], ["dark", "Night"], ["auto", "Auto"]].map(([mode, label]) => `<button type="button" data-theme-mode="${mode}" aria-pressed="${theme === mode}">${label}</button>`).join("")}</div></fieldset><form id="settings-form" data-study-mode="${state.settings.studyMode}"><label class="study-mode-label">Level<select name="level">${Object.entries(levels).map(([id, level]) => `<option value="${id}" ${state.settings.level === id ? "selected" : ""}>${level.label}</option>`).join("")}</select></label><label class="study-mode-label">Verbs<select name="studyMode"><option value="auto" ${state.settings.studyMode === "auto" ? "selected" : ""}>Automatic</option><option value="custom" ${state.settings.studyMode === "custom" ? "selected" : ""}>Choose</option></select></label><label class="automatic-options">New verbs / day<select name="newVerbsPerDay">${newVerbLimits.map(n => `<option value="${n}" ${state.settings.newVerbsPerDay === n ? "selected" : ""}>${n === 0 ? "Paused" : n}</option>`).join("")}</select></label><details id="tense-choices" class="settings-detail" ${state.settings.level === "custom" ? "open" : ""}><summary>Tenses</summary><div class="settings-tenses">${Object.entries(
      tenses,
    )
      .map(
        ([id, t]) =>
          `<label><input type="checkbox" name="tense" value="${id}" ${state.settings.tenses.includes(id) ? "checked" : ""}><span>${t.label}</span></label>`,
      )
      .join(
        "",
       )}</div></details><details class="settings-detail custom-verbs"><summary>Choose verbs</summary><div class="preset-row"><button type="button" class="secondary" data-select-verbs="core">Starter five</button><button type="button" class="secondary" data-select-verbs="all">All</button></div><input id="settings-verb-search" type="search" aria-label="Find a verb" placeholder="Search"><div class="verb-checkboxes" id="settings-verb-choices">${settingsVerbChoices()}</div></details><details class="settings-detail"><summary>People</summary><div class="people-checkboxes">${people.map((p, i) => `<label><input type="checkbox" name="person" value="${i}" ${state.settings.people.includes(i) ? "checked" : ""}><span>${personLabel({person:i})}</span></label>`).join("")}</div></details><div class="settings-columns"><label>Cards<select name="size">${[10, 20, 30].map((n) => `<option value="${n}" ${state.settings.size === n ? "selected" : ""}>${n}</option>`).join("")}</select></label><label>Answer<select name="mode"><option value="recall" ${state.settings.mode === "recall" ? "selected" : ""}>Reveal</option><option value="type" ${state.settings.mode === "type" ? "selected" : ""}>Type</option></select></label></div><p class="form-error" id="settings-error" role="alert"></p><button class="primary full" type="submit">Save</button></form><div class="settings-footer"><button class="setting-row" data-action="progress">Progress ${icon("arrow")}</button><button class="setting-row" data-action="credits">Credits ${icon("arrow")}</button><details class="note"><summary>More</summary><button class="setting-row" data-action="reload">Reload app ${icon("arrow")}</button><button class="setting-row" data-action="export">Export backup ${icon("arrow")}</button><button class="setting-row" data-action="import">Restore backup ${icon("arrow")}</button><input type="file" id="backup-file" accept="application/json,.json" hidden><p class="small muted" data-sync>${syncStatus}</p></details></div>`,
  );
}
function setSettings(next) {
  state.settings = normalizeSettings({ ...state.settings, ...next });
  state.settingsAt = new Date().toISOString();
  persist();
  void sync();
}
function exportBackup() {
  const data = {
    app: "Coniugo",
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: state.settings,
    settingsAt: state.settingsAt,
    events: state.events,
  };
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = `coniugo-${today()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast("Progress backup downloaded.");
}
async function importBackup(file) {
  try {
    if (file.size > 4_000_000) throw Error("This backup is too large.");
    const data = JSON.parse(await file.text());
    const validIds = new Set(
      makeCards({
        verbs: verbs.map((v) => v.id),
        tenses: Object.keys(tenses),
        people: [0, 1, 2, 3, 4, 5],
      }).map((c) => c.id),
    );
    if (
      !["Coniugo", "Verbi", "Italoverse Verb"].includes(data.app) ||
      data.version !== 1 ||
      !Array.isArray(data.events) ||
      data.events.length > 20000 ||
      data.events.some(
        (e) =>
          typeof e.id !== "string" ||
          e.id.length > 100 ||
          !validIds.has(e.cardId) ||
          typeof e.again !== "boolean" ||
          !Number.isFinite(Date.parse(e.at)) ||
          Date.parse(e.at) > Date.now() + 300000,
      )
    )
      throw Error("This is not a valid Coniugo backup.");
    const merged = new Map(state.events.map((e) => [e.id, e]));
    data.events.forEach((e) => {
      if (!merged.has(e.id)) merged.set(e.id, e);
    });
    const added = merged.size - state.events.length;
    state.events = [...merged.values()];
    rebuild();
    if (validSettings(data.settings)) {
      state.settings = normalizeSettings(data.settings);
      state.settingsAt = new Date().toISOString();
    }
    persist();
    render();
    void sync();
    toast(`Merged ${added} reviews. Existing progress is preserved.`);
  } catch (e) {
    toast(e.message || "The backup could not be read.");
  }
}
document.addEventListener("click", (event) => {
  const el = event.target.closest("button,[data-action]");
  if (!el) return;
  if (el.dataset.themeMode) {
    theme = el.dataset.themeMode;
    try { localStorage.setItem(APPEARANCE_KEY, theme); }
    catch { toast("Appearance changed. Device storage could not save it."); }
    refreshAppearance();
    return;
  }
  if (el.dataset.page) {
    page = el.dataset.page;
    render();
    window.scrollTo({ top: 0 });
    return;
  }
  if (el.dataset.verb) {
    openVerb(el.dataset.verb);
    return;
  }
  if (el.dataset.tenseGuide) {
    openTense(el.dataset.tenseGuide);
    return;
  }
  if (el.dataset.rate) {
    rate(el.dataset.rate === "again");
    return;
  }
  if (el.dataset.voiceKey) {
    void voicePlayer.play(el.dataset.voiceVerb ? { verbId: el.dataset.voiceVerb } : { cardId: el.dataset.voiceCard }, el.dataset.voiceKey);
    return;
  }
  if (el.dataset.accent) {
    const input = document.querySelector("#answer-input");
    input.setRangeText(
      el.dataset.accent,
      input.selectionStart,
      input.selectionEnd,
      "end",
    );
    input.focus();
    return;
  }
  if (el.dataset.practiceVerb) {
    modal.close();
    startSession({ verbs: [el.dataset.practiceVerb] });
    return;
  }
  if (el.dataset.toggleVerb) {
    const id = el.dataset.toggleVerb;
    if (state.settings.studyMode === "auto") {
      const selected = state.settings.priorityVerbs.includes(id);
      setSettings({ priorityVerbs: selected ? state.settings.priorityVerbs.filter(v => v !== id) : [id, ...state.settings.priorityVerbs], pausedVerbs: state.settings.pausedVerbs.filter(v => v !== id) });
      openVerb(id);
      render();
      return;
    }
    const selected = state.settings.verbs.includes(id);
    if (selected && state.settings.verbs.length === 1) {
      toast("Keep at least one verb in your mix.");
      return;
    }
    setSettings({
      verbs: selected
        ? state.settings.verbs.filter((v) => v !== id)
        : [...state.settings.verbs, id],
    });
    openVerb(id);
    render();
    return;
  }
  if (el.dataset.pauseVerb) {
    const id = el.dataset.pauseVerb;
    setSettings({ pausedVerbs: state.settings.pausedVerbs.includes(id) ? state.settings.pausedVerbs.filter(v => v !== id) : [...state.settings.pausedVerbs, id] });
    checkSession(); openVerb(id); render(); return;
  }
  if (el.dataset.practiceTense) {
    setSettings({ tenses: [el.dataset.practiceTense], customTenses: [el.dataset.practiceTense], level: "custom", studyMode: "custom" });
    modal.close();
    startSession();
    return;
  }
  if (el.dataset.preset) {
    setSettings(settingsForLevel(state.settings, el.dataset.preset === 'core' ? 'a2' : 'b1'));
    startSession(); return;
  }
  if (el.dataset.choosePreset) {
    changeDraftLevel(el.dataset.choosePreset === 'core' ? 'a2' : 'b1'); return;
  }
  if (el.dataset.selectVerbs) {
    settingsVerbDraft = new Set(el.dataset.selectVerbs === "all" ? verbs.map(v => v.id) : defaultSettings.verbs);
    document.querySelector('#settings-verb-choices').innerHTML = settingsVerbChoices();
    return;
  }
  switch (el.dataset.action) {
    case "home":
      page = "study";
      render();
      break;
    case "start":
      startSession();
      break;
    case "continue":
      startSession({ continue: true });
      break;
    case "more-verbs": {
      const top = document.querySelector("#main-content").scrollTop;
      verbLimit += 60;
      render();
      document.querySelector("#main-content").scrollTop = top;
      break;
    }
    case "more-settings-verbs":
      settingsVerbLimit += 60;
      document.querySelector('#settings-verb-choices').innerHTML = settingsVerbChoices();
      break;
    case "reveal":
      typed = document.querySelector("#answer-input")?.value || "";
      revealed = true;
      render();
      break;
    case "settings":
      openSettings();
      break;
    case "progress":
      openDialog(stats());
      break;
    case "credits":
      openDialog(credits());
      break;
    case "reload":
      window.location.reload();
      break;
    case "close":
      modal.close();
      break;
    case "export":
      exportBackup();
      break;
    case "import":
      document.querySelector("#backup-file").click();
      break;
  }
});
document.addEventListener("input", (event) => {
  if (event.target.id === "settings-verb-search") {
    settingsVerbSearch = event.target.value; settingsVerbLimit = 60;
    document.querySelector('#settings-verb-choices').innerHTML = settingsVerbChoices();
  }
  if (event.target.id === "verb-search") {
    search = event.target.value;
    verbLimit = 60;
    focusAfterRender = true;
    render();
  }
});
document.addEventListener("change", (event) => {
  const el = event.target;
  if (el.name === "verb" && el.form?.id === "settings-form") { if (el.checked) settingsVerbDraft.add(el.value); else settingsVerbDraft.delete(el.value); }
  if (el.name === "studyMode") el.form.dataset.studyMode = el.value;
  if (el.name === "level") changeDraftLevel(el.value);
  if (el.name === "tense") {
    settingsDraftLevel = 'custom'; modal.querySelector('[name="level"]').value = 'custom';
    settingsCustomTenses = [...modal.querySelectorAll('[name="tense"]:checked')].map(i => i.value);
  }
  if (el.id === "verb-filter") {
    filter = el.value;
    verbLimit = 60;
    render();
  }
  if (el.id === "reference-tense") {
    refTense = el.value;
    openVerb(el.dataset.currentVerb);
  }
  if (el.id === "backup-file" && el.files[0]) void importBackup(el.files[0]);
});
document.addEventListener("submit", (event) => {
  if (event.target.id === "answer-form") {
    event.preventDefault();
    typed = document.querySelector("#answer-input").value;
    if (!typed.trim()) return;
    typedResult = checkAnswer(current(), typed);
    revealed = true;
    render();
  }
  if (event.target.id === "settings-form") {
    event.preventDefault();
    const data = new FormData(event.target);
    const next = {
      verbs: [...settingsVerbDraft],
      tenses: data.getAll("tense"),
      people: data.getAll("person").map(Number),
      size: Number(data.get("size")),
      mode: data.get("mode"),
      studyMode: data.get("studyMode"),
      level: data.get("level"),
      customTenses: data.get("level") === "custom" ? data.getAll("tense") : settingsCustomTenses,
      newPerDay: state.settings.newPerDay,
      newVerbsPerDay: Number(data.get("newVerbsPerDay")),
      priorityVerbs: state.settings.priorityVerbs,
      pausedVerbs: state.settings.pausedVerbs,
    };
    if (
      !next.verbs.length ||
      !next.tenses.length ||
      !next.people.length ||
      !(next.studyMode === "auto" ? verbs.map(v => v.id) : next.verbs).some(v => makeCards({ ...next, verbs: [v] }).length)
    ) {
      document.querySelector("#settings-error").textContent =
        "Choose a verb, tense and person.";
      return;
    }
    setSettings(next);
    modal.close();
    startSession();
  }
});
document.addEventListener("keydown", (e) => {
  if (
    modal.open ||
    ["INPUT", "SELECT", "TEXTAREA", "BUTTON"].includes(
      document.activeElement?.tagName,
    ) ||
    page !== "study" ||
    !current()
  )
    return;
  if (
    (e.code === "Space" ||
      (e.key === "Enter" &&
        document.activeElement?.matches('[data-action="reveal"]'))) &&
    !revealed
  ) {
    e.preventDefault();
    revealed = true;
    render();
  } else if (revealed && e.key === "1") rate(true);
  else if (revealed && e.key === "2") rate(false);
});
window.addEventListener("online", () => void sync());
window.addEventListener("pagehide", () => voicePlayer.stop());
document.addEventListener("visibilitychange", () => { if (document.hidden) voicePlayer.stop(); });
modal.addEventListener("close", () => voicePlayer.stop());
window.addEventListener("focus", () => {
  refreshAppearance();
  checkSession();
  render();
  void sync();
});
document.addEventListener("visibilitychange", () => { if (!document.hidden) refreshAppearance(); });
window.addEventListener("storage", (event) => {
  if (event.key === APPEARANCE_KEY) { theme = readAppearance(); refreshAppearance(); }
});
modal.addEventListener("click", (e) => {
  if (e.target === modal) {
    const r = modal.getBoundingClientRect();
    if (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    )
      modal.close();
  }
});
rebuild();
checkSession();
if (!state.session) {
  state.session = newStudySession(state.settings, state.events, state.progress);
  persist();
}
render();
void sync();
if ("serviceWorker" in navigator)
  navigator.serviceWorker.register("./sw.js").catch(() => {});
