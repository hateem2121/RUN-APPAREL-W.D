import '../company.css'
import '../privacy.css'
import type { Metadata } from 'next'
import { ConsentChange } from '../../../components/site/ConsentChange'
import { LegalParts } from '../../../components/site/LegalParts'
import { OnThisPage, type PageSection } from '../../../components/site/OnThisPage'
import { getSiteSettings } from '../../../lib/content'
import { buildMetadata } from '../../../lib/seo'
import { formatAddress } from '../../../lib/structuredData'
import { HeadlineFonts } from '../../../components/site/HeadlineFonts'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = buildMetadata({
  title: 'Privacy Notice: What We Collect and Why',
  description:
    'What RUN APPAREL does with personal data. Nothing is stored on your device, and no tracker runs, unless you choose it.',
  path: '/privacy',
})

/**
 * ⚠️ REQUIRED, AND ABSENT UNTIL 2026-09-07 (audit FA-O-75, FA-O-76).
 *
 * The trigger for a privacy notice is PROCESSING PERSONAL DATA, not setting cookies. Both
 * surfaces process at least an IP address, and the 3D viewer sends data to two third
 * parties — Cloudflare, and Sentry in the United States, which is an international
 * transfer. UK/EU GDPR Articles 13-14 require the notice regardless of cookies, and the UK
 * Data (Use and Access) Act 2025, in force since 5 February 2026, relaxes CONSENT for some
 * analytics without removing the notice.
 *
 * ⚠️ THE "NO COOKIES" CLAIM IS MEASURED, NOT ASPIRATIONAL, AND IT IS WORTH NOT BREAKING.
 * Audited 2026-09-06 across every page of both surfaces: zero cookies, zero localStorage,
 * zero sessionStorage (FA-O-74). That is what makes a consent banner unnecessary here —
 * consent under ePrivacy/PECR is triggered by storing or reading information on the
 * visitor's device, and there is none. Cloudflare Web Analytics is cookieless by design.
 * Most sites cannot say this. Anything that adds device storage makes this page wrong AND
 * puts a banner on every page of the site.
 *
 * Since the shared menu bar (2026-09-24) one key, `run-theme`, is written when a visitor
 * PRESSES the light/dark switch on either host, and never on a plain visit; the page says
 * so in words the owner approved on 2026-09-23. e2e/themeSwitch.spec.ts fails if a press
 * ever keeps anything else.
 *
 * Since the language note (2026-11-16) a second key, `run-language-note`, is written when a visitor
 * CLOSES the note, uses its link or uses the bar's own language link, and never when the note is
 * merely shown (packages/shared/src/languageNote.ts). The ICO's "What are the exceptions?" page
 * (read 2026-11-16) lists "Remembering the language the subscriber or user selects" under the
 * 'appearance' exception, which asks for clear information and a simple way to object: hence the
 * sentence, and its last line on clearing it. e2e/languageNote.spec.ts fails if showing the note
 * ever stores anything.
 *
 * ⚠️ CLOUDFLARE ANALYTICS IS DESCRIBED IN THE PRESENT TENSE ON PURPOSE. The marketing site
 * contacts nobody today only because `CF_ANALYTICS_TOKEN` is unset, so `Analytics.tsx`
 * renders nothing — and turning it on is on the owner's checklist. A notice that had to be
 * edited at the same moment as a deploy is a notice that would have been wrong for however
 * long that took. The viewer already contacts both parties.
 *
 * ⚠️ THE "NO COOKIES" PARAGRAPH ABOVE DESCRIBES THE SITE UNTIL 2026-09-30, AND IS KEPT AS
 * THE RECORD OF WHY THERE WAS NO BANNER. On that day the owner asked for Google Analytics
 * and Apollo's website visitor tracker on every page. Both keep an identifier in the
 * browser, so the site now asks every visitor first (`ConsentBanner.tsx`), and this page
 * says so. What is still measured and still true: a visit on which nobody presses Accept
 * sets no cookie, stores nothing and contacts neither company. `e2e/consent.spec.ts` and
 * `e2e/privacyClaims.spec.ts` hold the page to that. Apollo is held to identifying
 * COMPANIES, never people: the page policy refuses the script it would need for the
 * latter (`TRACKER_CSP` in packages/shared/src/consent.ts).
 *
 * Cookie-question wording (the lede, "If you accept the cookie question", and the three
 * sentences it added further down) approved by the owner 2026-09-30.
 *
 * PostHog joined the same question on 2026-10-04 (owner decision; `packages/shared/src/
 * consent.ts` has why). Its sentences are held to the code: typing is masked in the browser
 * (`maskAllInputs`), and "never tell PostHog who you are" is `person_profiles:
 * 'identified_only'` with no `identify` call anywhere. "30 days" is the project's recording
 * retention and "up to seven years" its plan's analytics retention, both read through
 * PostHog's API on 2026-10-04.
 *
 * Meta's Pixel joined the same question on 2026-12-09 (owner decision; the plan was reviewed and
 * every Meta sentence below, and the banner's, approved word for word that day). Under the same
 * Accept: one question still covers every tracker. Meta's Business Tools Terms ask for the opt-out
 * links (aboutads.info, youronlinechoices.eu). "Where it goes" no longer says nothing is shared for
 * advertising, because Meta measures and shows ads; Google's "switched off its advertising
 * features" is still true and stays. Meta is left out of "So do …": whether it works under such
 * protections was not checked. How long Meta keeps data on its own side is not printed (not
 * checked).
 *
 * The sentence naming Meta's two cookies (`_fbp`, and `_fbc` after an ad click) was written the same
 * day from a live measurement (Accept on wear-run.com with every Meta event request blocked: both on
 * `.wear-run.com`, 90.0 days; `_fbc` only when the address carries Meta's ad-click id; the tag's name
 * is kept out of this file because src/pageCache.test.ts refuses any page source that names a
 * tracking tag) and approved by the owner word for word on 2026-12-09, after #621 merged. "90 days"
 * is the cookies' lifetime in the browser, not how long Meta keeps anything. Nothing is said about
 * Meta's "measure conversions on customer devices": Meta's help page "How to turn on measuring
 * conversions on customer devices" (facebook.com/business/help/2192875204996675, read 2026-12-09)
 * says "Your website must require people to log in to an account using an email address or mobile
 * phone number", and this site has no visitor login. Pinned by e2e/privacyClaims.spec.ts;
 * `forgetTrackers` removes both cookies.
 *
 * NOT LEGAL ADVICE. This is a factual account of what the software does, plus the
 * mainstream reading of the rules as of September 2026. Wording approved by the owner
 * 2026-09-07; a solicitor should review it before it carries any weight. Visit-records
 * wording approved by the owner 2026-09-15. The form's new details, attached files and Resend
 * (the notification email's carrier, unnamed until then) approved by the owner 2026-09-29.
 * Booking a call through Apollo (the home page's "Or book a call", D40), both sentences approved
 * word for word by the owner 2026-10-16: a booking reaches Apollo whatever the cookie answer.
 *
 * Stitch Loop (Google Labs' product agent) was connected to the PostHog and Sentry accounts on
 * 2026-12-12. The one sentence naming it, at the end of "When something breaks", was chosen word for
 * word by the owner the same day, in its shorter form; Google's location is left out because it was
 * not checked. "Where it goes" gained a second sentence the same day (owner's yes to the reviewer's
 * finding): Sentry runs whatever the cookie answer, so Google's reading of it is not consent-only; no
 * contractual protections are claimed for it, as none were checked. "When you visit" gained a third
 * the same day: the owner gave Stitch Loop a read-only Cloudflare token that includes Workers
 * Observability. The four Workers that serve the site keep invocation logs (`observability.enabled`
 * with no `invocation_logs` override in apps/cms/wrangler.jsonc, wrangler.site.jsonc,
 * wrangler.door.jsonc and apps/viewer/wrangler.jsonc; the apex-404 Worker, which serves only the
 * document links, has `invocation_logs: false`). Cloudflare's Workers Logs page
 * (developers.cloudflare.com/workers/observability/logs/workers-logs/, read 2026-12-12) says each
 * invocation log holds the request, the response and related metadata; its changelog entry
 * (developers.cloudflare.com/changelog/post/2025-04-07-increase-trace-events-limit/) says request
 * metadata and headers are captured. The same page's Limits table gives a maximum log retention of
 * 7 days (Workers Pricing: 3 days on Free, 7 on Paid; both read 2026-12-12), so "kept briefly by our
 * providers and then deleted" holds for this log. After the post-merge review the same day the
 * owner approved three more changes: "a Google tool" where Stitch Loop is first named, Cloudflare's request log beside Sentry in
 * "Where it goes", and one retention line, because Stitch Loop's privacy panel (read 2026-12-12)
 * gives no retention period. All pinned by e2e/privacyClaims.spec.ts.
 */
