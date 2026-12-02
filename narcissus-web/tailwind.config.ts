import type { Config } from "tailwindcss";
import plugin from "tailwindcss/plugin";
import fs from "node:fs";
import path from "node:path";

/**
 * Tailwind v3 silently drops opacity modifiers on CSS-variable colors, e.g.
 * `border-[var(--glow)]/30` or `bg-[var(--accent)]/20`. The app uses these
 * everywhere, so borders fell back to white and tinted backgrounds vanished.
 * This plugin scans the source for those exact classes and emits them with
 * `color-mix`, so the UI renders the way it was designed.
 */
const ALPHA_VAR_CLASS =
  /\b(border|bg|text|ring)-\[var\((--[a-z0-9-]+)\)\]\/(\d{1,3})\b/g;

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(tsx?|jsx?|mdx?)$/.test(entry.name)) out.push(full);
  }
  return out;
}

function alphaVarUtilities() {
  const utilities: Record<string, Record<string, string>> = {};
  const props: Record<string, string> = {
    border: "border-color",
    bg: "background-color",
    text: "color",
    ring: "--tw-ring-color",
  };
  for (const file of walk(path.join(process.cwd(), "src"))) {
    const src = fs.readFileSync(file, "utf8");
    for (const m of src.matchAll(ALPHA_VAR_CLASS)) {
      const [, kind, cssVar, alpha] = m;
      const pct = Number(alpha);
      if (pct < 0 || pct > 100) continue;
      const selector = `.${kind}-\\[var\\(${cssVar}\\)\\]\\/${alpha}`;
      utilities[selector] = {
        [props[kind!]!]: `color-mix(in srgb, var(${cssVar}) ${pct}%, transparent)`,
      };
    }
  }
  return utilities;
}

export default {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        background: "var(--background)",
        foreground: "var(--foreground)",
      },
    },
  },
  plugins: [
    plugin(({ addUtilities }) => {
      addUtilities(alphaVarUtilities());
    }),
  ],
} satisfies Config;
