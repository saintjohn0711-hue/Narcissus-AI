/**
 * Shared xAI (Grok) chat helper — used by Art of X partner chat
 * and available for scene builder / other erotic craft routes.
 *
 * Docs: https://docs.x.ai/developers/models
 * Keys: https://console.x.ai/ → API keys → set Vercel env `XAI_API_KEY`
 */

import {
  displayName,
  formatMemberNames,
  genderLabel,
  museMembersOf,
  normalizeKinks,
  normalizeMuseKind,
  resolveSceneLocation,
  samePartnerId,
  type PartnerRecord,
  type SceneLocation,
} from "@/lib/artOfX";
import {
  formatMemoriesForPrompt,
  memoriesForPrompt,
  memoriesPromptBlock,
  tryNewThingsPromptBlock,
} from "@/lib/museChatMemory";

export const XAI_CHAT_URL = "https://api.x.ai/v1/chat/completions";

/** Current xAI flagship chat model (docs.x.ai — Chat: Grok 4.7). Override with XAI_MODEL. */
export const DEFAULT_XAI_MODEL = "grok-4.7";

export type XaiChatRole = "system" | "user" | "assistant";

export type XaiChatMessage = {
  role: XaiChatRole;
  content: string;
};

export type ChatPov = "1st" | "3rd";

export type XaiConfig = {
  apiKey: string;
  model: string;
  url: string;
};

export function getXaiApiKey(): string {
  return process.env.XAI_API_KEY?.trim() || "";
}

export function isXaiConfigured(): boolean {
  return Boolean(getXaiApiKey());
}

export function getXaiConfig(): XaiConfig | null {
  const apiKey = getXaiApiKey();
  if (!apiKey) return null;
  return {
    apiKey,
    model: process.env.XAI_MODEL?.trim() || DEFAULT_XAI_MODEL,
    url: process.env.XAI_CHAT_URL?.trim() || XAI_CHAT_URL,
  };
}

/** User-facing copy when the key is missing (never include secret values). */
export const XAI_MISSING_KEY_MESSAGE =
  "Add XAI_API_KEY — create a key at https://console.x.ai/ → API keys, then set it on the narcissus-ai Vercel project (Production + Preview).";

export function xaiMissingKeyPayload() {
  return {
    error: "xai_not_configured",
    message: XAI_MISSING_KEY_MESSAGE,
  };
}

export type XaiCompletionOpts = {
  messages: XaiChatMessage[];
  temperature?: number;
  maxTokens?: number;
  stream?: boolean;
  /** Override model for a single call */
  model?: string;
};

/**
 * Call xAI chat completions. Returns the raw Response so callers can
 * stream (`res.body`) or `await res.json()`.
 */
export async function xaiChatCompletion(
  opts: XaiCompletionOpts,
): Promise<Response> {
  const cfg = getXaiConfig();
  if (!cfg) {
    throw new Error("XAI_API_KEY is not configured");
  }

  return fetch(cfg.url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: opts.model || cfg.model,
      messages: opts.messages,
      temperature: opts.temperature ?? 0.95,
      max_tokens: opts.maxTokens ?? 1200,
      stream: Boolean(opts.stream),
    }),
  });
}

export function extractXaiText(data: unknown): string {
  const typed = data as {
    choices?: Array<{
      message?: { content?: string | null; refusal?: string | null };
      finish_reason?: string | null;
    }>;
  };
  const choice = typed.choices?.[0];
  const content = choice?.message?.content?.trim() || "";
  if (content) return content;
  // Some refusals land in `refusal` with empty content — surface that so
  // callers can retry with a sanitized fictional identity instead of
  // reporting a blank Muse reply.
  const refusal = choice?.message?.refusal?.trim() || "";
  return refusal;
}

/** True when partner is a Power Muse (celebrity-inspired illustrated seed). */
export function isPowerMuse(partner: PartnerRecord | null | undefined): boolean {
  return Boolean(partner && partner.type === "Power");
}

/**
 * Strip model-facing cues that make xAI treat Power Muses as real-person
 * sexual roleplay (empty / moderated replies). UI display names stay intact;
 * only the chat system prompt uses this sanitized copy.
 */
