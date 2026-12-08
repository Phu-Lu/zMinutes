/* Settings tabs: General · AI · Sync · Data. Only one panel is shown at a
   time; the last tab is remembered for this browser session. Any code that
   needs a specific control calls ZM.settingsTab(name) or ZMSettings.reveal(el). */
(() => {
  const A = ZM;
  const KEY = "zminutes-settings-tab";
  const tabs = [...document.querySelectorAll("[data-settings-tab]")];
  const panels = [...document.querySelectorAll("[data-settings-panel]")];
  if (!tabs.length) return;
  const names = tabs.map((tab) => tab.dataset.settingsTab);
  const select = (name, { focus = false } = {}) => {
    if (!names.includes(name)) name = names[0];
    for (const tab of tabs) {
      const on = tab.dataset.settingsTab === name;
      tab.setAttribute("aria-selected", String(on));
      tab.tabIndex = on ? 0 : -1;
      if (on && focus) tab.focus();
    }
    for (const panel of panels) panel.hidden = panel.dataset.settingsPanel !== name;
    try { sessionStorage.setItem(KEY, name); } catch {}
    return name;
  };
  const reveal = (element) => {
    const panel = element?.closest?.("[data-settings-panel]");
    if (panel) select(panel.dataset.settingsPanel);
  };
  document.querySelector(".settings-tabs").addEventListener("click", (event) => {
    const tab = event.target.closest("[data-settings-tab]");
    if (tab) select(tab.dataset.settingsTab);
  });
  // Arrow keys move between tabs (WAI-ARIA tabs pattern).
  document.querySelector(".settings-tabs").addEventListener("keydown", (event) => {
    const index = tabs.indexOf(document.activeElement);
    if (index < 0) return;
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (event.key === "Home" || event.key === "End" || step) {
      event.preventDefault();
      const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : (index + step + tabs.length) % tabs.length;
      select(names[next], { focus: true });
    }
  });
  // Show on the Data tab how many things wait for review there.
  const badge = document.getElementById("settingsDataBadge");
  const countOf = (id) => Number(document.getElementById(id)?.textContent || 0) || 0;
  const paintBadge = () => {
    const total = countOf("conflictCount") + countOf("recordingRecoveryCount");
    badge.hidden = !total;
    badge.textContent = total ? String(total) : "";
  };
  for (const id of ["conflictCount", "recordingRecoveryCount"]) {
    const node = document.getElementById(id);
    if (node) new MutationObserver(paintBadge).observe(node, { childList: true, characterData: true, subtree: true });
  }
  paintBadge();
  let saved = null;
  try { saved = sessionStorage.getItem(KEY); } catch {}
  select(saved || "general");
  A.settingsTab = (name) => select(name);
  window.ZMSettings = { select, reveal, tabs: () => names.slice() };
})();