/**
 * The notice's parts, each a real heading since polish X4 (2026-10-04): they were small code-style
 * labels, smaller than the words under them, and the right half of the page was empty. The same
 * list draws "On this page" beside the text.
 */
const SECTIONS = [
  { id: 'who-we-are', title: 'Who we are' },
  { id: 'what-we-collect', title: 'What we collect, and when' },
  // People we email first (owner's brief, 2026-10-07). Outreach emails link to `#outreach`, so
  // the id is a contract; `e2e/privacy.spec.ts` holds it.
  { id: 'outreach', title: 'When we write to you first' },
  // The careers form (owner-approved words, 2026-10-07); the form's privacy line links here.
  { id: 'job-applications', title: 'Job applications' },
  // The tech pack template's download form (owner-approved words, 2026-11-06); the form's notice
  // beside its button links here, so the id is a contract too.
  { id: 'template-downloads', title: 'Template requests' },
  { id: 'why-we-are-allowed', title: 'Why we are allowed to' },
  { id: 'how-long-we-keep-it', title: 'How long we keep it' },
  { id: 'where-it-goes', title: 'Where it goes' },
  { id: 'your-rights', title: 'Your rights' },
] as const satisfies readonly PageSection[]

/**
 * Where data requests and "stop emailing me" go (owner, 2026-10-07; the mailbox exists and
 * reaches the owner). Only this page uses it: the footer and the contact page show the Site
 * Settings email, inquiry@ since 2026-10-11 (partner@ before).
 */
