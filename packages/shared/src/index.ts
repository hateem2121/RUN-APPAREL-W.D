export { isViewerApiError, VIEWER_ANALYTICS_EVENTS } from './types.ts'
export type {
  ViewerMediaAsset,
  ViewerCustomisationStep,
  ViewerColourway,
  ViewerProduct,
  ViewerSiteSettings,
  ViewerApiSuccess,
  ViewerRelatedGarment,
  ViewerApiError,
  ViewerApiResponse,
  ViewerAnalyticsEvent,
} from './types.ts'
export {
  isValidSlug,
  normalizeSlug,
  GARMENT_PATH_PREFIX,
  RU_GARMENT_PATH_PREFIX,
  garmentPathPrefix,
  isGarmentPagePath,
  parseViewerPath,
  viewerApiPath,
  buildViewerPath,
  canonicalViewerPath,
  currentColourSlug,
} from './slugs.ts'
export {
  CATEGORY_PAGE_PATHS,
  PRODUCT_LINE_PAGES,
  productLinePage,
  familySlug,
  categoryPath,
  seeAllInCategoryLabel,
} from './categoryPages.ts'
export type { ProductLinePage } from './categoryPages.ts'
export { SITE_MEDIA_ORIGIN, CARD_WIDTHS, resizedCardImage } from './cardImage.ts'
export { nameSegments } from './cardName.ts'
export { PAGE_TITLE_MAX, PAGE_TITLE_BRAND, garmentPageTitle } from './pageTitle.ts'
export { isValidProductCode, buildVariantId } from './variants.ts'
export { hasRichTextMediaReference, matchesMediaId } from './mediaReference.ts'
export {
  MAX_QUOTE_GARMENTS,
  askAboutGarmentPath,
  parseGarmentPairToken,
  askedGarment,
  askedGarments,
  askAboutGarmentMessage,
  askAboutGarmentsMessage,
  askAboutGarmentSubject,
  askAboutGarmentsSubject,
  buildMailtoUrl,
  normalizeWhatsAppNumber,
  formatPhoneForDisplay,
  buildWhatsAppUrl,
  buildContextualWhatsAppUrlEn,
  buildEnquirySubject,
} from './contact.ts'
export type { EnquiryContext, QuoteGarmentContext, WhatsAppContext } from './contact.ts'
export {
  askAboutGarmentMessageRu,
  askAboutGarmentsMessageRu,
  buildMailtoUrlRu,
  buildWhatsAppUrlRu,
  buildContextualWhatsAppUrlRu,
  UNREACHABLE_ENQUIRY_RU,
  CRASHED_ENQUIRY_RU,
  UNAVAILABLE_ENQUIRY_RU,
  buildEnquirySubjectRu,
} from './contact.ru.ts'
export { buildContextualWhatsAppUrl } from './contextualWhatsApp.ts'
export { POSTAL_ADDRESS, COUNTRY_NAME, formatAddress } from './company.ts'
export { DEFAULT_SITE_SETTINGS } from './defaults.ts'
export { SIZE_WARNING_BYTES, GLB_HARD_MAX_BYTES, formatMb } from './media.ts'
export {
  SHRINK_DETAIL_LEVELS,
  DEFAULT_SHRINK_DETAIL,
  autoDetailFor,
  shrinkFlagsFor,
  nextDetailAdvice,
} from './shrink.ts'
export type { ShrinkDetailLevel, ShrinkJobMessage } from './shrink.ts'
export { rawUploadKey, rawKeyOfJob } from './rawUploadKey.ts'
export { unmappedFileColours, buildImportedRow, toFileColours } from './importColours.ts'
export type { FileColour, ExistingRow, ImportedRow } from './importColours.ts'
export { VISIT_KINDS, pakistanDay, addDays, summariseVisits } from './documentVisits.ts'
export type { DocumentId, VisitRow, DocumentSummary } from './documentVisits.ts'
export { SECURITY_TXT } from './securityTxt.ts'
export {
  SITE_NAV_LINKS,
  SITE_MENU_LINKS,
  SITE_NAV_LABEL,
  SITE_MENU_ID,
  SITE_MENU_NAME,
  THEME_SWITCH_NAMES,
  THEME_SWITCH_WORDS,
  markMenuClosing,
  holdPageWhileOpen,
  closeMenuOnLeave,
} from './siteBar.ts'
export {
  BAR_AUTOHIDE_QUERY,
  BAR_HIDE_AFTER,
  watchBarOnScroll,
} from './barAutoHide.ts'
export { isMotionReduced, subscribeMotion } from './motion.ts'
export { pageHeld } from './pageHold.ts'
export {
  calibratedThrottleRate,
  isReferenceClass,
  slowRunnerCeiling,
  cpuBenchmarkInPage,
} from './cpuCalibration.ts'
export { TOKEN_CONTRACT, FOCUS_RING_CONTRACT } from './tokenContract.ts'
export {
  CONSENT_STORAGE_KEY,
  ATTRIBUTION_STORAGE_KEY,
  captureVisitSource,
  noteLanding,
  POSTHOG_PROJECT_TOKEN,
  POSTHOG_API_HOST,
  TRACKER_CSP,
  CONSENT_OPEN_EVENT,
  CONSENT_ANSWERED_EVENT,
  CONSENT_VISIBILITY_EVENT,
  CONSENT_COPY,
  safeStorage,
  effectiveConsent,
  questionAvailable,
  GPC_SUPPORT,
  TRACKERS_STEP_FALLBACK_MS,
  startTrackers,
  deferTrackers,
  releaseTrackers,
  loaderTiming,
  TEMPLATE_DOWNLOADED_EVENT,
  trackerEvent,
  forgetTrackers,
  acceptTrackers,
  declineTrackers,
  restoreTrackers,
  followOtherTab,
} from './consent.ts'
export type { TrackerWindow, CookieJar } from './consent.ts'
export {
  BOOKING_URL,
  ALLOWED_PLACES,
  externalContactLinkProps,
  watchContactClicks,
} from './contactClicks.ts'
export type { ContactPlace, ClickWindow } from './contactClicks.ts'
export {
  EMPTY_FOOTER,
  SITE_FOOTER_WORDS,
  opensLabel,
  SITE_FOOTER_LINKS,
  SITE_FOOTER_MADE,
  standardsLines,
  capacityLines,
} from './siteFooter.ts'
export type { FooterHours, FooterSettings } from './siteFooter.ts'
export { splitLastWord } from './footerCopy.ts'
export { isOpenAt, nextOpening, worksClock } from './footerHours.ts'
export { watchFooterInView } from './footerInView.ts'
export { watchFooterGlow } from './footerGlow.ts'
export { watchWordmarkFit } from './wordmarkFit.ts'
export { publishCursor, resetCursorBus } from './cursorBus.ts'
export { CURSOR_RING_INFLATED_SCALE, mountSharedCursor } from './cursorController.ts'
export {
  STANDARDS_LOGOS,
  logosFor,
  MARK_AREA,
  markBox,
  marksFor,
  CLIMATE_COMMITMENT,
} from './standardsLogos.ts'
export { specGroupLabel, specGroups } from './specs.ts'
export type { SpecItem, SpecGroup, SpecGroupKey } from './specs.ts'
export {
  FIBRE_NOTES,
  FIT_NOTES,
  FEATURE_NOTES,
  WEIGHT_BANDS,
  weightNote,
  specNote,
} from './specNotes.ts'
export { specGroupLabelRu, specGroupsRu, specNoteRu } from './specNotes.ru.ts'
export {
  hasEnglishWords,
  translateCustomisationIntroRu,
  translateCustomisationStepRu,
  translateFitRu,
  translateGsmRu,
  translatePerformanceFeatureRu,
  translateSpecPartRu,
} from './specs.ru.ts'
export {
  translateFabricCompositionRu,
  panelsRu,
} from './fabricComposition.ru.ts'
export type { TranslatedFabricText } from './fabricComposition.ru.ts'
export {
  PRODUCT_FILM_ORIGIN,
  PRODUCT_FILM_TYPES,
  PRODUCT_FILM_SIZE,
  PRODUCT_FILMS,
  productFilmWatchPath,
  ORBX_INSIDE_PATH,
  productFilmFor,
} from './productFilms.ts'
export type { ProductFilm } from './productFilms.ts'
export { COLOUR_FAMILIES, COLOUR_NAME_STYLES, themedColourName } from './colourNames.ts'
export { BEACON_SRC, beaconLoader } from './analyticsBeacon.ts'
export { containedBox } from './dye.ts'
export { copyModelFrame } from './frameCopy.ts'
export { playDye, readDyeTiming } from './dyePlayer.ts'
export type { DyeRun } from './dyePlayer.ts'
export { checkModelTextures } from './modelTextureSafety.ts'
export { LOOM_MARK_VIEWBOX, LOOM_MARK_PATHS, LOOM_MARK_BANDS } from './loomMark.ts'
export { RU_PREFIX, ruPath, localeOf, isRussianPath, ruHref, CHROME_EN } from './siteChrome.ts'
export type { Locale, ChromeWords } from './siteChrome.ts'
export {
  LANGUAGE_NOTE_STORAGE_KEY,
  offeredLanguage,
  LANGUAGE_NOTE_WORDS,
  hasLanguageChoice,
  rememberLanguageChoice,
  LANGUAGE_NOTE_EVENTS,
  liftClearOfNote,
  stepNoteBelow,
  startLanguageNote,
} from './languageNote.ts'
export { GARMENT_TYPE_RU, garmentTypeRuTitle } from './garmentTypes.ru.ts'
export { ballDescription, ballFacts, ballTitleName, isBall, picturedName } from './balls.ts'
export {
  BALL_COLOURS_RU,
  ballDescriptionRu,
  ballTitleColourRu,
  ballTitleNameRu,
  colourNameRu,
  picturedColourRu,
  picturedNameRu,
  viewerDataRu,
} from './balls.ru.ts'
export {
  RU_NAV_LINKS,
  RU_MENU_LINKS,
  RU_THEME_NAMES,
  RU_THEME_WORDS,
  FAMILY_RU,
  PRODUCT_LINE_LABELS_RU,
  CHROME_RU,
  CHROME,
  FOOTER_RU,
  ruFooter,
} from './siteChrome.ru.ts'
export {
  DEFAULT_MAX_FOV_DEG,
  DEFAULT_ORBIT_STEP_DEG,
  parseFieldOfViewDeg,
  stepCameraOrbit,
  stepFieldOfView,
  fieldOfViewBounds,
} from './viewerCamera.ts'
export type { SphericalOrbit } from './viewerCamera.ts'
export {
  boundingRadius,
  installAdaptiveNearPlane,
  internalCamera,
  refreshAdaptiveNearPlane,
} from './camera-near-plane.ts'
export type { NearPlaneCamera } from './camera-near-plane.ts'
export {
  applyDecalDepthBias,
  askForFrame,
  correlatedThreeMaterials,
} from './decal-depth-bias.ts'
export { createPressHoldController } from './pressHold.ts'
export { followPinch, wheelZoomScale } from './pinchZoom.ts'
export { liftClearOfBottomOverlay, liftClearOfTopOverlay } from './bottomOverlayClearance.ts'
export type { FocusRect } from './bottomOverlayClearance.ts'
export { createConsentBannerController } from './consentBannerController.ts'
export type { ConsentBannerController } from './consentBannerController.ts'
export { createLanguageNoteController } from './languageNoteController.ts'
export type { LanguageNoteController } from './languageNoteController.ts'
export { paintBrowserBar, PHONE_QUERY, THEME_COLOR } from './themeColor.ts'
