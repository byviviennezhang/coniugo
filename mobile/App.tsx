import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useColorScheme,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import * as SQLite from "expo-sqlite";
import * as Speech from "expo-speech";
import {
  verbs as coreVerbs,
  verbById,
  tenses,
  people,
  defaultSettings,
  makeCards,
  answersFor,
  englishPrompt,
  checkAnswer,
} from "../src/data.mjs";
import {
  reviewCard,
  makeSession,
  nextQueue,
  refreshSession,
  intervalLabel,
} from "../src/scheduler.mjs";

import { cardCue, displayAnswer, spokenAnswer } from "../src/presentation.mjs";

const verbs = coreVerbs as unknown as { id: string; en: string }[];
type Card = {
  id: string;
  verb: string;
  tense: string;
  person: number;
  answers: string[];
};
type Settings = {
  verbs: string[];
  tenses: string[];
  people: number[];
  size: number;
  mode: string;
};
type Review = { id: string; cardId: string; again: boolean; at: string };
type Session = {
  queue: Card[];
  pending: Card[];
  total: number;
  done: number;
  good: number;
  again: number;
  startedAt: string;
  schedulerVersion: number;
};
type State = {
  settings: Settings;
  settingsAt: string;
  events: Review[];
  progress: Record<string, any>;
  session: Session | null;
};
const db = SQLite.openDatabaseSync("italoverse-verb-mobile.db");
db.execSync(
  "PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS verb_state (id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL)",
);
const API = process.env.EXPO_PUBLIC_VERB_API_BASE?.replace(/\/+$/, "");
const labels: Record<string, any> = tenses;
const byId: Record<string, any> = verbById;
const light = {
  bg: "#fafaf9",
  surface: "#ffffff",
  text: "#1c1917",
  muted: "#78716c",
  border: "#e7e5e4",
  accent: "#2563eb",
  soft: "#eff6ff",
  green: "#24784c",
};
const night = {
  bg: "#0c0a09",
  surface: "#1c1917",
  text: "#f5f5f4",
  muted: "#a8a29e",
  border: "#33302d",
  accent: "#93b4ff",
  soft: "#1e293b",
  green: "#8bd5a1",
};
function rebuild(events: Review[]) {
  const progress: Record<string, any> = {};
  for (const e of [...events].sort(
    (a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id),
  ))
    progress[e.cardId] = reviewCard(
      progress[e.cardId],
      e.again,
      new Date(e.at),
    );
  return progress;
}
function freshSession(s: State, settings = s.settings): Session | null {
  const queue = makeSession(
    makeCards(settings),
    s.progress,
    settings.size,
  ) as Card[];
  return queue.length
    ? {
        queue,
        pending: [],
        total: queue.length,
        done: 0,
        good: 0,
        again: 0,
        startedAt: new Date().toISOString(),
        schedulerVersion: 2,
      }
    : null;
}
function resumeSelected(s: State): Session | null {
  if (!s.session) return null;
  const keep = (card: Card) => s.settings.verbs.includes(card.verb)
    && s.settings.tenses.includes(card.tense) && s.settings.people.includes(card.person);
  const filtered = { ...s.session, queue: s.session.queue.filter(keep),
    pending: (s.session.pending || []).filter(keep) };
  return refreshSession(filtered, s.progress);
}
function initial() {
  let saved: Partial<State> = {};
  try {
    const row = db.getFirstSync<{ data: string }>(
      "SELECT data FROM verb_state WHERE id=1",
    );
    if (row) saved = JSON.parse(row.data);
  } catch {}
  const s: State = {
    settings: JSON.parse(JSON.stringify(defaultSettings)),
    settingsAt: "1970-01-01T00:00:00.000Z",
    events: [],
    progress: {},
    session: null,
    ...saved,
  };
  s.progress = rebuild(s.events);
  s.session = s.session
    ? resumeSelected(s)
    : freshSession(s);
  return s;
}
function store(s: State) {
  db.runSync(
    "INSERT INTO verb_state(id,data) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data",
    JSON.stringify(s),
  );
}
const uuid = () =>
  Date.now().toString(36) +
  "-" +
  Math.random().toString(36).slice(2) +
  "-" +
  Math.random().toString(36).slice(2);

