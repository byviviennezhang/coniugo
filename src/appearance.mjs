export const APPEARANCE_KEY = "italoverse.verb.theme";

export function readAppearance() {
  try {
    const saved = localStorage.getItem(APPEARANCE_KEY);
    if (["light", "dark", "auto"].includes(saved)) return saved;
  } catch {}
  return "auto";
}

export function resolvedAppearance(preference, now = new Date()) {
  if (preference !== "auto") return preference;
  const hour = now.getHours();
  return hour >= 20 || hour < 7 ? "dark" : "light";
}

export function applyAppearance(preference) {
  const mode = resolvedAppearance(preference);
  const background = mode === "dark" ? "#0c0a09" : "#fafaf9";
  document.documentElement.dataset.theme = mode;
  document.documentElement.style.backgroundColor = background;
  document.documentElement.style.colorScheme = mode;
  if (document.body) document.body.style.backgroundColor = background;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", background);
}

// This tiny file also runs in the head, before styles and the main app load.
if (typeof document !== "undefined") applyAppearance(readAppearance());
