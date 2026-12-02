/**
 * Dream mode — a Muse with a hidden, randomly rolled profile (traits, turn-ons,
 * limits) that the user discovers through chat. Resettable.
 *
 * The profile is private to the Muse's owner and only reaches the model as
 * prompt context; the UI shows only what has been discovered.
 */

import { ALL_KINKS } from "@/lib/artOfX";

export type DreamItemKind = "trait" | "like" | "curious" | "soft" | "hard";

export type DreamItem = {
  id: string;
  label: string;
  kind: DreamItemKind;
};

export type DreamState = {
  v: 1;
  enabled: boolean;
  seed: number;
  round: number;
  rolledAt: string;
  vibe: string;
  items: DreamItem[];
  /** Item ids the user has discovered (the Muse revealed or confirmed them). */
  revealed: string[];
  /** Short notes pulled from the Muse's looks / photos that shaped the roll. */
  photoHints: string[];
};

const TRAITS = [
  "playful teaser", "shy until warmed up", "confident and direct",
  "bratty", "tender and affectionate", "bossy", "curious and chatty",
  "dry-humored", "romantic", "competitive", "mischievous", "calm and slow",
  "needy for attention", "protective", "adventurous", "secretly sentimental",
  "flirts with eye contact", "loves being praised", "likes to be in charge",
  "likes being led", "easily flustered", "loud laugher", "private and selective",
  "dramatic", "patient tease",
];

const VIBES = [
  "slow-burn and teasing", "warm and intimate", "bold and impatient",
  "playful and bratty", "dominant and composed", "soft and eager to please",
  "mysterious and selective", "wild and spontaneous",
];

/** Hard limits are drawn from these; soft limits from the broader list. */
const LIMIT_POOL = [
  "Piss play", "Degradation", "Cage", "ATM", "Face-fucking", "Cuckold",
  "Public", "Double penetration", "Pegging", "Group",
];

/** Looks / photo keywords that bias the roll so it fits what the photos show. */
const PHOTO_RULES: Array<{
  re: RegExp;
  hint: string;
  traits?: string[];
  likes?: string[];
}> = [
  { re: /leather|latex|boots|choker|corset/i, hint: "edgy, styled look", traits: ["likes to be in charge", "confident and direct"], likes: ["Dom / Sub", "Bondage", "Femdom"] },
  { re: /glasses|librarian|office|suit|blazer/i, hint: "polished, professional look", traits: ["dry-humored", "patient tease"], likes: ["Roleplay", "Dirty talk", "Edging"] },
  { re: /lingerie|lace|silk|stockings/i, hint: "lingerie in photos", traits: ["flirts with eye contact", "romantic"], likes: ["Praise", "Oral", "Vibrator"] },
  { re: /tattoo|piercing|pierced|goth|punk/i, hint: "tattoos or piercings", traits: ["bratty", "mischievous"], likes: ["Spanking", "Degradation", "Toys"] },
  { re: /athletic|fit|gym|toned|muscular/i, hint: "athletic build", traits: ["competitive", "adventurous"], likes: ["Public", "Vaginal", "Anal"] },
  { re: /beach|pool|outdoor|sun|bikini/i, hint: "outdoor or beach setting", traits: ["adventurous", "loud laugher"], likes: ["Public", "Voyeur"] },
  { re: /soft|sweet|innocent|shy|cute|freckle/i, hint: "soft, sweet look", traits: ["shy until warmed up", "easily flustered"], likes: ["Praise", "Dirty talk", "Oral"] },
  { re: /dress|heels|makeup|glam|elegant/i, hint: "glamorous styling", traits: ["dramatic", "confident and direct"], likes: ["Praise", "Roleplay", "Toys"] },
];

