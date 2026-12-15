import { describe, expect, it } from "vitest";
import { claudeAddress, cleanProjectUrl, CLAUDE_NEW_CHAT } from "./askClaude";

describe("Chiedi a Claude", () => {
  it("accepts only a claude.ai Project address", () => {
    expect(cleanProjectUrl(" https://claude.ai/project/0198a-b7c/ ")).toBe("https://claude.ai/project/0198a-b7c");
    expect(cleanProjectUrl("https://claude.ai/chat/0198a")).toBeNull();
    expect(cleanProjectUrl("http://claude.ai/project/0198a")).toBeNull();
    expect(cleanProjectUrl("https://claude.ai.evil.com/project/0198a")).toBeNull();
    expect(cleanProjectUrl("progetto")).toBeNull();
  });

  it("opens the Project when saved, otherwise a new chat with the question", () => {
    expect(claudeAddress("Cosa faccio oggi?", "https://claude.ai/project/abc")).toBe("https://claude.ai/project/abc");
    expect(claudeAddress("  ", null)).toBe(CLAUDE_NEW_CHAT);
    const url = new URL(claudeAddress("Cosa faccio oggi?", null));
    expect(url.origin + url.pathname).toBe(CLAUDE_NEW_CHAT);
    expect(url.searchParams.get("q")).toMatch(/^Cosa faccio oggi\?\n\n.*connettore MasCoach/);
  });
});
