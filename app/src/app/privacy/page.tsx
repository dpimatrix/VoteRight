import Link from "next/link";
import { KeySettings } from "@/components/KeySettings";
import { SiteHeader } from "@/components/SiteHeader";
import { langFrom, t } from "@/lib/i18n";

export const dynamic = "force-dynamic";

/* MODPA privacy notice (Md. Code, Com. Law §14-4601 et seq.). Long-form legal
   copy lives here rather than in the i18n dict. Cleared counsel review
   2026-09-05 (COUNSEL-REVIEW.md category C) -- the draft banner that used to
   sit here is gone now that review is done; see this file's own commit
   history for the pre-review text if it's ever needed again. Note: C4
   (Virginia/D.C. rights coverage, a narrower, separately-tracked open
   question) is independent of that category-C clearance -- section 1's own
   caveat about it stays regardless of the general draft status. English
   controls; Spanish is a convenience translation.

   REVISED 2026-11-28 (v1.1) after a code audit found statements that no
   longer matched what the software does: it named Vercel and Neon as hosts
   (the service moved to a self-run server behind Cloudflare in July 2026),
   said no other party receives personal data (the Census geocoder, Google
   Places, Resend, and the push services do), and did not mention the network
   and payment-method hashes kept for abuse prevention. Sections 2, 4, 5 and
   7 were corrected to describe the system as built. THESE EDITS HAVE NOT
   BEEN REVIEWED BY COUNSEL -- the 2026-09-05 clearance covered v1.0 only.
   Send v1.1 for review (docs/COUNSEL-REVIEW.md, category C). */

function H({ children }: { children: React.ReactNode }) {
  return <div className="grouph" style={{ marginTop: "1.1rem" }}>{children}</div>;
}
function P({ children }: { children: React.ReactNode }) {
  return <p style={{ fontSize: "0.92rem", margin: "0.4rem 0" }}>{children}</p>;
}

