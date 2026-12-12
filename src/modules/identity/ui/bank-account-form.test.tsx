import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { BankAccountForm } from "@/modules/identity/ui/bank-account-form";

afterEach(() => vi.unstubAllGlobals());

describe("BankAccountForm", () => {
  it("saves the bank, number and a holder name without accents", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      Response.json({
        bankAccount: { bankBin: "970436", accountNumber: "0011001234567", accountName: "VU HOANG" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<BankAccountForm initial={null} />);

    await user.selectOptions(screen.getByRole("combobox", { name: "Bank" }), "970436");
    await user.type(screen.getByRole("textbox", { name: "Account number" }), "0011001234567");
    await user.type(screen.getByRole("textbox", { name: "Account holder" }), "Vũ Hoàng");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Saved.")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/profile/bank-account", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        bankBin: "970436",
        accountNumber: "0011001234567",
        accountName: "VU HOANG",
      }),
    });
    expect(screen.getByRole("button", { name: "Remove" })).toBeInTheDocument();
  });

  it("removes a saved account", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(
      <BankAccountForm
        initial={{ bankBin: "970422", accountNumber: "123456", accountName: "MAI" }}
      />,
    );
    expect(screen.getByRole("textbox", { name: "Account number" })).toHaveValue("123456");

    await user.click(screen.getByRole("button", { name: "Remove" }));

    expect(await screen.findByText("Payee account removed.")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/profile/bank-account", { method: "DELETE" });
    expect(screen.getByRole("textbox", { name: "Account number" })).toHaveValue("");
  });
});
