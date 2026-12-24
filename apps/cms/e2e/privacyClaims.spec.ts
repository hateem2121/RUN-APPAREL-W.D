import { GPC_SUPPORT } from '@run-apparel/shared'
import { expect, test } from './offlineMedia'

/**
 * Pin the privacy notice's substantive claims (SE-09, SE-10).
 *
 * SE-09's honest shape: whether UK/Pakistan law requires a consent banner is a
 * judgement call, not a testable fact. What IS testable, and what the whole judgement
 * rests on, is that the site still (a) sets zero cookies/storage on a plain visit —
 * already covered by `apps/cms/e2e/headers.spec.ts`'s FA-O-13 test — and (b) still SAYS
 * so, in the exact words the reasoning cites. This file covers (b), in a NEW file so
 * nothing here touches `headers.spec.ts`, which is being edited in parallel on its own
 * branch for an unrelated comment.
 *
 * SE-10 wants the page's substance robotted more generally — what is collected and by
 * whom. Built in the same file as SE-09 rather than a second one: they are the same page.
 *
 * Every string below is copied verbatim from `apps/cms/src/app/(frontend)/privacy/page.tsx`
 * (read in full, not just the one paragraph fetched while planning) — a substring match on
 * the live-confirmed text, not a paraphrase, matching `headers.spec.ts`'s own argument for
 * asserting whole values rather than presence-only checks.
 */

