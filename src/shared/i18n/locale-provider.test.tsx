import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { LocaleProvider, useLocale, useMessages } from "@/shared/i18n/locale-provider";
import { defineMessages } from "@/shared/i18n/messages";

const messages = defineMessages({ hello: "Hello" }, { hello: "Xin chào" });

function Probe() {
  const locale = useLocale();
  const t = useMessages(messages);
  return (
    <p>
      {locale}:{t.hello}
    </p>
  );
}

describe("LocaleProvider", () => {
  it("is English without a provider", () => {
    render(<Probe />);
    expect(screen.getByText("en:Hello")).toBeInTheDocument();
  });

  it("gives children the provided locale and its dictionary", () => {
    render(
      <LocaleProvider locale="vi">
        <Probe />
      </LocaleProvider>,
    );
    expect(screen.getByText("vi:Xin chào")).toBeInTheDocument();
  });
});
