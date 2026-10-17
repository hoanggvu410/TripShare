import NextAuth, { CredentialsSignin, type NextAuthConfig } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google, { type GoogleProfile } from "next-auth/providers/google";

import { tripShareAdapter } from "@/modules/identity/server/adapter";
import { JWT_MAX_AGE_SECONDS } from "@/modules/identity/domain/constants";
import { getSafeAuthRedirect } from "@/modules/identity/domain/redirect";
import { credentialsSchema } from "@/modules/identity/domain/validation";
import { getAuthEnvironment } from "@/shared/env/server";
import {
  authenticateCredentials,
  authorizeGoogleSignIn,
} from "@/modules/identity/server/auth-service";

class EmailNotVerifiedError extends CredentialsSignin {
  code = "email_not_verified";
}

const environment = getAuthEnvironment();

const providers: NextAuthConfig["providers"] = [
  Credentials({
    credentials: {
      email: { label: "Email", type: "email" },
      password: { label: "Password", type: "password" },
    },
    async authorize(rawCredentials) {
      const parsed = credentialsSchema.safeParse({
        email: rawCredentials.email,
        password: rawCredentials.password,
      });
      if (!parsed.success) return null;

      const result = await authenticateCredentials(parsed.data.email, parsed.data.password);
      if (result.emailNotVerified) throw new EmailNotVerifiedError();
      if (!result.user) return null;

      return {
        id: result.user.id,
        name: result.user.name,
        email: result.user.email,
        image: result.user.image,
      };
    },
  }),
];

if (environment.AUTH_GOOGLE_ID && environment.AUTH_GOOGLE_SECRET) {
  providers.push(
    Google({
      clientId: environment.AUTH_GOOGLE_ID,
      clientSecret: environment.AUTH_GOOGLE_SECRET,
      allowDangerousEmailAccountLinking: true,
    }),
  );
}

export const authConfig = {
  adapter: tripShareAdapter,
  providers,
  secret: environment.AUTH_SECRET,
  trustHost: true,
  pages: { signIn: "/login", error: "/login" },
  session: { strategy: "jwt", maxAge: JWT_MAX_AGE_SECONDS },
  callbacks: {
    async signIn({ account, profile, user }) {
      if (account?.provider !== "google") return true;

      const googleProfile = profile as GoogleProfile | undefined;
      if (!googleProfile?.email_verified || !googleProfile.email) return false;
      return authorizeGoogleSignIn({
        providerAccountId: account.providerAccountId,
        email: googleProfile.email,
        emailVerified: googleProfile.email_verified,
        userId: user.id,
      });
    },
    jwt({ token, user }) {
      if (user?.id) token.sub = user.id;
      return token;
    },
    session({ session, token }) {
      if (session.user && token.sub) session.user.id = token.sub;
      return session;
    },
    redirect({ url, baseUrl }) {
      const candidate = url.startsWith(baseUrl) ? url.slice(baseUrl.length) || "/" : url;
      return new URL(getSafeAuthRedirect(candidate), baseUrl).toString();
    },
  },
} satisfies NextAuthConfig;

export const { handlers, auth, signIn, signOut } = NextAuth(authConfig);
