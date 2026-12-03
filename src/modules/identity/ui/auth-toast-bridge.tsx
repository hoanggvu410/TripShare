"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { toast } from "sonner";

import { identityMessages } from "@/modules/identity/ui/messages";
import { consumeAuthNotification } from "@/modules/identity/ui/notifications";
import { useMessages } from "@/shared/i18n/locale-provider";

/** Hiện thông báo còn chờ sau khi chuyển trang. */
export function AuthToastBridge() {
  const pathname = usePathname();
  const copy = useMessages(identityMessages).notifications;

  useEffect(() => {
    const notification = consumeAuthNotification();
    if (notification) toast.success(copy[notification]);
  }, [pathname, copy]);

  return null;
}
