import NextAuth, { type NextAuthConfig } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google, { type GoogleProfile } from "next-auth/providers/google";

import { tripShareAdapter } from "@/modules/identity/server/adapter";
import { JWT_MAX_AGE_SECONDS } from "@/modules/identity/domain/constants";
import { getSafeAuthRedirect } from "@/modules/identity/domain/redirect";
import { getAuthEnvironment } from "@/shared/env/server";
import { authorizeGoogleSignIn } from "@/modules/identity/server/auth-service";
import { authorizeCredentials } from "@/modules/identity/server/credentials-authorize";

const environment = getAuthEnvironment();

const providers: NextAuthConfig["providers"] = [
  Credentials({
    credentials: {
      email: { label: "Email", type: "email" },
      password: { label: "Password", type: "password" },
    },
    authorize(rawCredentials, request) {
      // M9-B2 login rate limits live in authorizeCredentials (integration-tested).
      return authorizeCredentials(rawCredentials, request.headers);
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
