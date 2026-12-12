"use client";

import * as React from "react";

import {
  type BankAccountDto,
  toAccountHolderName,
  VIETQR_BANKS,
} from "@/modules/identity/domain/bank-account";
import { identityMessages } from "@/modules/identity/ui/messages";
import { useMessages } from "@/shared/i18n/locale-provider";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";

const ENDPOINT = "/api/v1/profile/bank-account";
const selectClass =
  "h-12 w-full rounded-[0.75rem] border border-border-strong bg-surface px-3.5 text-[0.9375rem] text-foreground focus-visible:border-primary focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary-soft";

/** Form tài khoản nhận tiền VietQR trong trang Hồ sơ. */
export function BankAccountForm({ initial }: { initial: BankAccountDto | null }) {
  const t = useMessages(identityMessages).pages.profile;
  const id = React.useId();
  const [saved, setSaved] = React.useState(initial);
  const [bankBin, setBankBin] = React.useState(initial?.bankBin ?? "");
  const [accountNumber, setAccountNumber] = React.useState(initial?.accountNumber ?? "");
  const [accountName, setAccountName] = React.useState(initial?.accountName ?? "");
  const [pending, setPending] = React.useState(false);
  const [notice, setNotice] = React.useState<{ kind: "status" | "alert"; text: string }>();

  /** Lưu tài khoản nhận tiền. */
  async function save(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setNotice(undefined);
    try {
      // Gọi API PUT /api/v1/profile/bank-account: lưu tài khoản nhận tiền.
      const response = await fetch(ENDPOINT, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ bankBin, accountNumber, accountName }),
      });
      if (!response.ok) throw new Error(String(response.status));
      const body = (await response.json()) as { bankAccount: BankAccountDto | null };
      setSaved(body.bankAccount);
      if (body.bankAccount) {
        setAccountNumber(body.bankAccount.accountNumber);
        setAccountName(body.bankAccount.accountName);
      }
      setNotice({ kind: "status", text: t.saved });
    } catch {
      setNotice({ kind: "alert", text: t.saveFailed });
    } finally {
      setPending(false);
    }
  }

  /** Xóa tài khoản nhận tiền. */
  async function remove() {
    setPending(true);
    setNotice(undefined);
    try {
      // Gọi API DELETE /api/v1/profile/bank-account: xóa tài khoản nhận tiền.
      const response = await fetch(ENDPOINT, { method: "DELETE" });
      if (!response.ok) throw new Error(String(response.status));
      setSaved(null);
      setBankBin("");
      setAccountNumber("");
      setAccountName("");
      setNotice({ kind: "status", text: t.removed });
    } catch {
      setNotice({ kind: "alert", text: t.saveFailed });
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={save} className="mt-2 grid gap-4 sm:grid-cols-2">
      <label className="grid gap-1.5 text-sm font-semibold sm:col-span-2">
        {t.bank}
        {/* Ô chọn ngân hàng */}
        <select
          required
          className={selectClass}
          value={bankBin}
          onChange={(event) => setBankBin(event.target.value)}
        >
          <option value="" disabled>
            {t.chooseBank}
          </option>
          {VIETQR_BANKS.map((bank) => (
            <option key={bank.bin} value={bank.bin}>
              {bank.shortName} · {bank.name}
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-1.5 text-sm font-semibold">
        {t.accountNumber}
        {/* Ô nhập số tài khoản */}
        <Input
          required
          inputMode="numeric"
          autoComplete="off"
          maxLength={24}
          pattern="[0-9A-Za-z ]{4,24}"
          value={accountNumber}
          onChange={(event) => setAccountNumber(event.target.value)}
        />
      </label>
      <div className="grid gap-1.5 text-sm font-semibold">
        <label htmlFor={`${id}-name`}>{t.accountName}</label>
        {/* Ô nhập tên chủ tài khoản: tự bỏ dấu và viết hoa khi rời ô */}
        <Input
          id={`${id}-name`}
          required
          autoComplete="off"
          maxLength={50}
          aria-describedby={`${id}-name-hint`}
          value={accountName}
          onChange={(event) => setAccountName(event.target.value)}
          onBlur={() => setAccountName(toAccountHolderName(accountName))}
        />
        <span id={`${id}-name-hint`} className="text-xs font-normal text-muted-foreground">
          {t.accountNameHint}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        {/* Nút Lưu tài khoản nhận tiền */}
        <Button type="submit" disabled={pending}>
          {pending ? t.saving : t.save}
        </Button>
        {saved ? (
          /* Nút Xóa tài khoản nhận tiền */
          <Button type="button" variant="secondary" disabled={pending} onClick={remove}>
            {t.removeAccount}
          </Button>
        ) : null}
        <p
          role={notice?.kind === "alert" ? "alert" : "status"}
          className={notice ? "text-sm text-foreground" : "sr-only"}
        >
          {notice?.text ?? ""}
        </p>
      </div>
    </form>
  );
}