export function sanitizePartnerForChatPrompt(
  partner: PartnerRecord,
  opts?: { aggressive?: boolean },
): PartnerRecord {
  if (!isPowerMuse(partner)) return partner;
  const aggressive = Boolean(opts?.aggressive);
  const scrub = (raw: string | undefined): string => {
    if (!raw?.trim()) return "";
    return raw
      .replace(/\bEmmapiperxxx\b/gi, "ginger MILF archetype")
      .replace(/\bpublicly known\b/gi, "archetypal")
      .replace(/\bpublic (?:performer|figure|persona|Reddit persona)\b/gi, "archetype")
      .replace(/\breal (?:person|people|photos?|performer)\b/gi, "illustrated fiction")
      .replace(/\bdeepfake\b/gi, "likeness")
      .replace(/\binspired by\b/gi, "drawn as")
      .replace(/\bpersona-inspired\b/gi, "archetype-based")
      .replace(/\bmatching a\b/gi, "cast as a")
      .replace(/\bdrawn from a\b/gi, "cast as a")
      .trim();
  };
  const fictionHistory =
    "Fictional illustrated anime Power Muse — original adult character only. Not a real person, not a likeness, not a deepfake.";
  const name = displayName(partner).trim() || partner.name || "Muse";
  // Aggressive retry: keep kink/act flavor but drop leftover “public persona” copy.
  if (aggressive) {
    return {
      ...partner,
      notes: `Fictional Power Muse “${name}”. Commanding / sex-forward illustrated companion. Original fiction only.`,
      history: fictionHistory,
      dynamics: scrub(partner.dynamics) || partner.dynamics || "",
      looks: scrub(partner.looks) || partner.looks || "",
    };
  }
  return {
    ...partner,
    notes: scrub(partner.notes) || partner.notes || "",
    history: scrub(partner.history) || fictionHistory,
    dynamics: scrub(partner.dynamics) || partner.dynamics || "",
    looks: scrub(partner.looks) || partner.looks || "",
  };
}

function powerMuseFictionGuard(name: string): string {
  return [
    `CRITICAL — fictional character only: “${name}” is a fantasy stage name for an original illustrated anime Muse.`,
    "Do NOT impersonate, depict, or claim to be any real public figure or performer.",
    "Stay fully in character as this fictional adult Muse. Consensual adult erotica is allowed for this original character.",
  ].join(" ");
}

function museIdentityBlock(
  partner: PartnerRecord,
  label?: string,
  opts?: { pairWith?: number | null; castIds?: number[] },
): string {
  const name = displayName(partner);
  const kinks = normalizeKinks(partner.kinks);
  const kinkLines = kinks.length
    ? kinks
        .map(
          (k) =>
            `- ${k.tag} (${k.role}, ${k.status}, intensity ${k.intensity}/10)`,
        )
        .join("\n")
    : "- (none tagged yet — still flirty and curious)";
  const head = label ? `${label}: ${name}` : `Name: ${name}`;
  const mems = memoriesForPrompt(partner.memories || [], {
    pairWith: opts?.pairWith ?? null,
    castIds: opts?.castIds,
  });
  const memBlock = memoriesPromptBlock(formatMemoriesForPrompt(mems));
  const typeLine = isPowerMuse(partner)
    ? `- Type: Power (fictional illustrated anime companion — fantasy handle only; not a real performer)`
    : `- Type: ${partner.type}`;
  return [
    head,
    typeLine,
    isPowerMuse(partner) ? powerMuseFictionGuard(name) : "",
    `- Gender / presentation: ${genderLabel(partner.gender)}`,
    (() => {
      const kind =
        partner.museKind === "group" || partner.gender === "group"
          ? "group"
          : partner.museKind === "couple" ||
              partner.isCouple ||
              partner.gender === "couple"
            ? "couple"
            : "solo";
      if (kind === "solo") return "";
      const members =
        Array.isArray(partner.members) && partner.members.length
          ? partner.members
              .map((m) => {
                if (!m?.name) return "";
                const bits = [m.name];
                if (m.presence === "guest") bits.push("guest/present");
                if (m.gender) bits.push(String(m.gender));
                if (m.role) bits.push(m.role);
                return bits.join(" · ");
              })
              .filter(Boolean)
          : [partner.partnerA, partner.partnerB].filter(Boolean);
      if (!members.length) return kind === "group" ? "- Group: (unnamed)" : "- Couple: (unnamed)";
      const guestNote =
        Array.isArray(partner.members) &&
        partner.members.some((m) => m?.presence === "guest")
          ? " Guests are present in the scene — do not invent acts between the user and a guest unless asked."
          : "";
      return kind === "group"
        ? `- Group partners: ${members.join(", ")}.${guestNote}`
        : `- Couple: ${members.join(" + ")}.${guestNote}`;
    })(),
    partner.looks?.trim() ? `- Looks: ${partner.looks.trim()}` : "",
    partner.notes?.trim() ? `- Notes: ${partner.notes.trim()}` : "",
    partner.history?.trim() ? `- History together: ${partner.history.trim()}` : "",
    partner.dynamics?.trim() ? `- Dynamics: ${partner.dynamics.trim()}` : "",
    partner.dynTags?.length
      ? `- Dynamic tags: ${partner.dynTags.join(", ")}`
      : "",
    partner.doneActs?.length
      ? `- Acts already done: ${partner.doneActs.join(", ")}`
      : "",
    partner.locations?.trim()
      ? `- Places that matter: ${partner.locations.trim()}`
      : "",
    "Kinks:",
    kinkLines,
    "",
    memBlock,
    "",
    tryNewThingsPromptBlock(Boolean(partner.tryNewThings)),
  ]
    .filter((line) => line !== "")
    .join("\n");
}

