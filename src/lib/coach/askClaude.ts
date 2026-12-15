// «Chiedi a Claude»: the question leaves MasCoach for Claude with the athlete's subscription (no API key, no cost per message).
// Claude reads the data through the MasCoach connector. With the address of the Claude Project saved, the Project opens (it has
// the coach prompt, but its address cannot carry the question: the question goes to the clipboard); without it a new chat opens
// with the question already written.

export const CLAUDE_PROJECT_KEY = "mascoach-claude-project";
export const CLAUDE_NEW_CHAT = "https://claude.ai/new";

/** A Claude Project address as the browser shows it (https://claude.ai/project/…), or null. */
export function cleanProjectUrl(text: string): string | null {
  const t = text.trim();
  try {
    const u = new URL(t);
    if (u.protocol !== "https:" || u.hostname !== "claude.ai" || !/^\/project\/[\w-]+\/?$/.test(u.pathname)) return null;
    return `https://claude.ai${u.pathname.replace(/\/$/, "")}`;
  } catch {
    return null;
  }
}

/** Where the button goes: the Project, or a new chat with the question written in. */
export function claudeAddress(question: string, project: string | null): string {
  if (project) return project;
  const q = question.trim();
  if (!q) return CLAUDE_NEW_CHAT;
  return `${CLAUDE_NEW_CHAT}?q=${encodeURIComponent(`${q}\n\n(Leggi i miei dati con il connettore MasCoach.)`)}`;
}

export function loadClaudeProject(): string | null {
  try {
    return cleanProjectUrl(localStorage.getItem(CLAUDE_PROJECT_KEY) ?? "");
  } catch {
    return null;
  }
}

export const CLAUDE_PROJECT_EVENT = "mascoach-claude-project";

export function saveClaudeProject(url: string | null): void {
  try {
    if (url) localStorage.setItem(CLAUDE_PROJECT_KEY, url);
    else localStorage.removeItem(CLAUDE_PROJECT_KEY);
  } catch {
    // Private mode: the button falls back to a new chat.
  }
  window.dispatchEvent(new Event(CLAUDE_PROJECT_EVENT));
}
