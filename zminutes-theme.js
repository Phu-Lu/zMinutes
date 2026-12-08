/* Per-device look: Default, Retro 95 or Terminal.
   index.html sets data-theme before first paint; this file wires the
   Settings → Appearance picker and redraws theme-specific icons. */
(() => {
  const KEY = "zminutes-theme";
  const THEMES = {
    default: { label: "Default", note: "Clean and light", color: "#7360f2" },
    retro95: { label: "Retro 95", note: "Bevelled windows, pixel icons", color: "#008080" },
    terminal: { label: "Terminal", note: "Dark, monospace, green prompt", color: "#0b0f0c" },
  };
  const read = () => {
    try { const value = localStorage.getItem(KEY); return THEMES[value] ? value : "default"; } catch { return "default"; }
  };
  const apply = (name) => {
    const root = document.documentElement;
    if (name === "default") root.removeAttribute("data-theme");
    else root.dataset.theme = name;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEMES[name].color);
  };
  const paintPicker = () => {
    const current = read();
    document.querySelectorAll("[data-theme-choice]").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.themeChoice === current));
    });
  };
  const set = (name) => {
    if (!THEMES[name]) name = "default";
    try { name === "default" ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, name); } catch {}
    apply(name);
    paintPicker();
    window.ZMIcons?.refresh();
    window.dispatchEvent(new CustomEvent("zminutes:themechange", { detail: { theme: name } }));
  };
  const picker = document.getElementById("themePicker");
  if (picker) {
    picker.innerHTML = Object.entries(THEMES)
      .map(([id, theme]) => `<button type="button" class="theme-card" data-theme-choice="${id}" aria-pressed="false"><span class="theme-swatch" data-swatch="${id}" aria-hidden="true"><i></i><i>${id === "terminal" ? "$ zminutes\n> _" : ""}</i></span><strong>${theme.label}</strong><small>${theme.note}</small></button>`)
      .join("");
    picker.addEventListener("click", (event) => {
      const button = event.target.closest("[data-theme-choice]");
      if (button) set(button.dataset.themeChoice);
    });
  }
  apply(read());
  paintPicker();
  window.ZMTheme = { get: read, set, list: () => Object.keys(THEMES), label: (name) => THEMES[name]?.label || name };
})();