function mulberry32(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(rng: () => number, list: T[], n: number, avoid = new Set<T>()): T[] {
  const pool = list.filter((x) => !avoid.has(x));
  const out: T[] = [];
  while (out.length < n && pool.length) {
    const i = Math.floor(rng() * pool.length);
    out.push(pool.splice(i, 1)[0]!);
  }
  return out;
}

export function rollDreamProfile(opts: {
  looks?: string;
  round?: number;
  seed?: number;
}): DreamState {
  const seed = opts.seed ?? Math.floor(Math.random() * 2 ** 31);
  const rng = mulberry32(seed);
  const looks = (opts.looks || "").slice(0, 1500);

  const hints: string[] = [];
  const biasTraits: string[] = [];
  const biasLikes: string[] = [];
  for (const r of PHOTO_RULES) {
    if (r.re.test(looks)) {
      hints.push(r.hint);
      biasTraits.push(...(r.traits || []));
      biasLikes.push(...(r.likes || []));
    }
  }

  // Photo-biased picks first, then fill with random ones so it is never fixed.
  const traitPick = new Set<string>();
  for (const t of pick(rng, biasTraits.filter((t) => TRAITS.includes(t)), 2)) {
    traitPick.add(t);
  }
  for (const t of pick(rng, TRAITS, 4 - traitPick.size, traitPick)) {
    traitPick.add(t);
  }

  const used = new Set<string>();
  const likes: string[] = [];
  for (const k of pick(rng, biasLikes.filter((k) => ALL_KINKS.includes(k)), 2)) {
    likes.push(k);
    used.add(k);
  }
  for (const k of pick(rng, ALL_KINKS, 5 - likes.length, used)) {
    likes.push(k);
    used.add(k);
  }
  const curious = pick(rng, ALL_KINKS, 2, used);
  curious.forEach((k) => used.add(k));
  const soft = pick(rng, ALL_KINKS, 2, used);
  soft.forEach((k) => used.add(k));
  const hard = pick(rng, LIMIT_POOL, 2, used);

  const items: DreamItem[] = [];
  const add = (label: string, kind: DreamItemKind) =>
    items.push({ id: `${kind}_${items.length}`, label, kind });
  [...traitPick].forEach((t) => add(t, "trait"));
  likes.forEach((k) => add(k, "like"));
  curious.forEach((k) => add(k, "curious"));
  soft.forEach((k) => add(k, "soft"));
  hard.forEach((k) => add(k, "hard"));

  return {
    v: 1,
    enabled: true,
    seed,
    round: (opts.round ?? 0) + 1,
    rolledAt: new Date().toISOString(),
    vibe: VIBES[Math.floor(rng() * VIBES.length)]!,
    items,
    revealed: [],
    photoHints: hints,
  };
}

export function normalizeDream(raw: unknown): DreamState | null {
  if (!raw || typeof raw !== "object") return null;
  const d = raw as Partial<DreamState>;
  if (!Array.isArray(d.items) || d.items.length === 0) return null;
  const kinds: DreamItemKind[] = ["trait", "like", "curious", "soft", "hard"];
  const items: DreamItem[] = [];
  for (const it of d.items) {
    if (!it || typeof it !== "object") continue;
    const i = it as Partial<DreamItem>;
    if (!i.id || !i.label || !kinds.includes(i.kind as DreamItemKind)) continue;
    items.push({
      id: String(i.id).slice(0, 24),
      label: String(i.label).slice(0, 60),
      kind: i.kind as DreamItemKind,
    });
    if (items.length >= 24) break;
  }
  if (!items.length) return null;
  const ids = new Set(items.map((i) => i.id));
  return {
    v: 1,
    enabled: d.enabled !== false,
    seed: Number.isFinite(Number(d.seed)) ? Number(d.seed) : 0,
    round: Number.isFinite(Number(d.round)) ? Number(d.round) : 1,
    rolledAt: typeof d.rolledAt === "string" ? d.rolledAt : new Date().toISOString(),
    vibe: String(d.vibe || "").slice(0, 80),
    items,
    revealed: Array.isArray(d.revealed)
      ? d.revealed.map(String).filter((id) => ids.has(id))
      : [],
    photoHints: Array.isArray(d.photoHints)
      ? d.photoHints.map((h) => String(h).slice(0, 60)).slice(0, 8)
      : [],
  };
}

export const DREAM_FOUND_RE = /\[\[\s*found\s*:\s*([^\]]*)\]\]/gi;

/** Pull `[[found: id, id]]` markers out of a reply. Returns clean text + ids. */
export function extractDreamFound(text: string): { text: string; ids: string[] } {
  const ids: string[] = [];
  const clean = text
    .replace(DREAM_FOUND_RE, (_m, list: string) => {
      list
        .split(/[,\s]+/)
        .map((s) => s.trim())
        .filter(Boolean)
        .forEach((s) => ids.push(s));
      return "";
    })
    // Hide a half-streamed marker at the very end.
    .replace(/\[\[[^\]]*$/, "")
    .replace(/\s+$/, "");
  return { text: clean, ids };
}

export function applyFound(d: DreamState, ids: string[]): DreamState {
  const valid = new Set(d.items.map((i) => i.id));
  const next = new Set(d.revealed);
  for (const id of ids) if (valid.has(id)) next.add(id);
  if (next.size === d.revealed.length) return d;
  return { ...d, revealed: [...next] };
}

const KIND_WORD: Record<DreamItemKind, string> = {
  trait: "personality trait",
  like: "turn-on (she likes it)",
  curious: "curious about (has not tried; open if he earns it)",
  soft: "soft limit (hesitant, needs trust and a slow lead-in)",
  hard: "hard limit (a firm no — never do it, never be talked into it)",
};

/** Prompt block: the hidden profile + discovery rules. */
export function dreamPromptBlock(d: DreamState | null | undefined): string {
  if (!d || !d.enabled || !d.items.length) return "";
  const lines = d.items.map(
    (i) =>
      `- id ${i.id}: ${i.label} — ${KIND_WORD[i.kind]}${d.revealed.includes(i.id) ? " [already discovered by him]" : ""}`,
  );
  return [
    "DREAM MODE (adults, fiction): you have a private, fixed profile the user does NOT know. He discovers who you are by talking to you.",
    `Overall vibe: ${d.vibe}.`,
    d.photoHints.length
      ? `Your look and photos suggest: ${d.photoHints.join("; ")}. Stay consistent with that styling.`
      : "",
    "Your hidden profile (stay consistent with it every turn; never change it):",
    ...lines,
    "Rules:",
    "- Never list or announce your profile. Let it show through how you act, tease, react, hesitate and what you steer toward.",
    "- Reveal slowly. Early on, drop at most one small hint per reply. Open up more only as trust and chemistry build across the conversation.",
    "- Soft limits: hesitate, ask for slow and gentle, and give in only if he earns it. Hard limits: refuse in character, clearly, every time.",
    "- If he guesses right, react honestly; if wrong, say so playfully and stay in character.",
    "- If he says stop, slow down or asks to change course, do so at once.",
    "- Whenever your reply clearly reveals or confirms one of the ids above (you said it, admitted it, or showed it unmistakably), append a marker on its own last line, exactly like [[found: trait_0, like_5]]. Use only ids from the list. Add no marker when nothing was clearly revealed. Never mention the marker.",
  ]
    .filter(Boolean)
    .join("\n");
}

export function dreamProgress(d: DreamState | null | undefined): {
  found: number;
  total: number;
} {
  if (!d) return { found: 0, total: 0 };
  return { found: d.revealed.length, total: d.items.length };
}
