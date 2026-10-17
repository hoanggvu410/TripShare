"use client";

import { Toaster as Sonner, type ToasterProps } from "sonner";

export function Toaster(props: ToasterProps) {
  return (
    <Sonner
      position="top-right"
      closeButton
      richColors
      toastOptions={{
        duration: 4_500,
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