export default function App() {
  const [state, setState] = useState<State>(initial);
  const live = useRef(state);
  const [tab, setTab] = useState("practice"),
    [revealed, setRevealed] = useState(false),
    [typed, setTyped] = useState(""),
    [result, setResult] = useState<boolean | null>(null);
  const [syncLabel, setSyncLabel] = useState("Connecting to Mac mini…"),
    [syncBusy, setSyncBusy] = useState(false);
  const [query, setQuery] = useState(""),
    [modal, setModal] = useState<"settings" | "verb" | null>(null),
    [selectedVerb, setSelectedVerb] = useState("essere"),
    [referenceTense, setReferenceTense] = useState("presente");
  const [draft, setDraft] = useState<Settings>(state.settings),
    [theme, setTheme] = useState<"auto" | "light" | "dark">("auto");
  const system = useColorScheme(),
    dark = theme === "dark" || (theme === "auto" && system === "dark"),
    c = dark ? night : light;
  const syncing = useRef(false),
    resync = useRef(false);
  const input = useRef<TextInput>(null);
  const scroll = useRef<ScrollView>(null);
  const styles = makeStyles(c);
  const current = state.session?.queue[0];
  function commit(next: State) {
    store(next);
    live.current = next;
    setState(next);
  }
  function face() {
    setRevealed(false);
    setTyped("");
    setResult(null);
  }
  async function sync() {
    if (!API) {
      setSyncLabel("Saved on this device");
      return;
    }
    if (syncing.current) {
      resync.current = true;
      return;
    }
    syncing.current = true;
    setSyncBusy(true);
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      let response: Response;
      try {
        response = await fetch(API + "/api/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            events: live.current.events,
            preferences: {
              settings: live.current.settings,
              at: live.current.settingsAt,
            },
          }),
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timer);
      }
      if (!response.ok)
        throw Error(
          response.status === 403
            ? "Connect Tailscale with your existing owner account."
            : "Mac mini is temporarily unavailable.",
        );
      const remote = await response.json();
      const s = live.current;
      const merged = new Map(s.events.map((e) => [e.id, e]));
      for (const e of remote.events as Review[]) merged.set(e.id, e);
      const next = {
        ...s,
        events: [...merged.values()],
        progress: rebuild([...merged.values()]),
      };
      if (remote.preferences && remote.preferences.at > s.settingsAt) {
        next.settings = remote.preferences.settings;
        next.settingsAt = remote.preferences.at;
      }
      const old = s.session?.queue[0]?.id;
      next.session = next.settingsAt !== s.settingsAt ? freshSession(next) : resumeSelected(next);
      if (old !== next.session?.queue[0]?.id) face();
      commit(next);
      setSyncLabel("Saved to Mac mini");
    } catch (e) {
      setSyncLabel("Saved on iPhone · sync pending");
    } finally {
      syncing.current = false;
      setSyncBusy(false);
      if (resync.current) {
        resync.current = false;
        void sync();
      }
    }
  }
  useEffect(() => {
    store(live.current);
    void sync();
    const sub = AppState.addEventListener("change", (mode) => {
      if (mode === "active") {
        const s = live.current;
        commit({ ...s, session: resumeSelected(s) });
        void sync();
      }
    });
    return () => sub.remove();
  }, []);
  useEffect(() => {
    const waiting = (state.session?.pending || [])
      .map((card) => Date.parse(state.progress[card.id]?.due))
      .filter(Number.isFinite);
    if (!waiting.length) return;
    const timer = setTimeout(
      () => {
        const s = live.current;
        const next = resumeSelected(s);
        if (next?.queue[0]?.id !== s.session?.queue[0]?.id) face();
        commit({ ...s, session: next });
      },
      Math.min(2147483647, Math.max(1, Math.min(...waiting) - Date.now())),
    );
    return () => clearTimeout(timer);
  }, [state.session, state.progress]);
  function start(settings = live.current.settings) {
    const s = live.current,
      nextSession = freshSession(s, settings);
    if (!nextSession) {
      face();
      commit({ ...s, session: null });
      Alert.alert(
        "Scheduled for later",
        "These forms are waiting for their FSRS due time. Add more verbs or tenses to keep practising.",
      );
      return;
    }
    face();
    commit({ ...s, session: nextSession });
    setTab("practice");
  }
  function grade(again: boolean) {
    const s = live.current,
      card = s.session?.queue[0];
    if (!card || !revealed) return;
    const at = new Date().toISOString(),
      event = { id: uuid(), cardId: card.id, again, at },
      progress = {
        ...s.progress,
        [card.id]: reviewCard(s.progress[card.id], again, new Date(at)),
      };
    const session = {
      ...s.session!,
      queue: nextQueue(s.session!.queue.slice(1), card, again, progress),
      pending: (s.session!.pending || []).filter((c) => c.id !== card.id),
      done: s.session!.done + 1,
      good: s.session!.good + (again ? 0 : 1),
      again: s.session!.again + (again ? 1 : 0),
    };
    if (again || [1, 3].includes(progress[card.id].state))
      session.pending.push(card);
    face();
    commit({ ...s, events: [...s.events, event], progress, session });
    void sync();
  }
  function speak(text: string) {
    void Speech.stop();
    Speech.speak(text, {
      language: "it-IT",
      rate: 0.85,
      onError: () =>
        Alert.alert(
          "Audio unavailable",
          "Check the iPhone volume and silent switch.",
        ),
    });
  }
  function openSettings() {
    setDraft(JSON.parse(JSON.stringify(state.settings)));
    setModal("settings");
  }
  function saveSettings() {
    if (
      !draft.verbs.length ||
      !draft.tenses.length ||
      !draft.people.length ||
      !makeCards(draft).length
    ) {
      Alert.alert(
        "Choose a practice mix",
        "Select at least one verb, tense and person with a form to practise.",
      );
      return;
    }
    const s = live.current;
    commit({ ...s, settings: draft, settingsAt: new Date().toISOString() });
    setModal(null);
    void sync();
    start(draft);
  }
  function toggle(key: "verbs" | "tenses" | "people", value: any) {
    setDraft((s) => ({
      ...s,
      [key]: (s[key] as any[]).includes(value)
        ? (s[key] as any[]).filter((x) => x !== value)
        : [...s[key], value],
    }));
  }
  const button = (
    title: string,
    onPress: () => void,
    kind: "primary" | "secondary" = "primary",
    extra: any = {},
  ) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        kind === "primary" ? styles.primary : styles.secondary,
        pressed && { opacity: 0.7 },
        extra,
      ]}
    >
      <Text
        style={[
          styles.buttonText,
          kind === "primary"
            ? { color: dark ? "#0c0a09" : "#fff" }
            : { color: c.accent },
        ]}
      >
        {title}
      </Text>
    </Pressable>
  );
  const chip = (title: string, selected: boolean, onPress: () => void) => (
    <Pressable
      key={title}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={[
        styles.chip,
        selected && { backgroundColor: c.soft, borderColor: c.accent },
      ]}
    >
      <Text style={{ fontSize: 13, color: selected ? c.accent : c.muted }}>
        {title}
      </Text>
    </Pressable>
  );
  const intro = (kicker: string, title: string, subtitle: string) => (
    <View style={styles.intro}>
      <Text style={styles.kicker}>{kicker}</Text>
      <Text style={styles.pageTitle}>{title}</Text>
      <Text style={styles.muted}>{subtitle}</Text>
    </View>
  );
  const info = (title: string, body: string) => (
    <View style={styles.panel}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <Text style={styles.body}>{body}</Text>
    </View>
  );
  const pending = state.session?.pending?.length || 0;
  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: c.bg }]}>
      <StatusBar style={dark ? "light" : "dark"} />
      <View style={styles.header}>
        <View>
          <Text style={styles.brand}>
            Coniugo
          </Text>
          <Pressable
            onPress={() => void sync()}
            accessibilityLabel="Sync progress"
          >
            <Text style={styles.sync}>{syncBusy ? "Saving…" : syncLabel}</Text>
          </Pressable>
        </View>
        <Pressable
          accessibilityLabel="Practice settings"
          accessibilityRole="button"
          onPress={openSettings}
          style={styles.gear}
        >
          <Text style={{ fontSize: 23, color: c.muted }}>⚙</Text>
        </Pressable>
      </View>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          ref={scroll}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.content}
        >
          {tab === "practice" && (
            <>
              {intro(
                "UNA FORMA ALLA VOLTA",
                "Make it second nature.",
                "A little Italian, every day. Your A2 practice space.",
              )}
              {current ? (
                <>
                  <View style={styles.sessionRow}>
                    <Text style={styles.kicker}>YOUR PRACTICE SESSION</Text>
                    <Text style={styles.small}>
                      {state.session?.done} answered ·{" "}
                      {state.session?.queue.length} left
                    </Text>
                  </View>
                  <View style={styles.track}>
                    <View
                      style={{
                        height: 3,
                        backgroundColor: c.accent,
                        width: `${(state.session!.done / (state.session!.done + state.session!.queue.length)) * 100}%`,
                      }}
                    />
                  </View>
                  <View style={styles.studyCard}>
                    <View style={styles.cardTop}>

                      <Pressable
                        disabled={!revealed}
                        accessibilityLabel="Listen to Italian answer"
                        onPress={() => speak(spokenAnswer(current))}
                        style={{ padding: 10, opacity: revealed ? 1 : 0.25 }}
                      >
                        <Text style={{ color: c.accent, fontSize: 19 }}>♫</Text>
                      </Pressable>
                    </View>
                    <Pressable
                      accessibilityLabel={
                        revealed ? "Italian answer" : "Tap to reveal answer"
                      }
                      onPress={() => setRevealed(true)}
                      style={styles.cardCenter}
                    >
                      <Text style={styles.kicker}>
                        {state.settings.mode === "type"
                          ? "TYPE THE ITALIAN FORM"
                          : "SAY THE ITALIAN FORM"}
                      </Text>
                      <Text style={styles.muted}>{cardCue(current)}</Text>
                      <Text style={styles.verb}>{current.verb}</Text>
                      <Text style={styles.muted}>
                        to {byId[current.verb].en}
                      </Text>

                      <Text style={styles.prompt}>
                        {englishPrompt(current)}
                      </Text>
                      {revealed ? (
                        <>
                          <Text selectable style={styles.answer}>
                            {displayAnswer(current)}
                          </Text>
                          {result !== null && (
                            <Text
                              style={{
                                color: result ? c.green : c.muted,
                                marginTop: 9,
                              }}
                            >
                              {result
                                ? "✓ That’s right"
                                : `Compare your answer: ${typed || "—"}`}
                            </Text>
                          )}
                          <Text style={styles.answerHint}>
                            {current.tense === "passato"
                              ? byId[current.verb].aux === "essere"
                                ? "Essere + participle. Masculine and feminine endings are accepted."
                                : "Avere + past participle. Include both parts."
                              : labels[current.tense].en}
                          </Text>
                        </>
                      ) : state.settings.mode !== "type" ? (
                        <Text style={styles.revealHint}>
                          Think it. Say it. Tap to reveal.
                        </Text>
                      ) : null}
                    </Pressable>
                    {!revealed && state.settings.mode === "type" && (
                      <View style={{ paddingHorizontal: 20 }}>
                        <TextInput
                          ref={input}
                          value={typed}
                          onChangeText={setTyped}
                          accessibilityLabel="Your Italian answer"
                          placeholder="Your answer…"
                          placeholderTextColor={c.muted}
                          autoCapitalize="none"
                          autoCorrect={false}
                          style={styles.input}
                          onSubmitEditing={() => {
                            if (typed.trim()) {
                              setResult(checkAnswer(current, typed));
                              setRevealed(true);
                            }
                          }}
                        />
                        <View style={styles.wrap}>
                          {["à", "è", "é", "ì", "ò", "ù"].map((a) =>
                            chip(a, false, () => {
                              setTyped((s) => s + a);
                              input.current?.focus();
                            }),
                          )}
                        </View>
                        {button("Check answer", () => {
                          if (typed.trim()) {
                            setResult(checkAnswer(current, typed));
                            setRevealed(true);
                          }
                        })}
                      </View>
                    )}
                    <View style={styles.cardButtons}>
                      {revealed ? (
                        <>
                          {button(
                            `↶ Again · ${intervalLabel(state.progress[current.id], true)}`,
                            () => grade(true),
                            "secondary",
                            { flex: 1 },
                          )}
                          {button(
                            `Got it · ${intervalLabel(state.progress[current.id], false)}`,
                            () => grade(false),
                            "primary",
                            { flex: 1 },
                          )}
                        </>
                      ) : (
                        button(
                          state.settings.mode === "type"
                            ? "I don’t know yet · show answer"
                            : "Reveal answer",
                          () => setRevealed(true),
                          "primary",
                          { flex: 1 },
                        )
                      )}
                    </View>
                    <Pressable
                      onPress={() => {
                        setSelectedVerb(current.verb);
                        setReferenceTense(current.tense);
                        setModal("verb");
                      }}
                      accessibilityRole="button"
                    >
                      <Text style={styles.link}>Conjugation table ↗</Text>
                    </Pressable>
                  </View>
                  <Text style={styles.footnote}>
                    Again returns at the FSRS due time. Keep practising other
                    forms.
                  </Text>
                </>
              ) : (
                <View style={styles.panel}>
                  <Text style={styles.kicker}>BEN FATTO</Text>
                  <Text style={styles.pageTitle}>A little more confident.</Text>
                  <Text style={styles.body}>
                    {state.session?.done || 0} forms practised. Every attempt
                    counts.
                  </Text>
                  {pending > 0 && (
                    <Text style={styles.body}>
                      {pending} forms are scheduled for later by FSRS.
                    </Text>
                  )}
                  {button(`Next ${state.settings.size} forms`, () => start())}
                  {button("Change practice mix", openSettings, "secondary")}
                </View>
              )}
              {info(
                "Two ways to talk about yesterday.",
                "Ho studiato italiano — a completed event.\n\nStudiavo italiano — I used to study / was studying.\n\nMentre mangiavo, Anna è arrivata.\nWhile I was eating, Anna arrived.",
              )}
            </>
          )}
          {tab === "verbs" && (
            <>
              {intro(
                "I VERBI, SENZA CONFUSIONE",
                "Your verb library.",
                "36 everyday verbs. Every form has its place.",
              )}
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Find a verb in Italian or English…"
                placeholderTextColor={c.muted}
                accessibilityLabel="Search verbs"
                style={styles.input}
              />
              {verbs
                .filter((v) =>
                  (v.id + " " + v.en)
                    .toLowerCase()
                    .includes(query.toLowerCase()),
                )
                .map((v) => (
                  <Pressable
                    key={v.id}
                    accessibilityRole="button"
                    onPress={() => {
                      setSelectedVerb(v.id);
                      setModal("verb");
                    }}
                    style={styles.verbRow}
                  >
                    <View>
                      <Text style={styles.rowTitle}>{v.id}</Text>
                      <Text style={styles.muted}>to {v.en}</Text>
                    </View>
                    <Text style={{ color: c.accent }}>
                      {state.settings.verbs.includes(v.id) ? "●  " : ""}↗
                    </Text>
                  </Pressable>
                ))}
            </>
          )}
          {tab === "guide" && (
            <>
              {intro(
                "UNA COSA ALLA VOLTA",
                "Your A2 field guide.",
                "Just enough grammar to make the next form click.",
              )}
              {info(
                "The essentials, first.",
                "Start with presente, passato prossimo and imperfetto. Then add future, polite conditional and everyday commands. Present subjunctive is an optional next step.",
              )}
              {info(
                "Three families. A few anchors.",
                "Parlare (-are), credere (-ere), partire (-ire). Add finire for the -isc- pattern. Learn essere and avere well; they build compound tenses.",
              )}
              {Object.entries(labels).map(([id, t]) => (
                <View key={id} style={styles.panel}>
                  <Text style={styles.badge}>{t.level}</Text>
                  <Text style={styles.sectionTitle}>{t.label}</Text>
                  <Text style={styles.body}>{t.description}</Text>
                  <Text style={styles.example}>{t.example}</Text>
                  <Text style={styles.muted}>{t.translation}</Text>
                  {t.followUp && <>
                    <Text style={styles.example}>{t.followUp.example}</Text>
                    <Text style={styles.muted}>{t.followUp.translation}</Text>
                  </>}
                  {button(
                    "Practise this tense",
                    () => {
                      const settings = { ...state.settings, tenses: [id] };
                      commit({
                        ...live.current,
                        settings,
                        settingsAt: new Date().toISOString(),
                      });
                      start(settings);
                      void sync();
                    },
                    "secondary",
                  )}
                </View>
              ))}
              {info(
                "Who is doing it?",
                "Io: I · tu: you · lui/lei: he/she · noi: we · voi: you plural · loro: they. Formal Lei uses the same verb form as lui/lei. Italian usually leaves out the subject pronoun.",
              )}
              {info(
                "From the KOFI deck to A2.",
                "One form per card, with clear tense labels and explicit compound-past practice. Passato remoto and imperfect subjunctive can wait while you build the core. The original manual calls parlassi “past subjunctive”; standard Italian calls it congiuntivo imperfetto. Congiuntivo passato is compound: abbia parlato.",
              )}
              <Text style={styles.footnote}>
                Inspired by Lisardo’s KOFI deck. Italian forms checked against
                ItaloVerse’s Morph-it! data and Wikizionario.
              </Text>
            </>
          )}
          {tab === "progress" && (
            <>
              {intro(
                "GUARDA QUANTA STRADA",
                "Little by little, forward.",
                "Your practice, without the pressure.",
              )}
              <View style={styles.metrics}>
                {[
                  [state.events.length, "Total attempts"],
                  [Object.keys(state.progress).length, "Forms introduced"],
                  [
                    state.events.length
                      ? Math.round(
                          (state.events.filter((e) => !e.again).length /
                            state.events.length) *
                            100,
                        ) + "%"
                      : "—",
                    "Self-rated Got it",
                  ],
                  [
                    Object.values(state.progress).filter(
                      (p) => Date.parse(p.due) <= Date.now(),
                    ).length,
                    "Forms due",
                  ],
                ].map(([value, label]) => (
                  <View key={String(label)} style={styles.metric}>
                    <Text style={styles.metricValue}>{value}</Text>
                    <Text style={styles.small}>{label}</Text>
                  </View>
                ))}
              </View>
              {Object.entries(labels).map(([id, t]) => {
                const e = state.events.filter(
                  (e) => e.cardId.split(":")[1] === id,
                );
                return (
                  <View key={id} style={styles.verbRow}>
                    <View>
                      <Text style={styles.rowTitle}>{t.label}</Text>
                      <Text style={styles.small}>{e.length} attempts</Text>
                    </View>
                    <Text style={{ color: c.accent }}>
                      {e.length
                        ? Math.round(
                            (e.filter((x) => !x.again).length / e.length) * 100,
                          ) + "%"
                        : "—"}
                    </Text>
                  </View>
                );
              })}
              {info(
                "Saved privately.",
                "Reviews are saved on your iPhone before the card disappears. They sync with your Mac mini when connected to Tailscale. Again follows FSRS timing; percentages are your own ratings, not a proficiency score.",
              )}
              {button(
                syncBusy ? "Saving…" : "Sync now",
                () => void sync(),
                "secondary",
              )}
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
      <View style={styles.tabs}>
        {[
          ["practice", "Practice", "▷"],
          ["verbs", "Verbs", "▤"],
          ["guide", "Guide", "◇"],
          ["progress", "Progress", "▥"],
        ].map(([id, title, symbol]) => (
          <Pressable
            key={id}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === id }}
            onPress={() => {
              setTab(id);
              scroll.current?.scrollTo({ y: 0, animated: false });
            }}
            style={styles.tab}
          >
            <Text
              style={{ fontSize: 22, color: tab === id ? c.accent : c.muted }}
            >
              {symbol}
            </Text>
            <Text
              style={{ fontSize: 11, color: tab === id ? c.accent : c.muted }}
            >
              {title}
            </Text>
          </Pressable>
        ))}
      </View>
      <Modal
        visible={modal !== null}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setModal(null)}
      >
        <SafeAreaView style={[styles.safe, { backgroundColor: c.bg }]}>
          <View style={styles.modalHeader}>
            <Text style={styles.brand}>
              {modal === "settings" ? "Your practice mix" : selectedVerb}
            </Text>
            <Pressable
              onPress={() => setModal(null)}
              accessibilityRole="button"
              accessibilityLabel="Close"
            >
              <Text style={styles.link}>Done</Text>
            </Pressable>
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.content}
          >
            {modal === "settings" ? (
              <>
                <Text style={styles.sectionTitle}>
                  What would you like to practise?
                </Text>
                <View style={styles.wrap}>
                  {chip("A2 essentials", false, () =>
                    setDraft((s) => ({
                      ...s,
                      tenses: ["presente", "passato", "imperfetto"],
                    })),
                  )}
                  {chip("Next step", false, () =>
                    setDraft((s) => ({
                      ...s,
                      tenses: ["futuro", "condizionale", "imperativo"],
                    })),
                  )}
                </View>
                <View style={styles.wrap}>
                  {Object.entries(labels).map(([id, t]) =>
                    chip(t.label, draft.tenses.includes(id), () =>
                      toggle("tenses", id),
                    ),
                  )}
                </View>
                <Text style={styles.sectionTitle}>Your verbs</Text>
                <View style={styles.wrap}>
                  {chip("Starter five", false, () =>
                    setDraft((s) => ({
                      ...s,
                      verbs: [...defaultSettings.verbs],
                    })),
                  )}
                  {chip("All verbs", false, () =>
                    setDraft((s) => ({ ...s, verbs: verbs.map((v) => v.id) })),
                  )}
                </View>
                <View style={styles.wrap}>
                  {verbs.map((v) =>
                    chip(v.id, draft.verbs.includes(v.id), () =>
                      toggle("verbs", v.id),
                    ),
                  )}
                </View>
                <Text style={styles.sectionTitle}>People</Text>
                <View style={styles.wrap}>
                  {people.map((p, i) =>
                    chip(p, draft.people.includes(i), () =>
                      toggle("people", i),
                    ),
                  )}
                </View>
                <Text style={styles.sectionTitle}>Session length</Text>
                <View style={styles.wrap}>
                  {[10, 20, 30].map((n) =>
                    chip(n + " forms", draft.size === n, () =>
                      setDraft((s) => ({ ...s, size: n })),
                    ),
                  )}
                </View>
                <Text style={styles.sectionTitle}>Answer style</Text>
                <View style={styles.wrap}>
                  {chip("Say it, then reveal", draft.mode === "recall", () =>
                    setDraft((s) => ({ ...s, mode: "recall" })),
                  )}
                  {chip("Type your answer", draft.mode === "type", () =>
                    setDraft((s) => ({ ...s, mode: "type" })),
                  )}
                </View>
                <Text style={styles.sectionTitle}>Appearance</Text>
                <View style={styles.wrap}>
                  {(["auto", "light", "dark"] as const).map((v) =>
                    chip(
                      v === "auto" ? "Auto" : v === "light" ? "Day" : "Night",
                      theme === v,
                      () => setTheme(v),
                    ),
                  )}
                </View>
                {button("Save mix & start", saveSettings)}
                <Text style={styles.footnote}>
                  Your original ItaloVerse vocabulary and review history stay
                  separate.
                </Text>
              </>
            ) : (
              <>
                <Text style={styles.muted}>to {byId[selectedVerb].en}</Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 8, paddingVertical: 18 }}
                >
                  {Object.entries(labels).map(([id, t]) =>
                    chip(t.label, referenceTense === id, () =>
                      setReferenceTense(id),
                    ),
                  )}
                </ScrollView>
                {people.map((p, i) => {
                  const a = answersFor(byId[selectedVerb], referenceTense, i);
                  return (
                    <View key={i} style={styles.verbRow}>
                      <Text style={[styles.muted, { width: 75 }]}>
                        {referenceTense === "imperativo" && i === 2
                          ? "Lei · formal"
                          : p}
                      </Text>
                      <Text
                        selectable
                        style={[styles.rowTitle, { flex: 1, fontSize: 21 }]}
                      >
                        {a.join(" / ") || "—"}
                      </Text>
                      {a.length > 0 && (
                        <Pressable
                          onPress={() => speak(a[0])}
                          accessibilityLabel={"Listen to " + a[0]}
                          style={{ padding: 10 }}
                        >
                          <Text style={{ color: c.accent, fontSize: 20 }}>
                            ♫
                          </Text>
                        </Pressable>
                      )}
                    </View>
                  );
                })}
                <Text style={styles.body}>
                  Past participle: {byId[selectedVerb].participle}
                  {"\n"}Auxiliary: {byId[selectedVerb].aux}
                </Text>
                {button("Practise " + selectedVerb, () => {
                  const settings = { ...state.settings, verbs: [selectedVerb] };
                  commit({
                    ...live.current,
                    settings,
                    settingsAt: new Date().toISOString(),
                  });
                  setModal(null);
                  start(settings);
                  void sync();
                })}
              </>
            )}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}