function EnglishNotice({ lang }: { lang: string }) {
  return (
    <>
      <H>1 · Who we are</H>
      <P>
        VoteRight is a civic-information platform piloting in the Washington, D.C. area —
        Montgomery and Prince George's Counties in Maryland, Fairfax and Arlington Counties
        in Virginia, and the District of Columbia. This notice explains what personal data
        the platform processes and why. Maryland residents' rights under the Maryland Online
        Data Privacy Act (MODPA, Md. Code, Com. Law §14-4601 et seq., effective October 1,
        2025, applying to processing on and after April 1, 2026) are described below.
        Virginia's Consumer Data Protection Act and D.C.'s privacy law may grant Virginia and
        D.C. residents different or additional rights — that section is pending counsel
        review (COUNSEL-REVIEW.md item C4) and isn't represented here yet.
      </P>

      <H>2 · What we collect — and what we deliberately do not</H>
      <P>
        There are no accounts. Your identity on VoteRight is an anonymous browser cookie
        (<code>vr_uid</code>) — in the mobile app, an equivalent identifier kept in the
        phone’s secure storage. We store only a one-way hash of that identifier, never the
        identifier itself; it stops working after 400 days without use, and you can end it
        at any time. We collect: an optional display name; your policy priorities in
        your own words (private by default); your civic participation (arguments, seconds,
        proposals, campaign support — public acts, attributed by design); private signals
        (agreement votes, referendum ballots) handled as described in section 4; and your
        self-attested residence <em>jurisdiction</em>.
      </P>
      <P>
        We deliberately do not collect: your name (unless you set one), phone number, or
        precise location. <strong>Email is one exception, and it's entirely optional</strong> —
        if you choose to add one under Notifications, it's used only to email you when a
        debate you're part of closes or can be called to a close; it's never used for
        identity, verification, marketing, or anything else, and you can remove it at any
        time.
      </P>
      <P>
        <strong>Donations are a second, separate exception.</strong> The required $5
        identity-verification payment never asks us for your name or email. But if you
        choose to give more than that, our payment processor's own checkout page collects
        your name and email, and we retain them in our own records — solely so we can
        properly credit your gift and, if applicable, issue tax documentation, including
        retroactively if VoteRight's tax-exempt status is later granted covering an earlier
        date. This is never used for marketing or for anything related to your civic
        participation, and it's kept entirely separate from your anonymous VoteRight
        identity.
      </P>
      <P>
        <strong>Your street address is never stored</strong> — at verification it is
        format-checked and sent to the U.S. Census Bureau’s public geocoding service, which
        resolves it to a jurisdiction and districts (e.g., “Montgomery County” or “City of
        Rockville”). While you type it, the address field may also send what you have typed
        to Google’s Places service to suggest matching addresses. We then keep only the
        jurisdiction and district identifiers and a one-way keyed hash of the matched
        address — used for one thing, limiting how many people can verify from the same
        household address — and discard the address. It is never matched against any voter
        file. There are no third-party trackers, no analytics scripts, and no advertising
        technology on any page.
      </P>
      <P>
        <strong>Preventing abuse.</strong> For actions that could be manipulated at scale
        (verifying an address, seconding a proposal, supporting a campaign, requesting a
        ballot, paying the verification fee) we record a one-way hash of the network your
        request came from, and may check which country that network is in. Your IP address
        itself is not stored. For a verification payment we also keep a one-way hash of the
        card’s or bank account’s fingerprint, supplied by our payment processor, to limit
        how many people one payment method can verify. A reviewer may look at these signals
        if something appears coordinated; they are never used for any other purpose.
      </P>

      <H>3 · Purposes and minimization</H>
      <P>
        Everything we collect exists to provide the service you ask for — showing your
        ballot, computing your candidate matches, and letting you participate in debates and
        advisory referenda. We do not use your data for anything else. We do not sell
        personal data, we do not serve targeted advertising, and we do not profile you in
        ways that produce legal or similarly significant effects. Because of this, browser
        opt-out signals such as Global Privacy Control ask us to stop things we never do.
      </P>

      <H>4 · Public acts, private signals, and retention</H>
      <P>
        Every action is labeled at the moment you take it. <strong>Public acts</strong>{" "}
        (posting an argument, seconding a proposal, supporting an accountability campaign)
        are civic speech, attributed and persistent — like signing a public petition.{" "}
        <strong>Private signals</strong> are different: referendum ballots are stored against
        a one-time token, never your name, and after a result is certified the token’s link
        to you is permanently severed; per-argument agreement votes and procedural votes are
        deleted when the debate closes, leaving only anonymous tallies. Your policy
        priorities are private to you and deleted on request.
      </P>
      <P>
        <strong>Backups.</strong> We keep backup copies of the database so the service can
        be restored after a failure. The oldest backup is kept for up to 12 months. Data
        removed from the live system — including data deleted at your request and the
        severed ballot-token links described above — remains in those backup copies until
        they age out on that schedule. Backups are used only to restore the service.
      </P>

      <H>5 · Who processes data for us</H>
      <P>
        The application and its database run on a server we rent and operate ourselves, in
        the United States. These parties handle data on our behalf, each only for the
        purpose named: <strong>Cloudflare, Inc.</strong> routes and protects traffic to the
        site, and so sees each request’s network address; <strong>Stripe, Inc.</strong>{" "}
        processes the identity-verification fee, memberships and donations — it receives
        whatever billing information a payment method requires, and for donations your name
        and email as described in section 2, directly from its own checkout page; we never
        receive or store your raw card details ourselves; <strong>the U.S. Census Bureau’s
        geocoder</strong> and, when address suggestions are on, <strong>Google
        Places</strong> receive the address you enter at verification, as described in
        section 2; <strong>Resend</strong> delivers notification emails, only if you added
        an email address; and <strong>Expo</strong>, with Apple’s or Google’s push service,
        delivers notifications to the mobile app if you allowed them. When a public source
        is cited on the site we may ask the <strong>Internet Archive</strong> to save a copy
        of that public web page; no personal data is sent. No other party receives personal
        data. We disclose data only if legally compelled — and the ballot-secrecy design in section 4
        means even a compelled disclosure of the database cannot reconstruct who voted which
        way after certification.
      </P>

      <H>6 · Sensitive data</H>
      <P>
        We do not collect the categories MODPA defines as sensitive (health data, biometric
        or genetic data, precise geolocation, racial or ethnic origin, religious beliefs,
        sex life or sexual orientation, citizenship or immigration status, national origin,
        or children’s data). Your policy priorities are political opinions — not “sensitive
        data” under MODPA — but we treat them to a stricter standard anyway: private by
        default, never sold or shared, deleted on request.
      </P>

      <H>7 · Your rights and how to use them</H>
      <P>
        Maryland residents may: <strong>access</strong> the personal data we hold about
        them; <strong>correct</strong> inaccuracies; <strong>delete</strong> their data;
        obtain a <strong>portable copy</strong>; and opt out of sale, targeted advertising,
        and significant profiling (none of which we do). Submit any request through the{" "}
        <Link href={`/privacy/request?lang=${lang}`}>in-app privacy request form</Link> — no
        email or account needed; the request is tied to the same anonymous cookie identity
        the data is. We respond within 45 days (extendable once by 45 days for complex
        requests, in which case we tell you). Exercising rights never affects the service
        you receive.
      </P>
      <P>
        <strong>Deletion, precisely:</strong> your identity is pseudonymized; your display
        name, email, residence jurisdiction and districts, verification records, priorities,
        priority suggestions, private signals, notification settings, API keys and every
        active session are removed; your ballot-token links are severed; and the link
        between you and any payment record is cut (the payment record itself is kept as a
        financial record, and any membership is cancelled). Public civic acts (arguments
        you posted, proposals you seconded) remain — as attributed public speech becomes
        “Resident” — the same way a signed petition does not un-sign when you move away.
        Copies in backups age out as described in section 4.
      </P>
      <P>
        In the mobile app, use <strong>Settings → Privacy &amp; my data</strong>: the
        request is then tied to the app’s own identity. (The website and the app keep
        separate identities unless you have linked them with a key backup.)
      </P>

      <H>8 · Appeals</H>
      <P>
        If we deny a request, you may appeal through the same form (choose “appeal” on the
        denied request); we decide appeals within 60 days. If you are dissatisfied with the
        outcome, you may contact the Maryland Attorney General’s Consumer Protection
        Division (marylandattorneygeneral.gov).
      </P>

      <H>9 · Children</H>
      <P>VoteRight is a civic platform for voters and is not directed at children.</P>

      <H>10 · Changes and status</H>
      <P>
        This notice changes only by being republished here with a new date. While the pilot
        carries fictional sample data (all candidates and positions are clearly labeled
        fictional), the practices described above are already in force for the data of real
        visitors. English controls; the Spanish version is provided for convenience.
      </P>
      <P>Version: v1.1 · November 28, 2026</P>
    </>
  );
}

