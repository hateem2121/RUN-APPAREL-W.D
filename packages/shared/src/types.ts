import type { FooterSettings } from './siteFooter.ts'
import type { SpecGroup } from './specs.ts'

/**
 * Public viewer API contract shared between apps/cms (producer) and
 * apps/viewer (consumer). Only published, public-safe data ever crosses
 * this boundary — no drafts, CMS users, internal notes or source files.
 */

type VariantMode = 'single-glb-variants' | 'separate-glb-per-colour'

export type ProductCategory =
  'Sportswear' | 'Teamwear & Uniforms' | 'Casual Wear' | 'Outerwear' | 'Sports Accessories'

/** <model-viewer> camera configuration, CMS-controlled per product. */
interface ViewerCameraConfig {
  /** e.g. "0deg 85deg 105%" */
  frontCameraOrbit: string
  /** e.g. "180deg 85deg 105%" */
  backCameraOrbit: string
  /** e.g. "90deg 85deg 105%" */
  sideCameraOrbit: string
  /** e.g. "auto auto auto" or "0m 1m 0m" */
  cameraTarget: string
  /** e.g. "30deg" */
  defaultFieldOfView: string
}

export interface ViewerMediaAsset {
  url: string
  alt: string
  width: number | null
  height: number | null
  mimeType: string | null
}

export interface ViewerCustomisationStep {
  number: number
  title: string
  body: string
}

export interface ViewerColourway {
  /** Structured ID, e.g. "N001-NAVY" — must match a KHR_materials_variants name in single-glb mode. */
  variantId: string
  /** e.g. "Navy" */
  displayName: string
  /** The CMS's own name, on a Russian page that shows a ball's colour in Russian (`balls.ru.ts`). */
  displayNameEn?: string
  /** URL segment, e.g. "navy" */
  slug: string
  sequence: number
  /**
   * NULLABLE since 2026-08-21, when the stage stopped painting a photograph and the
   * publish gate stopped demanding one. A published colourway may legitimately have
   * no poster now; its only remaining consumer is the link-preview card built in
   * apps/viewer/worker/preview.ts, which already falls back when it is absent.
   */
  poster: ViewerMediaAsset | null
  /**
   * A full-resolution CLO studio render for the "HD IMAGE" button (2026-09-27). Null when
   * none was uploaded — the viewer then shows no button, so a buyer is never offered a
   * picture that does not exist. Fetched only when a visitor asks for it.
   */
  render: ViewerMediaAsset | null
  /**
   * A 1400px-tall copy of `render`, which the garment page shows inside the 3D window (polish
   * D9 / F16, 2026-10-04): about a tenth of the bytes, while zooming and the full-screen view
   * keep `render`. Null when no copy matches the colour's current render. OPTIONAL in
   * practice: an answer cached before the field existed has none, and the page then shows
   * `render` itself.
   */
  renderScreen?: ViewerMediaAsset | null
  /** Dedicated GLB — populated only when the parent product uses "separate-glb-per-colour". */
  glbUrl: string | null
  /** That GLB's size in bytes (`ViewerProduct.glbBytes` says why), with the same rule. */
  glbBytes: number | null
  isDefault: boolean
  altText: string
  hexSwatch: string | null
}

export interface ViewerProduct {
  productCode: string
  slug: string
  productName: string
  category: ProductCategory
  variantMode: VariantMode
  /** Production merged GLB — populated only when variantMode is "single-glb-variants". */
  glbUrl: string | null
  /**
   * That GLB's size in bytes, as the CMS recorded it when the file was uploaded; null when it
   * did not (polish F12, 2026-10-04). The media host sends the model gzipped and so without a
   * `content-length` (measured live the same day), and the garment page's percentage and time
   * left need a total: this is it. It is the UNCOMPRESSED size, which is what a browser counts
   * as it reads the decompressed body. OPTIONAL in practice: an answer cached before the field
   * existed has none, and the page then shows the download without a percentage, as before.
   */
  glbBytes: number | null
  /**
   * "3D coming soon (publish with pictures only)" (owner decision 2026-10-08): the garment is
   * live on its pictures while its 3D file is redone, so a missing `glbUrl` is expected, not a
   * fault. Sent only while there IS no model (projectViewer.ts), so a model attached before the
   * box is unticked still shows. OPTIONAL: an answer cached before the field existed has none,
   * and missing reads as "not coming soon".
   */
  modelComingSoon?: boolean
  posterFallback: ViewerMediaAsset | null
  fabricComposition: string
  gsm: string
  performanceFeatures: string[]
  garmentFit: string
  /**
   * The four fields above as the page draws them: Fabric, Weight, Fit and Performance, each
   * bullet with its one-line note from the glossary (polish D10, 2026-10-04: `specs.ts`,
   * `specNotes.ts`). Built by the CMS, so a note changes with a deploy of the CMS alone.
   * OPTIONAL: an answer cached before the field existed has none, and the garment page then
   * builds the groups from the four fields itself, with no notes.
   */
  specs?: SpecGroup[]
  /**
   * A few sentences about this garment, shown under its name. Empty string when
   * the owner has not written one — every product created before 2026-08-17 is
   * in that state, so the viewer keeps a generic paragraph as its fallback.
   */
  shortDescription: string
  /**
   * The same description in Russian, for `/ru/products/…` (owner, 2026-11-21). Empty when no
   * approved Russian matches the English above word for word (`productDescriptions.ru.ts` in the
   * CMS), so the Russian page then shows the English. OPTIONAL: an answer cached before the field
   * existed has none.
   */
  shortDescriptionRu?: string
  /**
   * What kind of garment this is, in a buyer's words ("Women's Tennis Dress"). Empty until
   * the owner types one. Used in the page title only (`pageTitle.ts`, 2026-09-30): product
   * names here are brand names, so without it no title says what the garment is.
   */
  garmentType: string
  /**
   * Rich text serialised to sanitised HTML by the CMS endpoint.
   *
   * From each product's own `customisationIntro` (Lexical) since 2026-09-05, when the
   * `build-process` global was retired; it was sourced from that global from 2026-08-17.
   * The name and shape never changed — the viewer consumes these exactly as it did, and
   * the switch is entirely inside apps/cms/src/endpoints/projectViewer.ts.
   */
  customisationIntroHtml: string
  /**
   * The same customisation intro in Russian, for `/ru/products/…`. Empty when no approved Russian
   * matches the English above word for word (`productCustomisation.ru.ts` in the CMS), so the
   * Russian page falls back to the English tagged `lang="en"`. OPTIONAL: an answer cached before
   * the field existed has none.
   */
  customisationIntroHtmlRu?: string
  customisationSteps: ViewerCustomisationStep[]
  /**
   * The same customisation steps in Russian, for `/ru/products/…`. Empty when no approved Russian
   * matches the English steps word for word (`productCustomisation.ru.ts` in the CMS). OPTIONAL:
   * an answer cached before the field existed has none.
   */
  customisationStepsRu?: ViewerCustomisationStep[]
  camera: ViewerCameraConfig
  // No `catalogueUrl` since 2026-10-25: retired in place, no longer sent (projectViewer.ts). An
  // answer cached before then still carries it, and nothing reads it.
  retiredMessage: string
}

