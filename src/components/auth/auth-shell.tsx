import Image from "next/image";
import Link from "next/link";

import { Card } from "@/components/ui/card";

interface AuthShellProps {
  title: string;
  description: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export function AuthShell({ title, description, children, footer }: AuthShellProps) {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-4 py-10 sm:px-6">
      <Link
        href="/"
        className="mx-auto mb-7 flex items-center gap-2 rounded-control font-bold tracking-tight outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      >
        <span className="flex size-10 items-center justify-center rounded-control bg-primary shadow-xs">
          <Image src="/brand/tripshare-mark.svg" alt="" width={22} height={22} aria-hidden />
        </span>
        <span className="text-xl">TripShare</span>
      </Link>
      <Card variant="elevated" padding="lg">
        <header>
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary">
            Plan together. Go further.
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight">{title}</h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">{description}</p>
        </header>
        <div className="mt-7">{children}</div>
        {footer ? <footer className="mt-6 border-t border-border pt-5">{footer}</footer> : null}
      </Card>
    </main>
  );
}