function SpanishNotice({ lang }: { lang: string }) {
  return (
    <>
      <H>1 · Quiénes somos</H>
      <P>
        VoteRight es una plataforma de información cívica en fase piloto en el área de
        Washington, D.C. — los condados de Montgomery y Prince George's en Maryland, los
        condados de Fairfax y Arlington en Virginia, y el Distrito de Columbia. Este aviso
        explica qué datos personales procesa la plataforma y por qué. Los derechos de los
        residentes de Maryland bajo la Ley de Privacidad de Datos en Línea de Maryland
        (MODPA, Md. Code, Com. Law §14-4601 y ss., vigente desde el 1 de octubre de 2025,
        aplicable al procesamiento desde el 1 de abril de 2026) se describen abajo. La Ley
        de Protección de Datos del Consumidor de Virginia y la ley de privacidad de D.C.
        podrían otorgar a los residentes de Virginia y D.C. derechos distintos o
        adicionales — esa sección está pendiente de revisión legal (COUNSEL-REVIEW.md,
        punto C4) y todavía no se refleja aquí.
      </P>

      <H>2 · Qué recopilamos — y qué deliberadamente no</H>
      <P>
        No hay cuentas. Tu identidad en VoteRight es una cookie anónima del navegador
        (<code>vr_uid</code>) — en la aplicación móvil, un identificador equivalente
        guardado en el almacenamiento seguro del teléfono. Solo almacenamos un hash
        irreversible de ese identificador, nunca el identificador; deja de funcionar tras
        400 días sin uso y puedes terminarlo cuando quieras. Recopilamos: un nombre visible opcional; tus prioridades de
        política en tus propias palabras (privadas por defecto); tu participación cívica
        (argumentos, apoyos, propuestas — actos públicos, atribuidos por diseño); señales
        privadas (votos de acuerdo, papeletas de referendo) tratadas como describe la
        sección 4; y tu <em>jurisdicción</em> de residencia autodeclarada.
      </P>
      <P>
        Deliberadamente no recopilamos: tu nombre (salvo que lo configures), teléfono ni
        ubicación precisa. <strong>El correo electrónico es una excepción, y es
        totalmente opcional</strong> — si eliges añadir uno en Notificaciones, se usa solo
        para avisarte por correo cuando un debate en el que participas cierre o se pueda
        pedir la votación; nunca se usa para identidad, verificación, marketing ni ninguna
        otra cosa, y puedes eliminarlo cuando quieras.
      </P>
      <P>
        <strong>Las donaciones son una segunda excepción, independiente.</strong> El pago
        obligatorio de $5 para verificar tu identidad nunca nos pide tu nombre ni tu correo.
        Pero si decides dar más que eso, la página de pago de nuestro procesador recopila tu
        nombre y correo, y los conservamos en nuestros propios registros — únicamente para
        poder acreditar tu donación y, si corresponde, emitir documentación fiscal, incluso
        de forma retroactiva si el estatus de exención de impuestos de VoteRight se otorga
        después cubriendo una fecha anterior. Esto nunca se usa para marketing ni para nada
        relacionado con tu participación cívica, y se mantiene completamente separado de tu
        identidad anónima en VoteRight.
      </P>
      <P>
        <strong>Tu dirección nunca se almacena</strong> — al verificar, se comprueba su
        formato y se envía al servicio público de geocodificación de la Oficina del Censo
        de EE. UU., que la resuelve a una jurisdicción y distritos (p. ej., “Condado de
        Montgomery” o “Ciudad de Rockville”). Mientras la escribes, el campo de dirección
        también puede enviar lo que has escrito al servicio Places de Google para sugerir
        direcciones. Después conservamos solo los identificadores de jurisdicción y
        distrito y un hash irreversible con clave de la dirección encontrada — usado para
        una sola cosa: limitar cuántas personas pueden verificarse desde la misma dirección
        — y descartamos la dirección. Nunca se compara con ningún padrón electoral. No hay
        rastreadores de terceros, ni analítica, ni tecnología publicitaria en ninguna
        página.
      </P>
      <P>
        <strong>Prevención de abusos.</strong> Para las acciones que podrían manipularse a
        gran escala (verificar una dirección, apoyar una propuesta o una campaña, pedir una
        papeleta, pagar la cuota de verificación) registramos un hash irreversible de la
        red desde la que llegó tu solicitud, y podemos comprobar en qué país está esa red.
        Tu dirección IP no se almacena. En un pago de verificación también conservamos un
        hash irreversible de la huella de la tarjeta o cuenta bancaria, proporcionada por
        nuestro procesador de pagos, para limitar cuántas personas puede verificar un mismo
        medio de pago. Un revisor puede examinar estas señales si algo parece coordinado;
        nunca se usan para otro fin.
      </P>

      <H>3 · Fines y minimización</H>
      <P>
        Todo lo que recopilamos existe para prestar el servicio que pides — mostrar tu
        boleta, calcular tus coincidencias y permitirte participar en debates y referendos
        consultivos. No vendemos datos personales, no mostramos publicidad dirigida y no
        hacemos perfilados con efectos legales o similares. Por eso, señales como Global
        Privacy Control nos piden detener cosas que nunca hacemos.
      </P>

      <H>4 · Actos públicos, señales privadas y retención</H>
      <P>
        Cada acción se etiqueta en el momento de realizarla. Los <strong>actos
        públicos</strong> (publicar un argumento, apoyar una propuesta o campaña) son
        expresión cívica, atribuida y persistente — como firmar una petición pública. Las{" "}
        <strong>señales privadas</strong> son distintas: las papeletas se guardan contra una
        ficha de un solo uso, nunca tu nombre, y tras certificar el resultado el vínculo se
        elimina de forma permanente; los votos de acuerdo y procedimentales se borran al
        cerrar el debate, dejando solo conteos anónimos. Tus prioridades son privadas y se
        eliminan a petición.
      </P>
      <P>
        <strong>Copias de seguridad.</strong> Guardamos copias de seguridad de la base de
        datos para poder restaurar el servicio tras una falla. La copia más antigua se
        conserva hasta 12 meses. Los datos eliminados del sistema — incluidos los borrados
        a petición tuya y los vínculos de papeleta ya cortados — permanecen en esas copias
        hasta que caducan según ese calendario. Las copias solo se usan para restaurar el
        servicio.
      </P>

      <H>5 · Quién procesa datos por nosotros</H>
      <P>
        La aplicación y su base de datos funcionan en un servidor que alquilamos y operamos
        nosotros mismos, en Estados Unidos. Estas partes tratan datos por nuestra cuenta,
        cada una solo para el fin indicado: <strong>Cloudflare, Inc.</strong> encamina y
        protege el tráfico del sitio, por lo que ve la dirección de red de cada solicitud;{" "}
        <strong>Stripe, Inc.</strong> procesa la cuota de verificación, las membresías y las
        donaciones — recibe la información de facturación que requiera cada método de pago
        y, en las donaciones, tu nombre y correo como se describe en la sección 2,
        directamente desde su propia página de pago; nosotros nunca recibimos ni
        almacenamos los datos de tu tarjeta; <strong>el geocodificador de la Oficina del
        Censo de EE. UU.</strong> y, cuando las sugerencias de dirección están activas,{" "}
        <strong>Google Places</strong> reciben la dirección que introduces al verificar,
        como se describe en la sección 2; <strong>Resend</strong> entrega los correos de
        notificación, solo si añadiste un correo; y <strong>Expo</strong>, con el servicio
        de notificaciones de Apple o Google, entrega notificaciones a la aplicación móvil
        si las permitiste. Cuando se cita una fuente pública en el sitio podemos pedir al{" "}
        <strong>Internet Archive</strong> que guarde una copia de esa página pública; no se
        envía ningún dato personal. Ninguna otra parte recibe datos personales. Solo
        divulgamos datos si la ley nos obliga — y el diseño de secreto de papeleta de la sección 4 hace que ni una
        divulgación forzada de la base de datos pueda reconstruir quién votó qué tras la
        certificación.
      </P>

      <H>6 · Datos sensibles</H>
      <P>
        No recopilamos las categorías que MODPA define como sensibles (salud, datos
        biométricos o genéticos, geolocalización precisa, origen racial o étnico, creencias
        religiosas, vida sexual u orientación, ciudadanía o estatus migratorio, origen
        nacional, datos de menores). Tus prioridades son opiniones políticas — no “datos
        sensibles” bajo MODPA — pero las tratamos con un estándar más estricto de todos
        modos: privadas por defecto, nunca vendidas ni compartidas, eliminadas a petición.
      </P>

      <H>7 · Tus derechos y cómo ejercerlos</H>
      <P>
        Los residentes de Maryland pueden: <strong>acceder</strong> a sus datos;{" "}
        <strong>corregir</strong> inexactitudes; <strong>eliminar</strong> sus datos; obtener
        una <strong>copia portable</strong>; y excluirse de venta, publicidad dirigida y
        perfilado significativo (nada de lo cual hacemos). Envía cualquier solicitud con el{" "}
        <Link href={`/privacy/request?lang=${lang}`}>formulario de solicitud de privacidad</Link>{" "}
        — sin correo ni cuenta; la solicitud queda ligada a la misma identidad anónima que
        los datos. Respondemos en 45 días (prorrogables una vez por 45 días en casos
        complejos, avisándote). Ejercer tus derechos nunca afecta el servicio.
      </P>
      <P>
        <strong>La eliminación, con precisión:</strong> tu identidad se seudonimiza; se
        eliminan tu nombre visible, correo, jurisdicción y distritos de residencia,
        registros de verificación, prioridades, sugerencias de prioridades, señales
        privadas, ajustes de notificación, claves de API y todas tus sesiones activas; se
        cortan los vínculos de tus fichas de papeleta; y se corta el vínculo entre tú y
        cualquier registro de pago (el registro de pago se conserva como registro
        financiero, y cualquier membresía se cancela). Los actos cívicos públicos
        permanecen — atribuidos a “Resident” — igual que una petición firmada no se
        des-firma al mudarte. Las copias de seguridad caducan como describe la sección 4.
      </P>
      <P>
        En la aplicación móvil, usa <strong>Ajustes → Privacidad y mis datos</strong>: la
        solicitud queda ligada a la identidad de la propia aplicación. (El sitio web y la
        aplicación mantienen identidades separadas salvo que las hayas vinculado con una
        copia de tu clave.)
      </P>

      <H>8 · Apelaciones</H>
      <P>
        Si denegamos una solicitud, puedes apelar con el mismo formulario (elige “apelación”
        sobre la solicitud denegada); decidimos apelaciones en 60 días. Si no estás
        conforme, puedes contactar a la División de Protección al Consumidor del Fiscal
        General de Maryland (marylandattorneygeneral.gov).
      </P>

      <H>9 · Menores</H>
      <P>VoteRight es una plataforma cívica para votantes y no está dirigida a menores.</P>

      <H>10 · Cambios y estado</H>
      <P>
        Este aviso solo cambia al republicarse aquí con nueva fecha. Mientras el piloto usa
        datos de muestra ficticios (todos los candidatos están claramente marcados como
        ficticios), las prácticas descritas ya rigen para los datos de visitantes reales. La
        versión en inglés prevalece; esta traducción se ofrece por conveniencia.
      </P>
      <P>Versión: v1.1 · 28 de noviembre de 2026</P>
    </>
  );
}

export default async function PrivacyPage({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string; recovered?: string }>;
}) {
  const sp = await searchParams;
  const lang = langFrom(sp.lang);
  const d = t(lang);
  return (
    <>
      <SiteHeader lang={lang} path="/privacy" />
      <div className="pagepad">
        <p className="backline">
          <Link href={`/me?lang=${lang}`}>← {d.nav_me}</Link>
        </p>
        <div className="pagetitle">{d.priv_h}</div>
        {sp.recovered === "1" && <p className="pill kept">{d.key_import_recovered_ok}</p>}
        {lang === "es" ? <SpanishNotice lang={lang} /> : <EnglishNotice lang={lang} />}
        <Link className="btn" href={`/privacy/request?lang=${lang}`} style={{ marginTop: "1rem" }}>
          {d.priv_request_btn}
        </Link>
        <Link className="btn secondary" href={`/subscribe?lang=${lang}`} style={{ marginTop: "0.5rem", display: "inline-block" }}>
          {d.sub_h}
        </Link>
        <div id="key-settings">
          <KeySettings d={d} />
        </div>
      </div>
    </>
  );
}