function makeStyles(c: typeof light) {
  return StyleSheet.create({
    safe: { flex: 1 },
    header: {
      paddingHorizontal: 22,
      paddingTop: 8,
      paddingBottom: 16,
      borderBottomWidth: 1,
      borderBottomColor: c.border,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    brand: {
      fontFamily: Platform.OS === "ios" ? "Georgia" : undefined,
      fontSize: 24,
      color: c.text,
    },
    sync: { fontSize: 10, color: c.muted, marginTop: 6 },
    gear: { padding: 8 },
    content: { paddingHorizontal: 21, paddingTop: 22, paddingBottom: 35 },
    intro: { marginBottom: 25 },
    kicker: {
      fontSize: 9,
      letterSpacing: 1.6,
      fontWeight: "600",
      color: c.muted,
    },
    pageTitle: {
      fontFamily: Platform.OS === "ios" ? "Georgia" : undefined,
      fontSize: 33,
      lineHeight: 40,
      letterSpacing: -1,
      color: c.text,
      marginVertical: 12,
    },
    muted: { fontSize: 13, lineHeight: 21, color: c.muted },
    small: { fontSize: 11, lineHeight: 17, color: c.muted },
    body: { fontSize: 14, lineHeight: 23, color: c.muted, marginVertical: 13 },
    panel: {
      padding: 22,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 14,
      backgroundColor: c.surface,
      marginVertical: 12,
    },
    sectionTitle: {
      fontFamily: Platform.OS === "ios" ? "Georgia" : undefined,
      fontSize: 24,
      lineHeight: 30,
      color: c.text,
      marginTop: 15,
      marginBottom: 10,
    },
    button: {
      minHeight: 47,
      paddingVertical: 13,
      paddingHorizontal: 15,
      borderRadius: 9,
      alignItems: "center",
      justifyContent: "center",
      marginVertical: 7,
    },
    primary: { backgroundColor: c.accent },
    secondary: { backgroundColor: c.bg, borderWidth: 1, borderColor: c.border },
    buttonText: { fontSize: 13, fontWeight: "500" },
    chip: {
      paddingVertical: 10,
      paddingHorizontal: 13,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 8,
      backgroundColor: c.surface,
    },
    wrap: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
      marginVertical: 12,
    },
    sessionRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 11,
    },
    track: {
      height: 3,
      borderRadius: 3,
      backgroundColor: c.border,
      overflow: "hidden",
      marginBottom: 17,
    },
    studyCard: {
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 15,
      overflow: "hidden",
    },
    cardTop: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 18,
      paddingTop: 13,
    },
    badge: {
      fontSize: 11,
      color: c.accent,
      backgroundColor: c.soft,
      paddingHorizontal: 9,
      paddingVertical: 6,
      borderRadius: 5,
      alignSelf: "flex-start",
    },
    cardCenter: {
      paddingHorizontal: 20,
      paddingTop: 25,
      paddingBottom: 18,
      alignItems: "center",
      minHeight: 270,
    },
    verb: {
      fontFamily: Platform.OS === "ios" ? "Georgia" : undefined,
      fontSize: 44,
      color: c.text,
      letterSpacing: -1,
      marginTop: 17,
      marginBottom: 3,
    },
    person: {
      fontSize: 14,
      color: c.text,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 5,
      paddingVertical: 3,
      paddingHorizontal: 16,
      marginTop: 23,
      marginBottom: 10,
    },
    prompt: {
      fontSize: 12,
      lineHeight: 20,
      color: c.muted,
      textAlign: "center",
    },
    answer: {
      fontFamily: Platform.OS === "ios" ? "Georgia" : undefined,
      fontSize: 30,
      lineHeight: 39,
      color: c.accent,
      textAlign: "center",
      marginTop: 26,
    },
    answerHint: {
      fontSize: 11,
      lineHeight: 18,
      color: c.muted,
      textAlign: "center",
      marginTop: 14,
    },
    revealHint: {
      fontSize: 11,
      lineHeight: 20,
      color: c.muted,
      textAlign: "center",
      marginTop: 35,
      marginBottom: 10,
    },
    cardButtons: { paddingHorizontal: 18, flexDirection: "row", gap: 10 },
    link: { fontSize: 12, color: c.accent, textAlign: "center", padding: 14 },
    footnote: {
      fontSize: 11,
      lineHeight: 18,
      color: c.muted,
      marginVertical: 14,
    },
    input: {
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 9,
      padding: 14,
      fontSize: 16,
      color: c.text,
      marginVertical: 10,
    },
    tabs: {
      flexDirection: "row",
      borderTopWidth: 1,
      borderTopColor: c.border,
      backgroundColor: c.surface,
      paddingVertical: 8,
    },
    tab: { flex: 1, alignItems: "center", gap: 3, paddingVertical: 5 },
    verbRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingVertical: 16,
      borderBottomWidth: 1,
      borderBottomColor: c.border,
      gap: 8,
    },
    rowTitle: {
      fontFamily: Platform.OS === "ios" ? "Georgia" : undefined,
      fontSize: 24,
      lineHeight: 31,
      color: c.text,
    },
    example: {
      fontFamily: Platform.OS === "ios" ? "Georgia" : undefined,
      fontSize: 22,
      lineHeight: 30,
      color: c.accent,
      marginVertical: 12,
    },
    metrics: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
    metric: {
      width: "47%",
      padding: 20,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 12,
      backgroundColor: c.surface,
    },
    metricValue: {
      fontFamily: Platform.OS === "ios" ? "Georgia" : undefined,
      fontSize: 35,
      color: c.text,
      marginBottom: 8,
    },
    modalHeader: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      padding: 20,
      borderBottomWidth: 1,
      borderBottomColor: c.border,
    },
  });
}
