/**
 * Time awareness for Muse chat.
 *
 * The browser sends its local clock + timezone with every message; the server
 * turns that into a short prompt block so the Muse knows the date, the time of
 * day, how long it has been, and whether this is a fresh conversation.
 * Session boundaries ("new conversation") are stored per thread on this device.
 */

export type ChatClockMode =
  | "first_ever" // no earlier messages with this Muse
  | "same_day" // continuing today's conversation
  | "new_day_continue" // new day, user chose to pick the old conversation back up
  | "new_day_fresh"; // new day / new conversation — start clean

export type ChatClock = {
  nowIso: string;
  tz: string;
  mode: ChatClockMode;
  /** ISO time of the last message in the active conversation, if any. */
  lastMessageAt: string | null;
};

export type ChatSessionPref = {
  /** Messages before this ISO time belong to an earlier conversation. */
  startedAt?: string;
  /** YYYY-MM-DD the user chose "Continue" for. */
  continuedDay?: string;
};

const SESSION_STORAGE_KEY = "narcissus_chat_session_v1";

export function localDayKey(d: Date | string, tz?: string): string {
  const date = typeof d === "string" ? new Date(d) : d;
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

export function loadSessionPrefs(): Record<string, ChatSessionPref> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : {};
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, ChatSessionPref>)
      : {};
  } catch {
    return {};
  }
}

export function saveSessionPrefs(prefs: Record<string, ChatSessionPref>) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // storage full / private mode — prefs just won't persist
  }
}

type Timed = { at: string };

/** Messages that belong to the active conversation. */
export function messagesInSession<T extends Timed>(
  messages: T[],
  pref?: ChatSessionPref,
): T[] {
  if (!pref?.startedAt) return messages;
  return messages.filter((m) => m.at >= pref.startedAt!);
}

/**
 * True when the active conversation's last message is from an earlier day and
 * the user hasn't yet chosen to continue or start fresh today.
 */
export function needsNewDayChoice(
  sessionMessages: Timed[],
  pref: ChatSessionPref | undefined,
  now: Date = new Date(),
): boolean {
  const last = sessionMessages[sessionMessages.length - 1];
  if (!last) return false;
  const today = localDayKey(now);
  if (localDayKey(last.at) === today) return false;
  return pref?.continuedDay !== today;
}

export function computeChatClock(
  allMessages: Timed[],
  sessionMessages: Timed[],
  now: Date = new Date(),
): ChatClock {
  const tz = browserTimeZone();
  const lastSession = sessionMessages[sessionMessages.length - 1];
  let mode: ChatClockMode;
  if (allMessages.length === 0) mode = "first_ever";
  else if (!lastSession) mode = "new_day_fresh";
  else if (localDayKey(lastSession.at, tz) !== localDayKey(now, tz))
    mode = "new_day_continue";
  else mode = "same_day";
  return {
    nowIso: now.toISOString(),
    tz,
    mode,
    lastMessageAt: lastSession?.at ?? null,
  };
}

/** Friendly divider label: Today / Yesterday / Mon, Nov 30. */
export function dayLabel(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  const key = localDayKey(d);
  if (key === localDayKey(now)) return "Today";
  const y = new Date(now);
  y.setDate(y.getDate() - 1);
  if (key === localDayKey(y)) return "Yesterday";
  return d.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}),
  });
}

// ---------------------------------------------------------------------------
// Server side
// ---------------------------------------------------------------------------

export function parseChatClock(raw: unknown): ChatClock | null {
  if (!raw || typeof raw !== "object") return null;
  const c = raw as Partial<ChatClock>;
  const now = typeof c.nowIso === "string" ? new Date(c.nowIso) : null;
  if (!now || Number.isNaN(now.getTime())) return null;
  // Reject wildly wrong clocks (more than a day off the server).
  if (Math.abs(now.getTime() - Date.now()) > 36 * 3600 * 1000) return null;
  const modes: ChatClockMode[] = [
    "first_ever",
    "same_day",
    "new_day_continue",
    "new_day_fresh",
  ];
  const mode = modes.includes(c.mode as ChatClockMode)
    ? (c.mode as ChatClockMode)
    : "same_day";
  let tz = typeof c.tz === "string" ? c.tz.slice(0, 64) : "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
  } catch {
    tz = "UTC";
  }
  const last =
    typeof c.lastMessageAt === "string" &&
    !Number.isNaN(new Date(c.lastMessageAt).getTime())
      ? c.lastMessageAt
      : null;
  return { nowIso: now.toISOString(), tz, mode, lastMessageAt: last };
}

function partOfDay(hour: number): string {
  if (hour < 5) return "the middle of the night";
  if (hour < 12) return "morning";
  if (hour < 17) return "afternoon";
  if (hour < 21) return "evening";
  return "late at night";
}

function gapPhrase(ms: number): string {
  const min = Math.round(ms / 60000);
  if (min < 2) return "moments ago";
  if (min < 60) return `${min} minutes ago`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `about ${hr} hour${hr === 1 ? "" : "s"} ago`;
  const days = Math.round(hr / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

/** System-prompt block that makes the Muse aware of the real date and time. */
export function chatClockPromptBlock(clock: ChatClock | null): string {
  if (!clock) return "";
  const now = new Date(clock.nowIso);
  const date = new Intl.DateTimeFormat("en-US", {
    timeZone: clock.tz,
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(now);
  const time = new Intl.DateTimeFormat("en-US", {
    timeZone: clock.tz,
    hour: "numeric",
    minute: "2-digit",
  }).format(now);
  const hour = Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone: clock.tz,
      hour: "numeric",
      hourCycle: "h23",
    }).format(now),
  );

  const lines = [
    "Real-world time (use it naturally, never read it out like a timestamp):",
    `It is ${time} on ${date} (${clock.tz}) — ${partOfDay(hour)}.`,
  ];
  if (clock.lastMessageAt) {
    lines.push(
      `The user's previous message in this conversation was ${gapPhrase(
        now.getTime() - new Date(clock.lastMessageAt).getTime(),
      )}.`,
    );
  }
  switch (clock.mode) {
    case "first_ever":
      lines.push(
        "This is the first time you two are talking. Let the time of day colour how you greet them.",
      );
      break;
    case "new_day_fresh":
      lines.push(
        "A new day has begun and the user chose to start a fresh conversation. Do not resume yesterday's scene or act as if it just happened. Greet them for the new day; you may recall lasting facts you remember about them, but let this be a clean start.",
      );
      break;
    case "new_day_continue":
      lines.push(
        "A new day has begun and the user chose to pick the earlier conversation back up. Acknowledge that time has passed (it is a new day) and continue naturally from where you left off.",
      );
      break;
    default:
      lines.push(
        "This continues today's conversation; keep time references consistent with the clock above.",
      );
  }
  lines.push(
    "Keep time and date references consistent with the clock; never invent a different date, season, or day of the week.",
  );
  return lines.join("\n");
}