const PRIVACY_EMAIL = 'privacy@wear-run.com'

const heading = (id: (typeof SECTIONS)[number]['id']) => {
  const section = SECTIONS.find((entry) => entry.id === id)
  return (
    <h2 id={id} className="product-card__name prose__heading">
      {section?.title}
    </h2>
  )
}

export default async function PrivacyPage() {
  const settings = await getSiteSettings()

  return (
    <>
      <section className="site-hero">
        <div className="blueprint site-hero__grid" aria-hidden="true" />
        <div className="site-container">
          <p className="label">[ Privacy ]</p>
          {/* `hero-legal`: this headline never swaps fonts mid-visit (site.css, 2026-10-01). */}
          <HeadlineFonts />
          <h1 className="display display--hero hero-legal">
            We store nothing <span className="serif-accent">you did not&nbsp;choose.</span>
          </h1>
          <p className="site-lede">
            Nothing is stored on your device, and no tracker runs, unless you choose it. We ask
            once, on this site and on our 3D reference pages alike. If you accept, Google Analytics,
            Apollo, PostHog, Ahrefs and Meta count your visit; if you decline, or do not answer,
            none of them ever loads. If you accept, your browser also keeps, for this visit only,
            the page&nbsp;you arrived on and the website or campaign that sent you, so an inquiry
            you send tells us how you found us. Your browser also keeps the light or dark setting,
            and only after you press that switch. It keeps one more thing: that you closed the
            language note under the menu, or chose a language. While the note is only shown, nothing
            is kept. Clearing this site’s data in your browser removes both.
          </p>
        </div>
      </section>

      <section className="site-section" data-site-reveal>
        <div className="site-container legal legal--beside">
          <OnThisPage sections={SECTIONS} />
          <div className="prose legal__body">
            <LegalParts>
              {heading('who-we-are')}
              <p>
                {settings.companyName}, {formatAddress()}.
              </p>

              {heading('what-we-collect')}
              <p>
                <strong>When you visit.</strong> Our hosting provider, Cloudflare, processes your IP
                address, the page you asked for and your browser type in order to serve the site and
                protect it from abuse. Cloudflare also keeps a log of these requests, and Stitch
                Loop, a Google tool, can read it. We use Cloudflare Web Analytics, which counts
                visits without cookies and without identifying you.
              </p>
              {/* Turnstile, owner 2026-11-11 (lib/turnstile.ts). Cloudflare requires this link for its
                invisible mode. e2e/privacyClaims.spec.ts pins these words. */}
              <p>
                <strong>When you start filling in the contact form.</strong> Cloudflare Turnstile
                checks, in the background, that a person and not a program is sending it. It loads
                only then, never on a plain visit. Cloudflare explains what it processes in its{' '}
                <a href="https://www.cloudflare.com/turnstile-privacy-policy/">
                  Turnstile privacy addendum
                </a>
                .
              </p>
              {/* YouTube, for the long ORBX film alone (`BallFilmPlayer.tsx`, 2 Jan 2027). What YouTube says of
                its privacy-enhanced mode: support.google.com/youtube/answer/171780, read that day. */}
              <p id="youtube">
                <strong>When you load our film.</strong> Our page on how the ORBX ball is made can
                show a film in YouTube’s player. YouTube belongs to Google. The player loads if you
                press “Load the film”, or at once if you accepted the cookie question; before that,
                nothing is sent to YouTube. It then receives your IP address, your browser type, the
                address of our site, which film you watch and how you play it, and it can store
                information in your browser. We use YouTube’s privacy-enhanced mode, in which,
                YouTube says, a view is not used to personalize what you see on YouTube. Google
                explains what it does with data in its{' '}
                <a className="prose__link" href="https://policies.google.com/privacy">
                  privacy policy
                </a>
                .
              </p>
              <p id="cookies">
                <strong>If you accept the cookie question.</strong> Five more services start, and
                only then. Google Analytics, from Google, sets cookies named <code>_ga</code> so
                that it can tell us how many people visit, which pages they read, whether they tap
                our WhatsApp, phone, email or video-call booking link and where on the page, whether
                they turn a garment in 3D or ask us about it, which country they are in and which
                website sent them. We have switched off its advertising features. Apollo, a service
                based in the United States, stores an identifier in your browser and tells us which
                companies visited, by matching your connection to a company. We use it to recognize
                companies, not people, and our pages block the part of it that identifies
                individuals. PostHog, a service based in the United States, stores an identifier in
                your browser and records how you use our pages (where you click, scroll and move the
                pointer) as a replay we can watch, so that we can see which parts of our pages are
                hard to use. Anything you type into a form is hidden in your browser before the
                recording leaves it, and we never tell PostHog who you are. Ahrefs, a service based
                in Singapore, counts which pages are read without cookies and without keeping your
                IP address, and stores nothing in your browser. Meta, the company behind Facebook
                and Instagram, stores identifiers in your browser through its Meta Pixel and can
                match your visit to your Facebook or Instagram account. They are two cookies that
                belong to this site and last 90 days: <code>_fbp</code>, and <code>_fbc</code> if
                you arrived from one of our Facebook or Instagram ads. It tells us when a visit, an
                inquiry or a tap on our WhatsApp, phone, email or video-call booking link follows
                one of our Facebook or Instagram ads, and it uses your visit to measure our ads and
                to show you our ads. It receives your IP address, your browser type and the pages
                you visit. We do not send Meta your name, your email address or what you type into
                our forms. You can stop Meta using this for ads by declining here, in your Facebook
                or Instagram ad settings, or at{' '}
                <a className="prose__link" href="https://www.aboutads.info/choices/">
                  aboutads.info/choices
                </a>{' '}
                or{' '}
                <a className="prose__link" href="https://www.youronlinechoices.eu/">
                  youronlinechoices.eu
                </a>
                . If you decline, or never answer, none of these services is loaded and nothing is
                stored. YouTube’s player is separate: on our page with the film of the ORBX ball it
                loads if you accept, or if you load the film yourself, as described above.
              </p>
              {/* Global Privacy Control, owner 2026-12-09: these words approved word for word that day,
                held to the code by `effectiveConsent` / `questionAvailable` (packages/shared/src/
                consent.ts) and pinned by e2e/privacyClaims.spec.ts. The space in "in&nbsp;your" does
                not break (same words): Chromium and Firefox wrapped "…switch that setting off in" onto
                one 76-character line, one past the 75 that e2e/legibility.spec.ts allows (#616). The
                break was AFTER "in", so gluing "off in" moved nothing; this one sends "in" down
                (longest line 73 in both, WebKit 68, at 768/1180/1440px, measured 9 Dec 2026). */}
              <p id="gpc">
                If your browser sends Global Privacy Control and you have not accepted the cookie
                question, we treat it as declining: the question is not shown, none of these
                services is loaded, and anything they stored in your browser for this site is
                removed. To accept, switch that setting off in&nbsp;your browser.
              </p>
              <p>
                You can change your mind at any time. Declining after accepting removes what these
                services stored in your browser for this site. What Meta keeps on its own side is
                governed by its policy and your Facebook or Instagram settings. What YouTube stored
                in your browser belongs to YouTube’s own address, so we cannot remove it: you can,
                in your browser’s settings.
              </p>
              <p>
                <ConsentChange />
              </p>
              <p>
                <strong>When you open a document we share with you.</strong> Our catalog and company
                profile open from private links. When one is opened, we record the day and time; the
                approximate location (country, region and city), its time zone, and the name of the
                network your connection comes from; your type of device, system, browser and
                language; the website you came from; how far you scrolled; the time between your
                first and last activity on it that day; and whether you downloaded the file. We do
                not record your IP address. To count how many different people opened a document
                each day, we use a code made from your connection and a secret that is replaced and
                deleted every day, so it cannot be traced back to you or linked across days. If your
                browser sends a Global Privacy Control signal, we count the visit and record nothing
                else.
              </p>
              <p>
                <strong>When something breaks.</strong> Our 3D reference pages report technical
                faults to Sentry, a service based in the United States, so that we can fix them. A
                report contains the error and the page it happened on. Your IP address reaches
                Sentry with the report, as it does with any connection, but Sentry is set not to
                store it. A report does not include your name, cookies or anything you type. Stitch
                Loop, a Google tool we use to fix problems on our pages, can read what PostHog and
                Sentry collect.
              </p>
              <p>
                <strong>When you contact us.</strong> If you email us, message us on WhatsApp or
                send an inquiry through this site, we keep what you send — your name, company,
                contact details and the inquiry itself — so that we can reply, and so that we can
                fulfill your order if we go on to work together. An inquiry sent through this site
                can also include your job title, country, phone number, a subject, any files you
                attach, the page you sent it from and, if you accepted the cookie question, the page
                you arrived on, the page you were on before our contact page, and the website or
                campaign that sent you. Attached files are stored privately with Cloudflare, never
                at a public address, and only our team can open them. If you book a call through our
                booking page, what you enter there is collected by Apollo, a service based in the
                United States, which passes it to us so that we can hold the call.
              </p>

              {/*
               * UK and EU GDPR Article 14 (details not collected from the person) and Article 21 (the
               * right to object), from the owner's brief of 2026-10-07; every fact is the owner's. Two
               * things are left out on purpose until the owner confirms them in writing: any safeguard for the
               * transfers abroad, and "no tracking in our emails" (some are sent through Apollo, and
               * whether its open and click tracking is off is not yet checked).
               */}
              {heading('outreach')}
              <p>
                {settings.companyName}, {formatAddress()}, sometimes emails people at other
                businesses who have not written to us first, to offer sportswear and apparel
                manufacturing.
              </p>
              <p>
                <strong>What we hold about you.</strong> Your name, job title, work email address,
                company, country and city. Where available, also your seniority, department,
                LinkedIn page address and work phone number.
              </p>
              <p>
                <strong>Where we got it.</strong> Mostly from Apollo (apollo.io), a business contact
                directory. Some comes from your company’s own website, from public open data
                (Wikidata and OpenStreetMap) and, for UK companies, from the Companies House
                register.
              </p>
              <p>
                <strong>Why we are allowed to.</strong> Our legitimate interest in offering
                manufacturing to businesses whose work fits it. We only write to you about your
                professional role.
              </p>
              <p>
                <strong>What we send.</strong> We send up to four short emails. If you reply, the
                conversation continues as a normal business inquiry.
              </p>
              <p>
                <strong>How we choose whom to write to.</strong> By job title and by the company’s
                industry. No decision with legal or similarly significant effects on you is made
                automatically.
              </p>
              <p>
                <strong>Who helps us.</strong> Apollo, based in the United States, supplies contact
                details and sends some of our emails. Twilio SendGrid, based in the United States,
                delivers our emails. Hostinger hosts our mailboxes. Our customer records are kept in
                our own system, on our own computer in Pakistan, reached securely through
                Cloudflare. This means your details are handled outside the EU and the UK, including
                in Pakistan and the United States.
              </p>
              <p>
                <strong>How long we keep it.</strong> If you never reply, we keep your details for 2
                years after our last email, then remove them. If you ask us to stop, we keep only
                your email address on a do-not-contact list, for as long as needed so that we never
                email you again.
              </p>
              {/* Article 21: "clearly and separately from any other information" (ICO). Its own
                paragraph, in the owner's exact words, ruled apart (`.legal__object`). */}
              <p className="legal__object">
                <strong>You can tell us to stop at any time.</strong> Reply to any of our emails, or
                write to{' '}
                <a className="prose__link" href={`mailto:${PRIVACY_EMAIL}`}>
                  {PRIVACY_EMAIL}
                </a>
                , and we will never email you again.
              </p>
              <p>
                {/* Worded to break short: the first wording ran to 76 characters at 768px (legibility
                  e2e), measured in the browser before this one (71). */}
                <strong>Your other rights.</strong> Ask us for a copy of what we hold about you, or
                ask us to correct it, delete it or limit how we use it. You can also ask to receive
                it in a portable form. Write to{' '}
                <a className="prose__link" href={`mailto:${PRIVACY_EMAIL}`}>
                  {PRIVACY_EMAIL}
                </a>
                .
              </p>
              <p>
                {/* The Information Commission since 30 September 2026: the Data (Use and Access) Act
                  2025, section 118, abolished the office of Information Commissioner on that day (SI
                  2026/1015, legislation.gov.uk, read 2026-11-05). Its site is still ico.org.uk. */}
                <strong>Complaints.</strong> You may complain to the data protection authority in
                your country. In the UK that is the Information Commission (
                <a className="prose__link" href="https://ico.org.uk">
                  ico.org.uk
                </a>
                ).
              </p>

              {heading('job-applications')}
              <p>
                <strong>When you apply for a job.</strong> If you apply through the form on our
                careers page, we keep what you send — your name, phone number and the work you do,
                and, if you add them, your email address, years of experience, a note and one CV —
                so that our HR team can consider you for work with us and contact you about it.
              </p>
              <p>
                <strong>Your CV</strong> is stored privately with Cloudflare, never at a public
                address, and only our team can open it. When you send an application, Resend
                delivers a notification to our HR team.
              </p>
              <p>
                <strong>Why we are allowed to.</strong> To consider your application and take the
                steps you ask for before any job offer.
              </p>
              <p>
                <strong>How long we keep it.</strong> We keep your application, and any CV, for up
                to 12 months, then delete it. If you would like it deleted sooner, email us and we
                will.
              </p>

              {/*
               * The tech pack template's download form (C1; the owner approved these words and chose
               * each legal setting on 2026-11-06: legitimate interests, 2 years from the last contact,
               * subscribers kept until they stop, "nothing else" covering email, WhatsApp and phone,
               * Resend and Hostinger). The form's line beside its button links `#template-downloads`.
               * The mailbox is the Site Settings email, the address the download route sends the notice
               * to (`download/route.ts`), so this sentence names where the notice really goes.
               */}
              {heading('template-downloads')}
              <p>
                <strong>When you request a template.</strong> To request one of our free templates
                (the tech pack, the size chart and grading template, the costing sheet or the
                factory checklist), you give us your name, company email address, company and
                country, and, if you choose, your WhatsApp number and job title. The first four are
                required; without them, we cannot consider your request.
              </p>
              <p>
                <strong>What we do with them.</strong> We keep your details in our website&rsquo;s
                system and email them to our {settings.email} mailbox and to M. Hateem Jamshaid, our
                Business Development Director. We review each request; if we approve it, we email
                you the template, and if not, we do not write to you.
              </p>
              <p>
                <strong>Why we are allowed to.</strong> Our legitimate interest in answering your
                request for a template and knowing which businesses ask for one.
              </p>
              <p>
                <strong>Updates, only if you ask.</strong> A second box, which starts unticked, lets
                you ask for occasional updates from us. We send them only if you tick it, and we
                keep a record that you did. Every update carries a link to stop them, and you can
                withdraw your consent at any time by writing to{' '}
                <a href={`mailto:${PRIVACY_EMAIL}`}>{PRIVACY_EMAIL}</a>. If you leave the box
                unticked, we send you nothing but the template, if we approve it, and we do not
                email, message or call you unless you write to us first.
              </p>
              <p>
                <strong>How long we keep them.</strong> Your details are kept for 2 years from our
                last contact with you. If you tick the updates box, we keep your email address and
                the record of your yes until you stop the updates. If you stop the updates, we keep
                just your email address, so that no update reaches you again.
              </p>
              <p>
                <strong>Where they go.</strong> Our website&rsquo;s system runs on Cloudflare.
                Resend delivers the request&rsquo;s notice to us and the template&rsquo;s email to
                you, Hostinger hosts our mailboxes, and Google hosts the copy sent to M. Hateem
                Jamshaid. We work in Pakistan, and Cloudflare processes data in places including the
                United States, so your details leave the European Union and the UK.
              </p>

              {heading('why-we-are-allowed')}
              <p>
                To run and secure the website, to see how the documents we share are used, and to
                answer business inquiries — our legitimate interests — and to perform a contract
                where one follows. Google Analytics, Apollo, PostHog, Ahrefs and Meta run only with
                your consent, which you can withdraw above. YouTube’s player loads only with that
                consent, or when you load the film yourself.
              </p>

              {heading('how-long-we-keep-it')}
              <p>
                Inquiry correspondence, including any files you attached, for as long as our
                business relationship needs it; when we delete an inquiry, its files are deleted
                with it. Technical logs and error reports are kept briefly by our providers and then
                deleted. How long Google keeps what Stitch Loop reads is set by Google. Records of
                visits to our shared documents for 12 months, after which they are deleted
                automatically. Google Analytics keeps visit data for 14 months. PostHog keeps
                recordings for 30 days and other visit data for up to seven years. Meta keeps what
                it receives under its own privacy policy (
                <a className="prose__link" href="https://www.facebook.com/privacy/policy/">
                  facebook.com/privacy/policy
                </a>
                ).
              </p>

              {heading('where-it-goes')}
              <p>
                Cloudflare, Sentry and Resend (which delivers our inquiry notifications to us, and
                the templates we send) process data outside Pakistan, including in the United States
                and the European Union, under their standard contractual protections. So do Google,
                PostHog and Ahrefs (in Singapore) if you accepted the cookie question, and Apollo if
                you accepted it or booked a call through it. If you load our film from YouTube,
                Google also processes data outside Pakistan. Through Stitch Loop, Google can also
                read what Sentry collects and Cloudflare’s request log, whatever your cookie answer.
                We do not sell your data. If you accept the cookie question, Meta also receives your
                visit, to measure our Facebook and Instagram ads and to show you our ads; if you
                decline, we share nothing for advertising.
              </p>

              {heading('your-rights')}
              <p>
                You may ask us for a copy of what we hold about you, ask us to correct or delete it,
                or object to our processing. Email{' '}
                <a className="prose__link" href={`mailto:${PRIVACY_EMAIL}`}>
                  {PRIVACY_EMAIL}
                </a>{' '}
                and we will reply within 24 hours.
              </p>
            </LegalParts>
          </div>
        </div>
      </section>
    </>
  )
}
