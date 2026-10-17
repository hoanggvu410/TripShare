import { Brand } from "@/shared/layout/brand";
import { Card } from "@/shared/ui/card";

interface AuthShellProps {
  title: string;
  description: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export function AuthShell({ title, description, children, footer }: AuthShellProps) {
  return (
    <main
      id="main-content"
      className="mx-auto flex min-h-screen w-full max-w-5xl items-center px-4 py-8 sm:px-6 sm:py-12"
    >
      <div className="grid w-full overflow-hidden rounded-card-lg border border-border bg-surface shadow-elevated lg:grid-cols-2">
        <aside className="hidden flex-col justify-between bg-primary-soft p-10 lg:flex xl:p-12">
          <Brand href="/" className="self-start" />
          <div className="py-16">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary">
              Plan together, go together
            </p>
            <h2 className="mt-5 font-display text-4xl font-semibold leading-[1.2] text-foreground xl:text-5xl">
              Your group is waiting for the next plan.
            </h2>
            <p className="mt-5 max-w-sm text-base leading-7 text-secondary-foreground">
              Sign in to keep planning the trip together.
            </p>
          </div>
          <p className="text-sm text-muted-foreground">Đà Lạt, Hội An, or somewhere new.</p>
        </aside>
        <Card
          variant="default"
          padding="lg"
          className="rounded-none border-0 shadow-none sm:p-10 xl:p-12"
        >
          <Brand href="/" className="mb-8 lg:hidden" />
          <header>
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary lg:hidden">
              Plan together, go together
            </p>
            <h1 className="mt-2 font-display text-3xl font-bold leading-[1.2] tracking-[-0.015em] sm:text-4xl">
              {title}
            </h1>
            <p className="mt-3 text-sm leading-6 text-muted-foreground">{description}</p>
          </header>
          <div className="mt-8">{children}</div>
          {footer ? <footer className="mt-7 border-t border-border pt-6">{footer}</footer> : null}
        </Card>
      </div>
    </main>
  );
}
