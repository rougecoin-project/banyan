export const THEMES = [
  { id: "jade", name: "Jade", note: "Default · soft green", swatch: ["#eef4f1", "#0e5a47"] },
  { id: "yin", name: "Yin", note: "Light", swatch: ["#ffffff", "#141416"] },
  { id: "yang", name: "Yang", note: "Dark", swatch: ["#000000", "#f5f5f7"] },
  { id: "stone", name: "Stone", note: "Warm neutral", swatch: ["#f3efe8", "#2b2723"] },
  { id: "ocean", name: "Ocean", note: "Calm blue", swatch: ["#eef3f9", "#0b3a6e"] },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];
const KEY = "banyan.theme";

export function getTheme(): ThemeId {
  const v = localStorage.getItem(KEY);
  return (THEMES.find(t => t.id === v)?.id ?? "jade") as ThemeId;
}

export function applyTheme(id: ThemeId) {
  localStorage.setItem(KEY, id);
  document.documentElement.dataset.theme = id;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", getComputedStyle(document.documentElement).getPropertyValue("--bg").trim());
}
