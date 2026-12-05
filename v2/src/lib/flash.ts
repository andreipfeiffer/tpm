// One-time notices shown on the page after a redirect ("Project saved").
import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";

const COOKIE = "tpm_flash";

export type Flash = { kind: "success" | "danger"; message: string };

export function setFlash(c: Context, message: string, kind: Flash["kind"] = "success"): void {
  setCookie(c, COOKIE, encodeURIComponent(JSON.stringify({ kind, message })), {
    path: "/",
    httpOnly: true,
    sameSite: "Lax",
    maxAge: 60,
  });
}

export function takeFlash(c: Context): Flash | null {
  const raw = getCookie(c, COOKIE);
  if (!raw) return null;
  deleteCookie(c, COOKIE, { path: "/" });
  try {
    const value = JSON.parse(decodeURIComponent(raw)) as Partial<Flash>;
    if ((value.kind === "success" || value.kind === "danger") && typeof value.message === "string") {
      return { kind: value.kind, message: value.message };
    }
  } catch {
    // ignore a tampered or broken cookie
  }
  return null;
}

/** Only allow redirects back into this app ("/projects?page=2"), never to another site. */
export function safeRedirectPath(value: unknown, fallback: string): string {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) {
    return fallback;
  }
  return value;
}
