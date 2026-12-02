import type { Metadata } from "next";
import Link from "next/link";

import { ForgotPasswordForm } from "@/modules/identity/ui/auth-forms";
import { AuthShell } from "@/modules/identity/ui/auth-shell";
import { identityMessages } from "@/modules/identity/ui/messages";
import { toLocale } from "@/shared/i18n/locales";

type LangParams = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: LangParams): Promise<Metadata> {
  const { lang } = await params;
  return { title: identityMessages[toLocale(lang)].pages.forgot.metaTitle };
}

export default async function ForgotPasswordPage({ params }: LangParams) {
  const t = identityMessages[toLocale((await params).lang)];
  return (
    <AuthShell
      stub="recovery"
      title={t.pages.forgot.title}
      description={t.pages.forgot.description}
      footer={
        <p className="text-center text-sm">
          <Link className="font-semibold text-primary hover:underline" href="/login">
            {t.common.backToSignIn}
          </Link>
        </p>
      }
    >
      <ForgotPasswordForm />
    </AuthShell>
  );
}
