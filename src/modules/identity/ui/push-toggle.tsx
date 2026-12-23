"use client";

import * as React from "react";
import { Bell, BellOff } from "lucide-react";

import { identityMessages } from "@/modules/identity/ui/messages";
import { useLocale, useMessages } from "@/shared/i18n/locale-provider";
import {
  devicePushState,
  type PushState,
  turnPushOff,
  turnPushOn,
} from "@/shared/push/push-client";
import { Button } from "@/shared/ui/button";

export interface PushToggleProps {
  /** VAPID public key from the server; null while push is not set up. */
  publicKey: string | null;
}

/** Plan 41 L16: bật hoặc tắt thông báo đẩy cho trình duyệt đang dùng. */
export function PushToggle({ publicKey }: PushToggleProps) {
  const t = useMessages(identityMessages).pages.profile;
  const locale = useLocale();
  const [state, setState] = React.useState<PushState | "checking">("checking");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // Đọc trạng thái push của thiết bị sau khi trang hiện ra.
  React.useEffect(() => {
    let live = true;
    void devicePushState().then(
      (next) => live && setState(next),
      () => live && setState("off"),
    );
    return () => {
      live = false;
    };
  }, []);

  /** Bật thông báo trên thiết bị này. */
  const enable = async () => {
    if (!publicKey) return;
    setBusy(true);
    setError(null);
    try {
      setState(await turnPushOn(publicKey, locale));
    } catch {
      setError(t.pushFailed);
    } finally {
      setBusy(false);
    }
  };

  /** Tắt thông báo trên thiết bị này. */
  const disable = async () => {
    setBusy(true);
    setError(null);
    try {
      await turnPushOff();
    } finally {
      setState("off");
      setBusy(false);
    }
  };

  if (!publicKey) return <p className="text-sm text-muted-foreground">{t.pushNotConfigured}</p>;
  if (state === "checking") return null;
  if (state === "unsupported")
    return <p className="text-sm text-muted-foreground">{t.pushUnsupported}</p>;
  if (state === "denied") return <p className="text-sm text-muted-foreground">{t.pushDenied}</p>;

  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-2 font-bold" role="status">
          {state === "on" ? (
            <Bell className="size-4 text-primary" aria-hidden="true" />
          ) : (
            <BellOff className="size-4 text-muted-foreground" aria-hidden="true" />
          )}
          {state === "on" ? t.pushStateOn : t.pushStateOff}
        </p>
        {state === "on" ? (
          /* Nút tắt thông báo đẩy */
          <Button variant="secondary" disabled={busy} onClick={() => void disable()}>
            {busy ? t.pushWorking : t.pushOff}
          </Button>
        ) : (
          /* Nút bật thông báo đẩy */
          <Button disabled={busy} onClick={() => void enable()}>
            {busy ? t.pushWorking : t.pushOn}
          </Button>
        )}
      </div>
      {error ? (
        <p className="text-sm text-crab" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