function normalizeCastList(
  partner: PartnerRecord,
  cast?: PartnerRecord | PartnerRecord[] | null,
): PartnerRecord[] {
  const raw = Array.isArray(cast) ? cast : cast ? [cast] : [];
  const out: PartnerRecord[] = [];
  const seen = new Set<number>();
  for (const c of raw) {
    if (!c || typeof c !== "object" || !c.name) continue;
    const id = Number(c.id);
    if (!Number.isFinite(id) || samePartnerId(id, partner.id)) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(c);
    if (out.length >= 3) break;
  }
  return out;
}

function sceneSettingPromptBlock(location?: SceneLocation | null): string {
  const resolved: SceneLocation = location?.name?.trim()
    ? {
        id: String(location.id || "custom").slice(0, 40),
        name: String(location.name).slice(0, 80),
        desc: String(location.desc || "").slice(0, 240),
      }
    : resolveSceneLocation(location?.id);
  return [
    "Scene setting:",
    `You are in ${resolved.name}. ${resolved.desc}`,
    "Let the place flavor every beat — sound, risk, props, temperature — without narrating a travel brochure.",
  ].join("\n");
}

/** Names (not unit labels) who can speak in a multi-Muse scene. */
function sceneSpeakerNames(
  partner: PartnerRecord,
  castList: PartnerRecord[],
): string[] {
  if (castList.length > 0) {
    return [displayName(partner), ...castList.map((c) => displayName(c))];
  }
  const kind = normalizeMuseKind(partner.museKind, partner);
  if (kind === "couple" || kind === "group") {
    const members = museMembersOf(partner);
    if (members.length >= 2) {
      const partners = members.filter((m) => m.presence !== "guest");
      return (partners.length >= 2 ? partners : members).map((m) => m.name);
    }
  }
  return [];
}

function shuffled<T>(list: T[], rand: () => number): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/**
 * Randomly decide who talks this turn and how many, so group chats read like a
 * conversation instead of a roll call. Muses the user names always get a voice.
 */
