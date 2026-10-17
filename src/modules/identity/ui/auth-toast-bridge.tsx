"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { toast } from "sonner";

import { consumeAuthNotification } from "@/modules/identity/ui/notifications";

const NOTIFICATION_COPY = {
  "email-verified": "Email verified.",
  "password-reset": "Password reset. You can sign in now.",
  "welcome-back": "Welcome back.",
} as const;

export function AuthToastBridge() {
  const pathname = usePathname();

  useEffect(() => {
    const notification = consumeAuthNotification();
    if (notification) toast.success(NOTIFICATION_COPY[notification]);
  }, [pathname]);

  return null;
}