test.describe('the privacy notice says what it does (SE-09, SE-10)', () => {
  /*
   * ⚠️ REWRITTEN 2026-09-30, WHEN THE FACT CHANGED. Until then this pinned "No cookies and no
   * tracking identifiers ... That is why you are not being asked to accept anything." The
   * owner then added Google Analytics and Apollo behind a choice shown to every visitor, so
   * that sentence would have been false. What the page promises now is narrower and still
   * testable: nothing is stored and no tracker runs UNLESS the visitor chooses it.
   * `e2e/consent.spec.ts` holds the site to it in a real browser; this holds the words.
   */
  test('SE-09: states that nothing is stored and no tracker runs without the visitor choosing it', async ({
    request,
  }) => {
    const response = await request.get('/privacy')
    expect(response.status()).toBe(200)
    const body = await response.text()
    expect(body).toContain(
      'Nothing is stored on your device, and no tracker runs, unless you choose it. We ask ' +
        'once, on this site and on our 3D reference pages alike.',
    )
    expect(body).toContain('if you decline, or do not answer, none of them ever loads.')
    // The sentence that was true until 2026-09-30 must not survive beside the new one.
    expect(body).not.toContain('No cookies and no tracking identifiers')
    expect(body).not.toContain('you are not being asked to accept anything')
  })

  test('names the five consent-only services, what each learns, and that people are not identified', async ({
    request,
  }) => {
    const body = await (await request.get('/privacy')).text()
    expect(body).toContain('Five more services start, and only then.')
    // The count it replaced on 2026-12-09, when the Meta Pixel joined the same question.
    expect(body).not.toContain('Four more services start')
    expect(body).toContain('Google Analytics, from Google, sets cookies named')
    expect(body).toContain(
      'whether they tap our WhatsApp, phone, email or video-call booking link and where on the page, ' +
        'whether they turn a garment in 3D or ask us about it, which country they are in',
    )
    expect(body).toContain('We have switched off its advertising features.')
    expect(body).toContain(
      'Apollo, a service based in the United States, stores an identifier in your browser and ' +
        'tells us which companies visited',
    )
    // True only while the page policy refuses LiveIntent; see TRACKER_CSP's own test.
    expect(body).toContain('our pages block the part of it that identifies individuals')
    expect(body).toContain(
      'PostHog, a service based in the United States, stores an identifier in your browser and ' +
        'records how you use our pages',
    )
    // True only while consent.ts masks every input and never names a visitor.
    expect(body).toContain('Anything you type into a form is hidden in your browser')
    expect(body).toContain('we never tell PostHog who you are')
    // True only while consent.ts adds Ahrefs' cookie-free script and nothing else of Ahrefs'.
    expect(body).toContain(
      'Ahrefs, a service based in Singapore, counts which pages are read without cookies and ' +
        'without keeping your IP address, and stores nothing in your browser.',
    )
    expect(body).toContain(
      'Declining after accepting removes what these services stored in your browser for this ' +
        'site. What Meta keeps on its own side is governed by its policy and your Facebook or ' +
        'Instagram settings.',
    )
  })

  /*
   * The Meta Pixel (owner-approved word for word, 2026-12-09). True only while consent.ts starts
   * Meta after Accept alone, with Automatic Configuration off and no Advanced Matching: "we do not
   * send Meta your name" is a promise about that code. The opt-out links are asked for by Meta's
   * Business Tools Terms.
   */
  test('names Meta, what its Pixel stores and receives, and how to stop it using the visit for ads', async ({
    request,
  }) => {
    const body = await (await request.get('/privacy')).text()
    expect(body).toContain(
      'If you accept, Google Analytics, Apollo, PostHog, Ahrefs and Meta count your visit;',
    )
    expect(body).toContain(
      'Meta, the company behind Facebook and Instagram, stores identifiers in your browser ' +
        'through its Meta Pixel and can match your visit to your Facebook or Instagram account.',
    )
    // Which identifiers (approved word for word by the owner on 9 Dec 2026, after #621 merged),
    // measured live 9 Dec 2026: `_fbp` on every accepted visit, `_fbc` after an ad
    // click (`?fbclid=`), both on `.wear-run.com` for 90 days; `forgetTrackers` removes both. The
    // English is pinned in two parts because React puts a `<!-- -->` between "days:" and the space
    // before `<code>`; the Russian has no such seam and is pinned whole.
    expect(body).toContain('They are two cookies that belong to this site and last 90 days:')
    expect(body).toContain(
      '<code>_fbp</code>, and <code>_fbc</code> if you arrived from one of our Facebook or ' +
        'Instagram ads.',
    )
    const russian = await (await request.get('/ru/privacy')).text()
    expect(russian).toContain(
      'Это два файла cookie, которые принадлежат этому сайту и хранятся 90 дней: ' +
        '<code>_fbp</code> и, если вы пришли по одному из наших объявлений в Facebook или ' +
        'Instagram, <code>_fbc</code>.',
    )
    expect(body).toContain(
      'It tells us when a visit, an inquiry or a tap on our WhatsApp, phone, email or video-call ' +
        'booking link follows one of our Facebook or Instagram ads, and it uses your visit to ' +
        'measure our ads and to show you our ads.',
    )
    expect(body).toContain(
      'It receives your IP address, your browser type and the pages you visit. We do not send ' +
        'Meta your name, your email address or what you type into our forms.',
    )
    expect(body).toContain(
      'You can stop Meta using this for ads by declining here, in your Facebook or Instagram ad ' +
        'settings, or at',
    )
    expect(body).toContain('href="https://www.aboutads.info/choices/"')
    expect(body).toContain('href="https://www.youronlinechoices.eu/"')
    expect(body).toContain(
      'Google Analytics, Apollo, PostHog, Ahrefs and Meta run only with your consent',
    )
    expect(body).toContain('Meta keeps what it receives under its own privacy policy (')
    expect(body).toContain('href="https://www.facebook.com/privacy/policy/"')
    // Google's own advertising features stay off; Meta is the one that advertises.
    expect(body).toContain('We have switched off its advertising features.')
  })

  // Owner's words, 24 Dec 2026; the English is pinned with the form's other details below. True only
  // while `pageBeforeContact` waits for Accept.
  test('in Russian too, an inquiry can carry the page before the contact page, after Accept', async ({
    request,
  }) => {
    expect(await (await request.get('/ru/privacy')).text()).toContain(
      'а если вы приняли вопрос о файлах cookie, — страницу, на которую вы пришли, страницу, с ' +
        'которой вы перешли на страницу контактов, и сайт или рекламную кампанию, которые вас привели.',
    )
  })

  test('"Where it goes" says Meta receives the visit for ads after Accept, and nothing after Decline', async ({
    request,
  }) => {
    const body = await (await request.get('/privacy')).text()
    expect(body).toContain(
      'We do not sell your data. If you accept the cookie question, Meta also receives your ' +
        'visit, to measure our Facebook and Instagram ads and to show you our ads; if you ' +
        'decline, nothing is shared for advertising.',
    )
    // False once the Pixel runs (until 2026-12-09).
    expect(body).not.toContain('we do not share it for advertising')
  })

  test('SE-10: names what is collected on a plain visit, and by whom', async ({ request }) => {
    const body = await (await request.get('/privacy')).text()
    expect(body).toContain(
      'Our hosting provider, Cloudflare, processes your IP address, the page you asked ' +
        'for and your browser type in order to serve the site and protect it from abuse.',
    )
  })

  test('SE-10: names the error-reporting third party and its location', async ({ request }) => {
    const body = await (await request.get('/privacy')).text()
    expect(body).toContain(
      'Our 3D reference pages report technical faults to Sentry, a service based in the ' +
        'United States, so that we can fix them.',
    )
    /*
     * PRIV-02 (audit 29 Nov 2026; owner's decision 30 Nov): Sentry's "Prevent Storing of IP
     * Addresses" is ON for the organisation and all three projects (read 30 Nov, E-098), and the
     * viewer sends `dataCollection: { userInfo: false }` (apps/viewer/src/lib/sentry.ts). True only
     * while both hold.
     */
    expect(body).toContain('Sentry is set not to store it')
    expect(body).not.toContain('which Sentry records with the report')
  })

  test('PRIV-02: the Russian page says the same about Sentry and the IP address', async ({
    request,
  }) => {
    const body = await (await request.get('/ru/privacy')).text()
    expect(body).toContain('Sentry настроен так, чтобы его не сохранять')
    // The claim it replaced (until 30 Nov 2026).
    expect(body).not.toContain('который Sentry записывает вместе с сообщением')
  })

  test('names Stitch Loop as able to read what PostHog, Sentry and Cloudflare keep, in both languages', async ({
    request,
  }) => {
    // Stitch Loop was connected to PostHog, Sentry and (read-only) Cloudflare on 2026-12-12; the owner
    // chose this wording that day, and the follow-up after the post-merge review the same day.
    const en = (await (await request.get('/privacy')).text()).replace(/\s+/g, ' ')
    expect(en).toContain(
      'Stitch Loop, a Google tool we use to fix problems on our pages, can read what PostHog and ' +
        'Sentry collect.',
    )
    const ru = (await (await request.get('/ru/privacy')).text()).replace(/\s+/g, ' ')
    expect(ru).toContain(
      'Stitch Loop, инструмент Google, с помощью которого мы исправляем проблемы на наших ' +
        'страницах, может читать то, что собирают PostHog и Sentry.',
    )
    // "Where it goes": Sentry runs without consent, so Google's reading of it is not consent-only.
    expect(en).toContain(
      'Through Stitch Loop, Google can also read what Sentry collects and Cloudflare’s request log, ' +
        'whatever your cookie answer.',
    )
    expect(ru).toContain(
      'Через Stitch Loop компания Google также может читать то, что собирает Sentry, и журнал ' +
        'запросов Cloudflare, независимо от вашего ответа на запрос о файлах cookie.',
    )
    // "When you visit": Stitch Loop's Cloudflare token can read the Workers' request logs.
    expect(en).toContain(
      'Cloudflare also keeps a log of these requests, and Stitch Loop, a Google tool, can read it.',
    )
    expect(ru).toContain(
      'Cloudflare также ведёт журнал этих запросов, и Stitch Loop, инструмент Google, может его читать.',
    )
    // "How long we keep it": Stitch Loop's privacy panel (read 2026-12-12) gives no period.
    expect(en).toContain('How long Google keeps what Stitch Loop reads is set by Google.')
    expect(ru).toContain('Сколько Google хранит то, что читает Stitch Loop, определяет Google.')
  })

  test('the Russian page names Meta among the consent-only services, as the English does', async ({
    request,
  }) => {
    // The plan's Russian, approved word for word 2026-12-09.
    const body = await (await request.get('/ru/privacy')).text()
    expect(body).toContain('Запускаются ещё пять сервисов — и только тогда.')
    expect(body).not.toContain('Запускаются ещё четыре')
    expect(body).toContain(
      'Meta, компания, которой принадлежат Facebook и Instagram, через свой пиксель Meta ' +
        'сохраняет в вашем браузере идентификаторы и может сопоставить ваше посещение с вашим ' +
        'аккаунтом Facebook или Instagram.',
    )
    expect(body).toContain(
      'Мы не передаём Meta ваше имя, адрес электронной почты или то, что вы вводите в наши формы.',
    )
    expect(body).toContain(
      'Мы не продаём ваши данные. Если вы принимаете запрос о файлах cookie, Meta тоже получает ' +
        'данные о вашем посещении, чтобы измерять нашу рекламу в Facebook и Instagram и ' +
        'показывать вам нашу рекламу; если вы отказываетесь, ничего не передаётся для рекламы.',
    )
    expect(body).not.toContain('не передаём их для рекламы')
  })

  /*
   * Global Privacy Control (owner, 9 Dec 2026): the English approved word for word that day. Each
   * clause is held to the code in e2e/consent.spec.ts ("Global Privacy Control"): no question,
   * nothing loaded, earlier storage removed, and an earlier Accept still wins (hence "and you have
   * not accepted").
   */
  /*
   * The site says it honours GPC at the address the spec names (owner, 9 Dec 2026). Fetched from
   * the running site, not the route function, so a route Next never registered, or a page answering
   * it as HTML, fails here (third fresh review). The spec reads `gpc` only as `true` or `false`.
   */
  test('serves /.well-known/gpc.json as JSON saying the site honours GPC', async ({ request }) => {
    const response = await request.get('/.well-known/gpc.json')
    expect(response.status()).toBe(200)
    expect(response.headers()['content-type']).toMatch(/^application\/json/)
    expect(await response.json()).toEqual(GPC_SUPPORT)
    expect(GPC_SUPPORT.gpc).toBe(true)
  })

  test('says how a Global Privacy Control signal is treated, in both languages', async ({
    request,
  }) => {
    const english = await (await request.get('/privacy')).text()
    expect(english).toContain(
      'If your browser sends Global Privacy Control and you have not accepted the cookie ' +
        'question, we treat it as declining: the question is not shown, none of these services ' +
        'is loaded, and anything they stored in your browser for this site is removed. To ' +
        // A non-breaking space between "in" and "your" keeps the longest line at 73 characters.
        'accept, switch that setting off in your browser.',
    )
    const russian = await (await request.get('/ru/privacy')).text()
    expect(russian).toContain(
      'Если ваш браузер передаёт сигнал Global Privacy Control и вы не приняли запрос о файлах ' +
        'cookie, мы считаем это отказом: запрос не показывается, ни один из этих сервисов не ' +
        'загружается, а то, что они сохранили в вашем браузере для этого сайта, удаляется. ' +
        'Чтобы принять, отключите эту настройку в браузере.',
    )
  })

  test('SE-10: names what is kept when a visitor makes contact', async ({ request }) => {
    const body = await (await request.get('/privacy')).text()
    expect(body).toContain(
      'If you email us, message us on WhatsApp or send an inquiry through this site, we ' +
        'keep what you send — your name, company, contact details and the inquiry itself',
    )
  })

  /*
   * Owner-approved 2026-09-29, with the form's new optional details and attached files. The
   * files claim is the one that must stay TRUE, not just present: the bucket has no public
   * address and every download goes through the admin's sign-in (`collections/InquiryFiles.ts`).
   */
  test('names the new form details, and says where attached files go and when they go', async ({
    request,
  }) => {
    const body = await (await request.get('/privacy')).text()
    expect(body).toContain(
      'An inquiry sent through this site can also include your job title, country, phone ' +
        'number, a subject, any files you attach, the page you sent it from and, if you ' +
        'accepted the cookie question, the page you arrived on, the page you were on before our ' +
        'contact page, and the website or campaign that sent you. Attached files are stored ' +
        'privately with Cloudflare, never at a public address, and only our team can open them.',
    )
    expect(body).toContain(
      'Inquiry correspondence, including any files you attached, for as long as our business ' +
        'relationship needs it; when we delete an inquiry, its files are deleted with it.',
    )
  })

  /*
   * Owner-approved 2026-10-07 (the careers form). As for inquiry files, the CV claim must stay
   * TRUE: `application-files` lives in the private bucket with no public address, and every
   * download goes through the admin's sign-in (`collections/ApplicationFiles.ts`).
   */
  test('has a Job applications section: what is kept, where the CV goes, for how long', async ({
    request,
  }) => {
    const body = await (await request.get('/privacy')).text()
    expect(body).toContain('id="job-applications"')
    expect(body).toContain(
      'we keep what you send — your name, phone number and the work you do, and, if you add ' +
        'them, your email address, years of experience, a note and one CV',
    )
    expect(body).toContain(
      'is stored privately with Cloudflare, never at a public address, and only our team can ' +
        'open it.',
    )
    expect(body).toContain(
      'We keep your application, and any CV, for up to 12 months, then delete it.',
    )
  })

  test('names Resend, which carries every inquiry to the owner', async ({ request }) => {
    // Owner, 2026-09-29: the notification email holds the inquiry, so its carrier is named.
    const body = await (await request.get('/privacy')).text()
    expect(body).toContain(
      'Cloudflare, Sentry and Resend (which delivers our inquiry notifications to us, and the ' +
        'templates we send) process data outside Pakistan',
    )
  })

  test('names Turnstile on the contact form, says it never loads on a plain visit, and links its terms', async ({
    request,
  }) => {
    // Owner, 2026-11-11 (lib/turnstile.ts). Cloudflare requires the addendum link for invisible mode;
    // e2e/consent.spec.ts holds the "never on a plain visit" half in a real browser.
    const body = await (await request.get('/privacy')).text()
    expect(body).toContain(
      'Cloudflare Turnstile checks, in the background, that a person and not a program is ' +
        'sending it. It loads only then, never on a plain visit.',
    )
    expect(body).toContain('href="https://www.cloudflare.com/turnstile-privacy-policy/"')
  })
})

/**
 * CROSS-REFERENCE, DOCUMENTATION ONLY — not an enforced assertion. A real shared check
 * would mean importing across files that different tasks/PRs may touch independently, so
 * this comment is the cheapest version that still says the two facts must not silently
 * drift apart: SE-08's zero-cookie ROBOT lives in `apps/cms/e2e/headers.spec.ts`
 * ("FA-O-13 — nothing is stored, and nothing is told"), and this file's SE-09 test above
 * pins the SENTENCE that fact justifies. If one changes without the other, a human
 * reading both files side by side is what catches it — recorded here rather than as a
 * test that would always pass and prove nothing.
 */
