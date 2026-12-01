import Link from "next/link";
import { Chev } from "@/components/Chev";
import { SiteHeader } from "@/components/SiteHeader";
import { ThemeChoice } from "@/components/ThemeChoice";
import { currentUserId } from "@/lib/anon";
import { lastVerifiedAt, userTier } from "@/lib/debates";
import { langFrom, t } from "@/lib/i18n";
import { userResidence } from "@/lib/jurisdictions";

export const dynamic = "force-dynamic";

/* "Me": one place for everything about the visitor rather than the ballot
   (2026-12-01 redesign). It only links to pages that already existed
   (/verify, /verify/payment, /notifications, /subscribe, /privacy); it adds
   no new data and changes nothing by itself. */
export default async function MePage({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string }>;
}) {
  const lang = langFrom((await searchParams).lang);
  const d = t(lang);
  const userId = await currentUserId();
  const tier = userId ? await userTier(userId) : "unverified";
  const verified = tier !== "unverified";
  const [residence, verifiedAt] = verified
    ? await Promise.all([userResidence(userId!), lastVerifiedAt(userId!)])
    : [null, null];

  return (
    <>
      <SiteHeader lang={lang} path="/me" />
      <div className="pagepad">
        <h1 className="pagetitle">{d.me_h}</h1>

        <h2 className="grouph">{d.me_address_h}</h2>
        {verified ? (
          <Link className="seat" href={`/verify?lang=${lang}&change=1`}>
            <span className="stepmark done">
              <svg viewBox="0 0 24 24" aria-hidden>
                <path d="M5 12.5l4.5 4.5L19 7.5" />
              </svg>
            </span>
            <span className="sname">
              {d.me_verified}
              <span className="smeta">
                {residence?.name ?? "?"}
                {verifiedAt ? ` · ${d.verify_since} ${verifiedAt.toLocaleDateString(lang === "es" ? "es" : "en-US")}` : ""}
              </span>
            </span>
            <span className="cover">{d.step_change}</span>
            <Chev />
          </Link>
        ) : (
          <>
            <p className="nopos">{d.me_not_verified}</p>
            <Link className="btn" href={`/verify?lang=${lang}`}>
              {d.verify_btn}
            </Link>
          </>
        )}
        {tier === "address_verified" && (
          <Link className="seat" href={`/verify/payment?lang=${lang}`}>
            <span className="sname">{d.pay_h}</span>
            <Chev />
          </Link>
        )}

        <h2 className="grouph">{d.me_account_h}</h2>
        <Link className="seat" href={`/notifications?lang=${lang}`}>
          <span className="sname">{d.notif_h}</span>
          <Chev />
        </Link>
        <Link className="seat" href={`/subscribe?lang=${lang}`}>
          <span className="sname">{d.sub_h}</span>
          <Chev />
        </Link>
        <Link className="seat" href={`/privacy?lang=${lang}#key-settings`}>
          <span className="sname">{d.me_key}</span>
          <Chev />
        </Link>

        <h2 className="grouph">{d.me_display_h}</h2>
        <div className="card merow">
          <span className="sname">{d.me_language}</span>
          <div className="seg" role="group" aria-label={d.me_language} style={{ margin: 0 }}>
            <Link href="/me?lang=en" className={lang === "en" ? "on" : ""} aria-current={lang === "en" ? "true" : undefined} lang="en">
              English
            </Link>
            <Link href="/me?lang=es" className={lang === "es" ? "on" : ""} aria-current={lang === "es" ? "true" : undefined} lang="es">
              Español
            </Link>
          </div>
        </div>
        <div className="card merow">
          <span className="sname">{d.me_theme}</span>
          <ThemeChoice light={d.theme_light} dark={d.theme_dark} label={d.me_theme} />
        </div>

        <h2 className="grouph">{d.me_privacy_h}</h2>
        <Link className="seat" href={`/privacy?lang=${lang}`}>
          <span className="sname">{d.priv_h}</span>
          <Chev />
        </Link>
        <Link className="seat" href={`/privacy/request?lang=${lang}`}>
          <span className="sname">{d.me_privacy_request}</span>
          <Chev />
        </Link>
      </div>
    </>
  );
}
