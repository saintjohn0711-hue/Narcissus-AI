"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ECHO_LABEL } from "@/lib/brandLabels";

type Tab = {
  id: string;
  href: string;
  label: string;
  match: (p: string) => boolean;
  icon: React.ReactNode;
};

const stroke = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.6,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

const TABS: Tab[] = [
  {
    id: "muses",
    href: "/art-of-x/partners",
    label: "Muses",
    match: (p) => p.startsWith("/art-of-x/partners") || p === "/art-of-x",
    icon: (
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden {...stroke}>
        <circle cx="12" cy="8" r="3.5" />
        <path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5" />
      </svg>
    ),
  },
  {
    id: "chat",
    href: "/art-of-x/chat",
    label: "Chat",
    match: (p) => p.startsWith("/art-of-x/chat"),
    icon: (
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden {...stroke}>
        <path d="M4 5h16v11H9l-5 4z" />
      </svg>
    ),
  },
  {
    id: "studio",
    href: "/studio",
    label: "Studio",
    match: (p) => p.startsWith("/studio") || p.startsWith("/menu/studio-x"),
    icon: (
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden {...stroke}>
        <rect x="4" y="5" width="16" height="14" rx="2" />
        <circle cx="12" cy="12" r="3.2" />
      </svg>
    ),
  },
  {
    id: "circle",
    href: "/circle",
    label: "Circle",
    match: (p) => p.startsWith("/circle"),
    icon: (
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden {...stroke}>
        <circle cx="9" cy="12" r="5" />
        <circle cx="15" cy="12" r="5" />
      </svg>
    ),
  },
  {
    id: "you",
    href: "/account",
    label: "You",
    match: (p) => p.startsWith("/account"),
    icon: (
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden {...stroke}>
        <circle cx="12" cy="12" r="8" />
        <path d="M12 8v4l2.5 2" />
      </svg>
    ),
  },
];

/** Pages where the bar would be noise or would crowd the screen. */
function hidden(path: string) {
  return (
    path === "/" ||
    path.startsWith("/sign-in") ||
    path.startsWith("/sign-up") ||
    // Chat owns the full screen so nothing sits on top of the text box.
    path.startsWith("/art-of-x/chat")
  );
}

/**
 * Phone-only bottom navigation. Replaces most Menu tapping:
 * Muses, Chat, Studio, Circle, You. Hides while a text field is focused so
 * it never sits over the keyboard or an input.
 */
export function TabBar() {
  const pathname = usePathname() ?? "/";
  const [typing, setTyping] = useState(false);

  useEffect(() => {
    const isField = (el: EventTarget | null) =>
      el instanceof HTMLElement &&
      (el.tagName === "INPUT" ||
        el.tagName === "TEXTAREA" ||
        el.tagName === "SELECT" ||
        el.isContentEditable);
    const onIn = (e: FocusEvent) => setTyping(isField(e.target));
    const onOut = () => setTyping(false);
    document.addEventListener("focusin", onIn);
    document.addEventListener("focusout", onOut);
    return () => {
      document.removeEventListener("focusin", onIn);
      document.removeEventListener("focusout", onOut);
    };
  }, []);

  const show = !hidden(pathname);

  useEffect(() => {
    document.body.classList.toggle("has-tabbar", show);
    return () => document.body.classList.remove("has-tabbar");
  }, [show]);

  if (!show) return null;

  return (
    <nav
      className="tabbar"
      aria-label="Primary"
      data-testid="tabbar"
      data-typing={typing ? "1" : undefined}
    >
      <ul>
        {TABS.map((t) => {
          const active = t.match(pathname);
          return (
            <li key={t.id}>
              <Link
                href={t.href}
                className="tabbar-link"
                aria-current={active ? "page" : undefined}
                aria-label={t.id === "you" ? `You (${ECHO_LABEL})` : t.label}
              >
                {t.icon}
                <span>{t.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
