import type { Messages } from "@/shared/i18n/messages";

// Test helper (plan 39 §4.4): lists the English dictionary strings still visible in a `vi` render.
// Pure DOM code, imported only by colocated tests; nothing here ships to the browser.

const ATTRIBUTES = ["aria-label", "placeholder", "title", "alt", "aria-description"] as const;

/** Every English string leaf of `messages` whose Vietnamese value differs (min. 3 characters). */
/** Gom các câu tiếng Anh cần kiểm tra (hỗ trợ test). */
function englishStrings(en: unknown, vi: unknown, into: Set<string>) {
  if (typeof en === "string") {
    if (en.trim().length >= 3 && en !== vi) into.add(en.trim());
    return;
  }
  if (en && typeof en === "object") {
    for (const [key, value] of Object.entries(en)) {
      englishStrings(value, (vi as Record<string, unknown> | undefined)?.[key], into);
    }
  }
}

/**
 * The English strings from `dictionaries` (and `extra` phrases) found in the text or the labelled
 * attributes of `root`. An empty array means nothing English was left behind.
 */
/** Tìm chữ tiếng Anh còn sót trên giao diện tiếng Việt (hỗ trợ test). */
export function findEnglishLeft(
  root: ParentNode,
  dictionaries: ReadonlyArray<Messages<unknown>>,
  extra: readonly string[] = [],
): string[] {
  const english = new Set<string>(extra);
  for (const messages of dictionaries) englishStrings(messages.en, messages.vi, english);

  const haystacks: string[] = [];
  const text = (root as Node).textContent;
  if (text) haystacks.push(text);
  for (const element of Array.from(root.querySelectorAll("*"))) {
    for (const name of ATTRIBUTES) {
      const value = element.getAttribute(name);
      if (value) haystacks.push(value);
    }
  }
  return [...english].filter((phrase) => haystacks.some((value) => containsPhrase(value, phrase)));
}

/** Whole-word match, so "Share" does not match inside an unrelated longer word. */
/** Kiểm tra chuỗi có chứa trọn cụm từ. */
function containsPhrase(value: string, phrase: string) {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^\\p{L}])${escaped}($|[^\\p{L}])`, "u").test(value);
}
