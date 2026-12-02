import { describe, expect, expectTypeOf, it } from "vitest";

import { defineMessages, type Messages, type Shape } from "@/shared/i18n/messages";

const en = {
  save: "Save",
  stops: (count: number) => `${count} stops`,
  greet: ({ name }: { name: string }) => `Hi ${name}`,
  nested: { title: "Title" },
} as const;

describe("messages (plan 39 §4.1)", () => {
  it("defineMessages returns both dictionaries", () => {
    const messages = defineMessages(en, {
      save: "Lưu",
      stops: (count) => `${count} điểm dừng`,
      greet: ({ name }) => `Chào ${name}`,
      nested: { title: "Tiêu đề" },
    });
    expect(messages.en.save).toBe("Save");
    expect(messages.vi.save).toBe("Lưu");
    expect(messages.vi.stops(3)).toBe("3 điểm dừng");
    expect(messages.vi.greet({ name: "An" })).toBe("Chào An");
    expect(messages.vi.nested.title).toBe("Tiêu đề");
    expectTypeOf(messages).toEqualTypeOf<Messages<typeof en>>();
  });

  it("widens literal strings and keeps function parameters", () => {
    expectTypeOf<Shape<typeof en>["save"]>().toEqualTypeOf<string>();
    expectTypeOf<Shape<typeof en>["stops"]>().toEqualTypeOf<(count: number) => string>();
  });

  it("rejects missing and extra keys at compile time", () => {
    // @ts-expect-error `greet` and `nested` are missing.
    const missing: Shape<typeof en> = { save: "Lưu", stops: () => "" };
    const extra: Shape<typeof en> = {
      save: "Lưu",
      stops: () => "",
      greet: () => "",
      nested: { title: "" },
      // @ts-expect-error `cancel` is not a key of en.
      cancel: "Hủy",
    };
    // @ts-expect-error a parameterised message must stay a function.
    const wrongKind: Shape<typeof en> = { ...extra, stops: "3 điểm dừng" };
    expect([missing, extra, wrongKind]).toHaveLength(3);
  });
});
