import Link from "next/link";
import { currentAdmin, MIN_PASSWORD_LENGTH } from "@/lib/adminAuth";

export const dynamic = "force-dynamic";

export default async function AdminLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const admin = await currentAdmin();
  const ok = admin !== null;
  const needsPassword = admin?.mustSetPassword === true;
  return (
    <div className="pagepad">
      <div className="topbar" style={{ position: "static", margin: "0 -1rem" }}>
        <Link href="/admin" className="wordmark">
          VoteRight<small>Admin console</small>
        </Link>
        <span className="spacer" />
        {ok && (
          <form method="post" action="/api/admin/logout" style={{ display: "inline" }}>
            <button className="iconbtn" type="submit">Sign out</button>
          </form>
        )}
        <Link className="iconbtn" href="/">
          Exit
        </Link>
      </div>
      <div className="admbanner">
        <span>🔒</span>
        <span>
          Internal tool — trusted, trained operators. English-only by design (the voter
          product is bilingual). Decisions that publish or remove something record the
          acting admin.
        </span>
      </div>
      {needsPassword ? (
        <div className="card">
          <div className="pagetitle" style={{ marginTop: 0 }}>Set your password</div>
          <p className="sub">
            Admin sign-in now needs a password as well as the authenticator code. Choose one
            of at least {MIN_PASSWORD_LENGTH} characters before continuing. Nothing else in
            the console is available until this is done.
          </p>
          <form className="admform" method="post" action="/api/admin/password" style={{ flexDirection: "column", alignItems: "stretch" }}>
            <input type="password" name="new_password" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} placeholder="New password" aria-label="New password" required />
            <input type="password" name="confirm_password" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} placeholder="Repeat the password" aria-label="Repeat the password" required />
            <button type="submit">Save password</button>
          </form>
        </div>
      ) : ok ? (
        children
      ) : (
        <div className="card">
          <div className="pagetitle" style={{ marginTop: 0 }}>Sign in</div>
          <form className="admform" method="post" action="/api/admin/login">
            <input
              type="text"
              name="username"
              autoComplete="username"
              placeholder="Username"
              aria-label="Username"
            />
            <input
              type="password"
              name="password"
              autoComplete="current-password"
              placeholder="Password"
              aria-label="Password"
            />
            <input
              type="password"
              name="token"
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="Authenticator code"
              aria-label="Authenticator code"
            />
            <button type="submit">Enter</button>
          </form>
          <p className="nopos">
            Each admin has their own account, password and authenticator enrollment (see
            db/bootstrap-admin.mjs for the first one). An account that has no password yet
            signs in with its code alone and is asked to set one. Sessions last 12 hours.
            Repeated wrong codes lock the account for a growing time. Local dev: set
            ALLOW_DEV_ADMIN=1 to use the ADMIN_TOKEN value with an empty username field.
          </p>
        </div>
      )}
    </div>
  );
}