export interface ViewerSiteSettings {
  companyName: string
  email: string
  whatsappNumber: string
  temporaryWordmark: string
  footerLine: string
  legalLine: string
  /**
   * The website's footer, which the garment pages draw too since visual audit VA-31
   * (2026-10-02). Optional, because an API answer cached before then has none: the garment
   * page then draws the footer's default copy and no claim (`EMPTY_FOOTER`).
   */
  footer?: FooterSettings
}

export interface ViewerApiSuccess {
  product: ViewerProduct
  /** Active colourways only, sorted by sequence. */
  colourways: ViewerColourway[]
  /** The requested colourway if active, otherwise the default active colourway. */
  selectedColourway: ViewerColourway
  /** True when the QR-linked colourway is retired/missing and the default was substituted. */
  requestedColourwayUnavailable: boolean
  /** Display-safe notice shown when requestedColourwayUnavailable is true. */
  fallbackMessage: string | null
  siteSettings: ViewerSiteSettings
  /**
   * Up to four other garments from the same category, for "More from <category>" at the end of
   * the page (polish S6, 2026-10-04): the ones that follow this garment in the website's order,
   * wrapping round. Optional, because an answer cached before then has none, and the section is
   * then simply not drawn.
   */
  related?: ViewerRelatedGarment[]
}

/** Another garment of the same category, as a card: its name, code, picture and page. */
export interface ViewerRelatedGarment {
  slug: string
  /** The colour the card opens: the garment's default, as the website's cards open it. */
  colourSlug: string
  productName: string
  productCode: string
  /**
   * The card's picture, chosen as the website's cards choose it: the default colour's studio
   * render where it has one, else its 3D poster. `null` draws no picture. No description: the
   * picture sits inside a link that the garment's name already names.
   */
  imageUrl: string | null
}

export interface ViewerApiError {
  error: 'not_found'
  message: string
}

export type ViewerApiResponse = ViewerApiSuccess | ViewerApiError

export function isViewerApiError(res: ViewerApiResponse): res is ViewerApiError {
  return 'error' in res
}

export const VIEWER_ANALYTICS_EVENTS = [
  'viewer_page_loaded',
  'model_loaded',
  'colourway_selected',
  'camera_front_selected',
  'camera_back_selected',
  'camera_side_selected',
  'email_clicked',
  'whatsapp_clicked',
  'catalogue_clicked',
  'retired_colourway_fallback',
  // A visitor opened the "HD IMAGE" studio render (2026-09-27).
  'hd_image_opened',
  // "Ask about this garment", the page's closing prompt (polish S10, 2026-10-04). The same name
  // as the owner's Google Analytics key event (Q37), so the two counts can be laid side by side.
  'ask_about_garment',
  // 3D engagement cue (PostHog & telemetry) after 20s dwell or colorway switch (2026-10-06).
  'garment_3d_engaged',
  // The language note under the bar (owner, 2026-11-16; `languageNote.ts`): shown, its link used,
  // closed with the ×. Sent to the site's own telemetry on the garment pages by the owner's choice
  // that day, as every event in this list is (no cookie, no personal data, Do-Not-Track honoured).
  'note_shown',
  'note_used',
  'note_closed',
  // Share link and print spec sheet actions on garment pages.
  'garment_link_shared',
  'spec_sheet_printed',
  /*
   * Core Web Vitals, one report per visit, sent when the page is hidden.
   *
   * ⚠️ Adding a name here is the WHOLE integration. `apps/cms/src/endpoints/
   * events.ts` builds `KNOWN_ANALYTICS` from this array and rejects anything not in
   * it, so an event the viewer sends and this list does not carry is dropped
   * silently at ingest — no error, no row, and a dashboard that simply never fills
   * in. There is no second place that would tell you if you forgot.
   *
   * `web_vitals` is the one event that carries numbers: `lcpMs` and `cls`, stored in
   * their own columns since 2026-09-17 (audit PF-05b), and `inpMs` since 2026-10-02 (VA-14).
   * A new number needs a column, a migration and a bound in `events.ts` — the name alone
   * is not enough for it.
   */
  'web_vitals',
] as const

export type ViewerAnalyticsEvent = (typeof VIEWER_ANALYTICS_EVENTS)[number]
