"use client";

import { Toaster as Sonner, type ToasterProps } from "sonner";

import { useMessages } from "@/shared/i18n/locale-provider";
import { uiMessages } from "@/shared/ui/messages";

/** Khung hiện thông báo nổi. */
export function Toaster(props: ToasterProps) {
  const t = useMessages(uiMessages);
  return (
    <Sonner
      position="top-right"
      closeButton
      richColors
      containerAriaLabel={t.notifications}
      toastOptions={{
        duration: 4_500,
        closeButtonAriaLabel: t.closeToast,
        classNames: {
          toast: "!rounded-control !border-border !bg-surface !text-foreground !shadow-elevated",
          description: "!text-muted-foreground",
          actionButton: "!bg-primary-fill !text-primary-foreground",
          cancelButton: "!bg-surface-muted !text-foreground",
        },
      }}
      {...props}
    />
  );
}