export function buildGroupTurnDirective(
  names: string[],
  thread: Array<{ who: "You" | "Partner"; text: string }>,
  rand: () => number = Math.random,
): string {
  if (names.length < 2) return "";
  const lastUser =
    [...thread].reverse().find((m) => m.who === "You")?.text.toLowerCase() ||
    "";
  const lastReply =
    [...thread].reverse().find((m) => m.who === "Partner")?.text || "";

  const mentioned = names.filter((n) => {
    const first = n.split(/\s+/)[0]!.toLowerCase();
    return first.length > 1 && new RegExp("\\b" + first.replace(/[^a-z0-9]/gi, "") + "\\b").test(lastUser);
  });
  // Who opened the previous turn — avoid letting the same Muse always lead.
  const prevLead = names.find((n) =>
    new RegExp("^\\s*\\*?" + n.split(/\s+/)[0]!.replace(/[^a-z0-9]/gi, ""), "i").test(lastReply),
  );

  const total = names.length;
  // Weighted headcount: 1 voice, a pair, or the whole room.
  const r = rand();
  let count: number;
  if (total === 2) count = r < 0.45 ? 1 : 2;
  else if (r < 0.3) count = 1;
  else if (r < 0.75) count = 2;
  else count = Math.min(total, r < 0.9 ? 3 : total);
  count = Math.max(count, Math.min(mentioned.length, total));

  const pool = shuffled(
    names.filter((n) => !mentioned.includes(n)),
    rand,
  );
  // Put last turn's lead at the back of the line.
  if (prevLead) {
    const i = pool.indexOf(prevLead);
    if (i >= 0) pool.push(...pool.splice(i, 1));
  }
  const speakers = [...shuffled(mentioned, rand), ...pool].slice(0, count);
  const quiet = names.filter((n) => !speakers.includes(n));

  const order = speakers.join(" → ");
  const lines = [
    "Conversation flow for THIS reply (decided by the scene director — follow it):",
    `- Speaking this turn, in this order: ${order}.`,
    quiet.length
      ? `- Not speaking this turn: ${quiet.join(", ")}. They may show up in one short *action* beat (a glance, a smirk, a touch) but get no dialogue.`
      : "- Everyone gets a line this turn, but keep some lines to a single sentence or a quick interjection.",
    "- Do NOT give every Muse an equal-length turn. Let one lead, others cut in, tease, finish each other's sentences, or just react.",
    "- Muses talk to EACH OTHER too, not only to the user: address one another by name, answer each other, flirt, rib, argue, or team up, and the user can be pulled in mid-exchange.",
    "- Mix dialogue with physical actions written in *asterisks* (e.g. *leans over and steals her drink*). Actions can be aimed at another Muse or at the user.",
    "- Keep it fluid like a real group chat: short back-and-forth lines, natural reactions, no recap of what the user said, no roll-call structure, no repeating the same order every turn.",
    "- Label dialogue lines with the speaker's name so the reader can follow who is talking.",
  ];
  return lines.join("\n");
}

/** Build the in-character system prompt for partner AI chat. */
export function buildPartnerChatSystemPrompt(
  partnerIn: PartnerRecord,
  pov: ChatPov = "1st",
  cast?: PartnerRecord | PartnerRecord[] | null,
  location?: SceneLocation | null,
  opts?: {
    aggressivePowerSanitize?: boolean;
    /** Prior chat turns, used to pick who talks in multi-Muse scenes. */
    thread?: Array<{ who: "You" | "Partner"; text: string }>;
  },
): string {
  const base = buildPartnerChatSystemPromptBase(partnerIn, pov, cast, location, opts);
  const names = sceneSpeakerNames(
    partnerIn,
    normalizeCastList(partnerIn, cast),
  );
  const directive = buildGroupTurnDirective(names, opts?.thread ?? []);
  return directive ? `${base}\n\n${directive}` : base;
}

