// One-off refactor: turn every hard-coded color in the app CSS into a role
// token with the original color as fallback:  #f8fafc  ->  var(--t-surface, #f8fafc)
// The default theme defines none of the --t-* tokens, so it renders exactly as
// before; a theme only has to set ~15 role tokens to restyle the whole app.
// Usage: node scripts/tokenize-colors.cjs [--dry]
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const files = ["styles.css", "zminutes-v2.css", "zminutes-layout.css", "zminutes-ui.css", "zminutes-polish.css", "zminutes-format.css"];
const dry = process.argv.includes("--dry");

function parse(c) {
  c = c.trim().toLowerCase();
  let r, g, b, a = 1;
  if (c[0] === "#") {
    let h = c.slice(1);
    if (h.length === 3 || h.length === 4) h = [...h].map((x) => x + x).join("");
    r = parseInt(h.slice(0, 2), 16); g = parseInt(h.slice(2, 4), 16); b = parseInt(h.slice(4, 6), 16);
    if (h.length === 8) a = parseInt(h.slice(6, 8), 16) / 255;
  } else {
    const n = c.match(/[\d.]+%?/g).map((x) => (x.endsWith("%") ? parseFloat(x) * 2.55 : parseFloat(x)));
    [r, g, b] = n; if (n.length > 3) a = c.includes("/") || n.length === 4 ? (n[3] > 1 ? n[3] / 255 : n[3]) : 1;
  }
  const max = Math.max(r, g, b) / 255, min = Math.min(r, g, b) / 255, l = (max + min) / 2;
  const d = max - min, s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (d) {
    const R = r / 255, G = g / 255, B = b / 255;
    h = max === R ? 60 * (((G - B) / d) % 6) : max === G ? 60 * ((B - R) / d + 2) : 60 * ((R - G) / d + 4);
    if (h < 0) h += 360;
  }
  return { h, s, l, a };
}

function family({ h, s }) {
  if (s < 0.2) return "neutral";
  if (h < 20 || h >= 335) return "danger";
  if (h < 55) return "warning";
  if (h < 170) return "success";
  if (h < 215) return "info";
  return "accent"; // violet / indigo brand
}

// prop group -> token name
function role(prop, color) {
  const c = parse(color), fam = family(c);
  if (/shadow/.test(prop)) return "--t-shadow";
  const bg = /^(background|background-color|fill)$/.test(prop) || prop === "background-image";
  const border = /^(border|border-(top|right|bottom|left)(-color)?|border-color|outline|outline-color|column-rule|text-decoration-color|caret-color|accent-color|stroke)$/.test(prop) || prop.startsWith("border");
  if (prop === "caret-color" || prop === "accent-color") return "--t-accent";
  const tint = fam === "accent" || fam === "info";
  if (bg) {
    if (c.a < 0.35) return tint || fam === "neutral" ? "--t-hover" : `--t-${fam}-soft`;
    if (c.l < 0.3 && (fam === "neutral" || tint)) return c.a < 0.9 ? "--t-overlay" : "--t-surface-inverse";
    if (fam === "neutral" || (tint && c.s < 0.6 && c.l >= 0.93)) {
      if (c.l >= 0.995) return "--t-surface";
      if (c.l >= 0.9) return "--t-surface-alt";
      if (c.l >= 0.5) return "--t-surface-strong";
      return "--t-surface-inverse";
    }
    if (c.l >= 0.85) return tint ? "--t-accent-soft" : `--t-${fam}-soft`;
    return tint ? "--t-accent" : `--t-${fam}`;
  }
  if (border) {
    if (c.l >= 0.75) return tint || fam === "neutral" ? "--t-border" : `--t-${fam}-soft`;
    if (fam === "neutral" || (tint && c.s < 0.4)) return "--t-border-strong";
    return tint ? "--t-accent" : `--t-${fam}`;
  }
  // text-like: color, -webkit-text-fill-color, etc.
  if (c.l >= 0.9) return fam === "neutral" || tint ? "--t-on-accent" : `--t-${fam}-soft`;
  if (fam === "neutral" || (tint && c.s < 0.5)) return c.l < 0.3 ? "--t-text" : "--t-text-muted";
  return tint ? "--t-accent-text" : `--t-${fam}`;
}

const COLOR = /#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|hsla?\([^)]*\)/g;
const stats = {}, samples = {};
for (const f of files) {
  const file = path.join(root, f);
  const src = fs.readFileSync(file, "utf8");
  let count = 0;
  // Only touch declarations (prop: value) outside custom-property definitions.
  const out = src.replace(/(^|[{;\s])([a-z-]+)(\s*:\s*)([^;{}]*?)(\s*(?:!important)?\s*)(?=;|})/gim, (m, pre, prop, colon, value, tail) => {
    if (prop.startsWith("--")) return m;
    if (!COLOR.test(value)) return m;
    COLOR.lastIndex = 0;
    // Skip colors already wrapped as a var() fallback.
    const next = value.replace(COLOR, (color, offset) => {
      const before = value.slice(0, offset);
      if (/var\(\s*--[\w-]+\s*,\s*$/.test(before)) return color;
      const token = role(prop.toLowerCase(), color);
      stats[token] = (stats[token] || 0) + 1;
      (samples[token] ??= new Set()).add(color.toLowerCase());
      count++;
      return `var(${token}, ${color})`;
    });
    return pre + prop + colon + next + tail;
  });
  console.log(`${f}: ${count} colors tokenized`);
  if (!dry) fs.writeFileSync(file, out);
}
console.log(Object.entries(stats).sort((a, b) => b[1] - a[1])
  .map(([k, v]) => `${v} ${k}  ${[...samples[k]].slice(0, 8).join(" ")}`).join("\n"));