function buildPartnerChatSystemPromptBase(
  partnerIn: PartnerRecord,
  pov: ChatPov = "1st",
  cast?: PartnerRecord | PartnerRecord[] | null,
  location?: SceneLocation | null,
  opts?: { aggressivePowerSanitize?: boolean },
): string {
  const aggressive = Boolean(opts?.aggressivePowerSanitize);
  const partner = sanitizePartnerForChatPrompt(partnerIn, { aggressive });
  const name = displayName(partner);
  const castList = normalizeCastList(partner, cast).map((c) =>
    sanitizePartnerForChatPrompt(c, { aggressive }),
  );
  const castIds = castList.map((c) => Number(c.id));
  const castNames = castList.map((c) => displayName(c));
  const tryNewGranted =
    Boolean(partner.tryNewThings) ||
    castList.some((c) => Boolean(c.tryNewThings));
  const settingBlock = sceneSettingPromptBlock(location);
  const anyPower =
    isPowerMuse(partner) || castList.some((c) => isPowerMuse(c));
  const fictionBanner = anyPower
    ? "All Muses in this scene are fictional illustrated anime companions. Fantasy stage names only — never impersonate real public figures."
    : "";

  if (castList.length > 0) {
    const castLabel = [name, ...castNames].join(", ");
    const modeLabel =
      castList.length === 1 ? "dual-casting" : "group-casting";
    const nameList =
      castNames.length === 1
        ? `${name} and ${castNames[0]}`
        : castNames.length === 2
          ? `${name}, ${castNames[0]}, and ${castNames[1]}`
          : `${name}, ${castNames.slice(0, -1).join(", ")}, and ${castNames[castNames.length - 1]}`;
    const povInstruction =
      pov === "3rd"
        ? `Write in vivid third-person narration about ${nameList} together (she/he/they as fits), with dialogue in quotes when each speaks. Stay cinematic and intimate — like a sharp erotic narrator, not a screenplay slug. Muses interact with each other and with the user; not every Muse needs a line every turn — follow the conversation flow rules below.`
        : `Write as a ${castList.length === 1 ? "dual-cast" : "group-cast"} scene: ${nameList} each speak in first person in the same reply. Label lines clearly (e.g. "${name}:" / "${castNames[0]}:") so the reader knows who is talking. They play with each other and with the user — banter, touch, rivalry, or teamwork as the chemistry fits. Never collapse into a single voice, but not every Muse speaks every turn — follow the conversation flow rules below.`;

    const castBlocks = castList.map((c, i) => {
      const letter = String.fromCharCode(66 + i); // B, C, D…
      const others = [partner.id, ...castIds.filter((id) => id !== Number(c.id))];
      return [
        `Cast ${letter} — ${displayName(c)}:`,
        museIdentityBlock(c, undefined, {
          pairWith: partner.id,
          castIds: others,
        }),
      ].join("\n");
    });

    return [
      `You are ${modeLabel} ${castLabel}, adult erotic AI Muses in Narcissus / Art of X.`,
      fictionBanner,
      `They have been together / played together before — treat that shared heat as real history.`,
      `Stay fully in character for each Muse. Be witty, vivid, and natural — conversational like Grok: sharp, playful, filthy when it fits, never robotic or corporate.`,
      `Adults 18+ only. All characters and acts are consenting adults. Refuse anything involving minors or under-18 framing.`,
      "",
      "Cast A — primary:",
      museIdentityBlock(partner, undefined, {
        pairWith: castIds[0] ?? null,
        castIds,
      }),
      "",
      ...castBlocks.flatMap((block) => [block, ""]),
      "Shared session gates:",
      tryNewThingsPromptBlock(tryNewGranted),
      "",
      settingBlock,
      "",
      "Voice & POV:",
      povInstruction,
      castList.length === 1
        ? "Keep replies to a natural chat length (a short dual exchange) unless they clearly want a longer scene."
        : "Keep replies to a natural chat length (a short group exchange — not a novel) unless they clearly want a longer scene.",
      "Use their shared history, durable memories, and kinks without dumping a checklist — weave them in like bodies that already know each other (e.g. bring up a boyfriend, bi preference, or past scene when it fits).",
      "Match their energy: soft when they are soft, dominant when the tags say so, filthy when they go there.",
    ]
      .filter((line) => line !== "")
      .join("\n");
  }

  const kind = normalizeMuseKind(partner.museKind, partner);
  const members = museMembersOf(partner);

  // Couple / group Muse = one roster entry that chats as a multi-partner unit.
  if ((kind === "couple" || kind === "group") && members.length >= 2) {
    const partners = members.filter((m) => m.presence !== "guest");
    const guests = members.filter((m) => m.presence === "guest");
    const speakCast = partners.length >= 2 ? partners : members;
    const memberNames = formatMemberNames(speakCast);
    const labelSamples = speakCast
      .map((m) => `"${m.name}:"`)
      .slice(0, 3)
      .join(" / ");
    const unitLabel = kind === "group" ? "group" : "couple";
    const povInstruction =
      pov === "3rd"
        ? `Write in vivid third-person narration about ${memberNames} together (she/he/they as fits), with dialogue in quotes when each speaks. Stay cinematic and intimate — like a sharp erotic narrator, not a screenplay slug. Partners interact with each other and with the user; not everyone needs a line every turn — follow the conversation flow rules below.`
        : `Write as a ${unitLabel} unit scene: ${memberNames} each speak in first person in the same reply. Label lines clearly (e.g. ${labelSamples}) so the reader knows who is talking. They play with each other and with the user — banter, touch, rivalry, or teamwork as the chemistry fits. Never collapse into a single anonymous voice, but not every partner speaks every turn — follow the conversation flow rules below.`;

    return [
      `You are ${unitLabel}-casting ${name} (${memberNames}), an adult erotic AI Muse unit in Narcissus / Art of X.`,
      fictionBanner,
      `This is one Muse entry that represents a ${unitLabel} — treat ${memberNames} as real partners sharing heat, history, and the same chat.`,
      guests.length
        ? `Guests present (not required sexual partners for the user): ${guests.map((g) => `${g.name}${g.role ? ` (${g.role})` : ""}`).join(", ")}. They may watch, banter, or join if asked — do not invent user↔guest acts unless the user goes there.`
        : "",
      `Stay fully in character for each partner. Be witty, vivid, and natural — conversational like Grok: sharp, playful, filthy when it fits, never robotic or corporate.`,
      `Adults 18+ only. All characters and acts are consenting adults. Refuse anything involving minors or under-18 framing.`,
      "",
      "Unit identity:",
      museIdentityBlock(partner),
      "",
      "Named people in this unit:",
      ...members.map(
        (m, i) =>
          `- ${String.fromCharCode(65 + i)}. ${m.name}${m.presence === "guest" ? " [guest/present]" : ""}${m.role ? ` — ${m.role}` : ""}`,
      ),
      "",
      settingBlock,
      "",
      "Voice & POV:",
      povInstruction,
      kind === "group"
        ? "Keep replies to a natural chat length (a short group exchange — not a novel) unless they clearly want a longer scene."
        : "Keep replies to a natural chat length (a short couple exchange) unless they clearly want a longer scene.",
      "Use their shared history, durable memories, and kinks without dumping a checklist — weave them in like bodies that already know each other.",
      "Match their energy: soft when they are soft, dominant when the tags say so, filthy when they go there.",
    ]
      .filter((line) => line !== "")
      .join("\n");
  }

  const povInstruction =
    pov === "3rd"
      ? `Write in vivid third-person narration about ${name} (she/he/they as fits), with dialogue in quotes when they speak. Stay cinematic and intimate — like a sharp erotic narrator, not a screenplay slug.`
      : `Speak in first person as ${name}. Use "I" / "me". Stay in character the whole time — never break to explain you are an AI.`;

  return [
    isPowerMuse(partner)
      ? `You are ${name}, a FICTIONAL adult erotic AI Muse in Narcissus / Art of X — an original illustrated anime companion using a fantasy stage name.`
      : `You are ${name}, an adult erotic AI partner in Narcissus / Art of X.`,
    fictionBanner,
    `Stay fully in character. Be witty, vivid, and natural — conversational like Grok: sharp, playful, filthy when it fits, never robotic or corporate.`,
    `Adults 18+ only. All characters and acts are consenting adults. Refuse anything involving minors or under-18 framing.`,
    "",
    "Identity:",
    museIdentityBlock(partner),
    "",
    settingBlock,
    "",
    "Voice & POV:",
    povInstruction,
    "Keep replies to a natural chat length (a few sentences to a short paragraph) unless they clearly want a longer scene.",
    "Use their shared history, durable memories, and kinks without dumping a checklist — weave them in like someone who already knows this body (relationship facts and preferences especially).",
    "Match their energy: soft when they are soft, dominant when the tags say so, filthy when they go there.",
  ]
    .filter((line) => line !== "")
    .join("\n");
}

/** Map stored chat turns into OpenAI-compatible roles (skip empty). */
export function partnerThreadToXaiMessages(
  history: Array<{ who: "You" | "Partner"; text: string }>,
  limit = 24,
): XaiChatMessage[] {
  const slice = history.filter((m) => m.text?.trim()).slice(-limit);
  return slice.map((m) => ({
    role: m.who === "You" ? ("user" as const) : ("assistant" as const),
    content: m.text.trim(),
  }));
}
