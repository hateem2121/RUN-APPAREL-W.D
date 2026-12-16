import {
  COMING_SOON_NOTICE,
  LOAD_NOTICE,
  STALL_NOTICE,
  VARIANT_NOTICE,
} from '../components/stageConfig'
import { TIME_LEFT_EN, type TimeLeftWords } from './timeLeft'
import { russian } from './locale'

/**
 * THE GARMENT PAGE'S OWN WORDS, IN ENGLISH AND RUSSIAN (owner, 2026-11-16: Russian garment pages at
 * `/ru/products/<product>/<colour>`, the page's words in Russian, the garment's CMS-typed text as
 * the team types it). The English is the page's text as it stood that day, moved here unchanged;
 * `words.test.ts` holds the two halves to the same keys.
 *
 * Russian notes. «Расцветка» is the trade's word for a colorway. A garment's and a colour's names
 * are CMS text in Latin capitals and are never declined, so every Russian sentence that carries
 * one is built around it («${name}, расцветка ${colour}»), not inflected through it. «Изделие» is
 * a garment and a sports accessory alike, so the English «garment/product» noun has one Russian
 * word. Pre-filled Russian email and WhatsApp templates live in `packages/shared/src/contact.ru.ts`
 * and load lazily through `lib/ru.ts`.
 */
export type ViewerWords = {
  readonly retiredNotice: string
  readonly moreBelow: string
  readonly contactNumber: string
  readonly contactBarLabel: string
  readonly emailUs: string
  readonly whatsappUs: string
  readonly shareLink: string
  readonly linkCopied: string
  readonly shareFailed: string
  readonly printSpecSheet: string
  readonly shareText: (name: string, colour: string) => string
  /** "Develop this with" + accent "us" + ".": the contact heading. */
  readonly developWith: readonly [string, string]
  readonly filledIn: (noun: string) => string
  readonly askAbout: (noun: string) => string
  readonly moreFromCategory: string
  /** "More" + accent category + "in 3D.": the related garments heading. */
  readonly moreIn: (category: string) => readonly [string, string, string]
  readonly seeAllIn3d: (category: string) => string
  readonly customisationNumber: string
  /** "FROM IDEA TO" + accent "production" + ".". */
  readonly fromIdeaTo: readonly [string, string]
  readonly customisationIntro: string
  readonly howWeBuild: string
  readonly developmentReference: string
  readonly readMore: string
  readonly readLess: string
  readonly colourwayCount: string
  readonly colourwaysAreExamples: string
  readonly colourways: string
  readonly selectColourway: string
  readonly cameraPositions: string
  readonly cameraViews: { readonly front: string; readonly back: string; readonly side: string }
  readonly inspectionControls: string
  readonly resetView: string
  readonly move: string
  readonly moveControls: string
  readonly rotateControls: string
  readonly rotateSubtitle: string
  readonly rotateUp: string
  readonly rotateDown: string
  readonly rotateLeft: string
  readonly rotateRight: string
  readonly panControls: string
  readonly panSubtitle: string
  readonly announceZoomedIn: string
  readonly announceZoomedOut: string
  readonly announceZoomReset: string
  readonly announceViewReset: string
  readonly announceRotatedUp: string
  readonly announceRotatedDown: string
  readonly announceRotatedLeft: string
  readonly announceRotatedRight: string
  readonly announcePannedUp: string
  readonly announcePannedDown: string
  readonly announcePannedLeft: string
  readonly announcePannedRight: string
  readonly announceRotateTopLimit: string
  readonly announceRotateBottomLimit: string
  readonly announcePanLimit: string
  readonly topLimitReached: string
  readonly bottomLimitReached: string
  readonly announceHdColour: (colour: string, position: number, total: number) => string
  readonly couldNotConnect: string
  readonly loadNotice: string
  readonly comingSoonNotice: string
  readonly stallNotice: string
  readonly variantNotice: string
  readonly try3dAgain: string
  readonly productReference: string
  /**
   * The preloader's sentence for a screen reader and its visible label. Typed into Preloader.tsx and
   * index.html until 29 Nov 2026, so all 240 Russian garment pages spoke and showed them in English
   * (AI-mistake audit); worker/pageLanguage.ts rewrites the same two in a Russian page's shell.
   */
  readonly preloader: { readonly sentence: string; readonly label: string }
  readonly productPicture: string
  readonly interactiveReference: string
  readonly viewInYourSpace: string
  readonly studioRenderAlt: (name: string, colour: string) => string
  /**
   * A garment in one colour, for a picture that has no words of its own. Stage.tsx typed this in
   * English until 29 Nov 2026, and a Russian page read it out (AI-mistake audit).
   */
  readonly garmentInColour: (name: string, colour: string) => string
  /** The 360° film's caption, naming the one colour it shows (ProductFilm.tsx). */
  readonly filmCaption: (name: string, colour: string) => string
  readonly filmPlay: string
  readonly filmPause: string
  /** The link from the film to its own watch page on the website (owner, 11 Dec 2026). */
  readonly filmWatchLink: string
  readonly rotate: string
  readonly hintTouch: string
  readonly hintPointer: string
  readonly downloadRetrying: (attempt: number, max: number) => string
  readonly announceShowingPicture: (name: string, colour: string) => string
  readonly announceDownloadDone: string
  readonly announceDownloadStopped: (attempt: number, max: number) => string
  readonly announceLoading: string
  readonly announceLoadingPercent: (percent: number) => string
  readonly announceShowing: (name: string, colour: string) => string
  readonly keyboardHelp: string
  readonly labelNoConnection: string
  readonly labelUnavailableNow: string
  readonly labelPageError: string
  readonly labelReferenceUnavailable: string
  readonly headingOffline: string
  readonly headingDidNotLoad: string
  readonly headingPageError: string
  readonly headingNoLongerLive: string
  readonly bodyOffline: string
  readonly bodyDidNotLoad: string
  readonly bodyPageError: string
  readonly bodyNoLongerLive: string
  readonly trying: string
  readonly tryAgain: string
  readonly seeProductsIn3d: string
  readonly hdFailed: string
  readonly hdImageName: (name: string, colour: string) => string
  readonly fullScreenName: (name: string, colour: string) => string
  readonly viewIn3d: string
  readonly viewIn3dLabel: string
  readonly fullLabel: readonly [string, string]
  readonly hdLabelMore: string
  readonly close: string
  readonly noteLabel: string
  readonly closeRender: string
  readonly renderHelp: string
  readonly zoomPanControls: string
  readonly zoomIn: string
  readonly zoomOut: string
  readonly zoomReset: string
  readonly panUp: string
  readonly panDown: string
  readonly panLeft: string
  readonly panRight: string
  readonly dialogName: (name: string, colour: string) => string
  readonly useArrows: string
  readonly loadingHd: string
  readonly previousColour: (colour: string) => string
  readonly nextColour: (colour: string) => string
  readonly almostReady: string
  readonly timeLeft: TimeLeftWords
  readonly preparing: string
  readonly working: string
  readonly view3dSuffix: string
  readonly preparingEllipsis: string
  readonly mbDownloaded: (mb: string) => string
  readonly mbDone: (mb: string) => string
  readonly mbLeft: (mb: string) => string
  readonly modelDownload: string
  readonly reloadPage: string
  readonly waitingForConnection: string
  readonly offlineReloadNote: string
  readonly breadcrumb: string
  readonly home: string
  readonly products: string
  readonly pictureFailed: string
  readonly tryPictureAgain: string
  readonly tryingPicture: string
  readonly loadingTapCue: string
}

const EN: ViewerWords = {
  retiredNotice:
    'The colorway printed on your tag is no longer in production. This page is showing the ' +
    'current default colorway for this garment.',
  moreBelow: 'More below',
  contactNumber: '\u211604 · Start the conversation',
  contactBarLabel: 'Contact',
  emailUs: 'Email Us',
  whatsappUs: 'WhatsApp Us',
  shareLink: 'Share link',
  linkCopied: 'Link copied',
  shareFailed: 'Copy link from address bar',
  printSpecSheet: 'Print spec sheet',
  shareText: (name, colour) => `${name} in ${colour} — RUN APPAREL`,
  developWith: ['Develop this with ', 'us'],
  filledIn: (noun) =>
    `We have already filled in this ${noun}’s code and colorway. Please add your company, your market and the quantity you need, then send.`,
  askAbout: (noun) => `Ask about this ${noun}`,
  moreFromCategory: '№03 · More from this category',
  moreIn: (category) => ['More ', category, ' in 3D.'],
  seeAllIn3d: (category) => `See all ${category.trim().toLowerCase()} in 3D`,
  customisationNumber: '№02 · Customization',
  fromIdeaTo: ['FROM IDEA TO ', 'production'],
  customisationIntro:
    'Send us a finished design, a tech pack, artwork, a reference image, or simply an idea. Our team develops it with you into a production-ready garment.',
  howWeBuild: 'How we build your product',
  developmentReference:
    'This is a development reference, not a finished stock product. We can change the fabric, color, fit, trims, branding and performance details to suit your brand.',
  readMore: 'Read more',
  readLess: 'Read less',
  colourwayCount: 'COLORWAY',
  colourwaysAreExamples:
    'These colorways are examples. We match your own colors to your requirements.',
  colourways: 'Colorways',
  selectColourway: 'Select colorway',
  cameraPositions: 'Camera positions',
  cameraViews: { front: 'front', back: 'back', side: 'side' },
  inspectionControls: 'Inspection controls',
  resetView: 'Reset view',
  move: 'Move',
  moveControls: 'Rotate and pan controls',
  rotateControls: 'Rotate',
  rotateSubtitle: 'Hold to rotate',
  rotateUp: 'Rotate up',
  rotateDown: 'Rotate down',
  rotateLeft: 'Rotate left',
  rotateRight: 'Rotate right',
  panControls: 'Pan',
  panSubtitle: 'Hold to pan',
  announceZoomedIn: 'Zoomed in.',
  announceZoomedOut: 'Zoomed out.',
  announceZoomReset: 'Zoom reset.',
  announceViewReset: 'View reset.',
  announceRotatedUp: 'Rotated up.',
  announceRotatedDown: 'Rotated down.',
  announceRotatedLeft: 'Rotated left.',
  announceRotatedRight: 'Rotated right.',
  announcePannedUp: 'Panned up.',
  announcePannedDown: 'Panned down.',
  announcePannedLeft: 'Panned left.',
  announcePannedRight: 'Panned right.',
  announceRotateTopLimit: 'Top rotation limit reached.',
  announceRotateBottomLimit: 'Bottom rotation limit reached.',
  announcePanLimit: 'Pan limit reached.',
  topLimitReached: 'Top limit reached',
  bottomLimitReached: 'Bottom limit reached',
  announceHdColour: (colour, position, total) => `${colour}, ${position} of ${total}.`,
  couldNotConnect: 'The 3D view could not connect. You can try again or use the picture.',
  loadNotice: LOAD_NOTICE,
  comingSoonNotice: COMING_SOON_NOTICE,
  stallNotice: STALL_NOTICE,
  variantNotice: VARIANT_NOTICE,
  try3dAgain: 'TRY 3D AGAIN',
  productReference: 'Product reference',
  preloader: { sentence: 'Loading the product reference.', label: '[ 3D PRODUCT REFERENCE ]' },
  productPicture: 'Product picture',
  interactiveReference: 'Interactive 3D product reference',
  viewInYourSpace: 'View in your space',
  studioRenderAlt: (name, colour) => `${name} in ${colour}, studio render`,
  garmentInColour: (name, colour) => `${name} in ${colour}`,
  filmCaption: (name, colour) => `${name} in ${colour}, turning 360°`,
  filmPlay: 'Play',
  filmPause: 'Pause',
  filmWatchLink: 'Watch it on its own page',
  rotate: 'Rotate',
  hintTouch: 'DRAG TO ROTATE · PINCH TO ZOOM',
  hintPointer: 'DRAG TO ROTATE · SCROLL TO ZOOM',
  downloadRetrying: (attempt, max) => `DOWNLOAD STOPPED · TRYING AGAIN (${attempt} OF ${max})`,
  announceShowingPicture: (name, colour) => `Showing the studio picture of ${name} in ${colour}.`,
  announceDownloadDone: 'Download complete. Preparing the interactive 3D model.',
  announceDownloadStopped: (attempt, max) =>
    `The download stopped. Trying again, ${attempt} of ${max}.`,
  announceLoading: 'Loading the interactive 3D model.',
  announceLoadingPercent: (percent) => `Loading the interactive 3D model, ${percent} percent.`,
  announceShowing: (name, colour) => `Showing ${name} in ${colour}.`,
  keyboardHelp:
    'Drag or press the arrow keys to rotate, or use the rotate and pan buttons. Scroll, pinch, press Page Up and Page Down, or use the zoom buttons to zoom.',
  labelNoConnection: '[ NO CONNECTION ]',
  labelUnavailableNow: '[ TEMPORARILY UNAVAILABLE ]',
  labelPageError: '[ PAGE ERROR ]',
  labelReferenceUnavailable: '[ REFERENCE UNAVAILABLE ]',
  headingOffline: 'This device is offline',
  headingDidNotLoad: 'This reference did not load',
  headingPageError: 'This page ran into a problem',
  headingNoLongerLive: 'This reference is no longer live',
  bodyOffline:
    'This page is still here. Your device just has no connection right now. This page will load itself as soon as the signal returns.',
  bodyDidNotLoad:
    'Nothing has been discontinued: we could not reach the reference just now. Please try again in a moment.',
  bodyPageError:
    'Nothing has been discontinued: the garment is still here, but this page stopped working. Reload the page to see it again, or tell our team and we will send you the reference.',
  bodyNoLongerLive:
    'The QR code you scanned points to a garment we no longer show here. Browse the current references, or tell our team what you were looking at and we will send you the current reference for it.',
  trying: 'Trying…',
  tryAgain: 'Try Again',
  seeProductsIn3d: 'See products in 3D',
  hdFailed: 'The full-screen picture did not load. Reload the page to try again.',
  hdImageName: (name, colour) => `HD image: studio render of ${name} in ${colour}`,
  fullScreenName: (name, colour) => `Full screen: studio render of ${name} in ${colour}`,
  viewIn3d: 'View in 3D',
  viewIn3dLabel: 'VIEW IN ',
  fullLabel: ['FULL', ' SCREEN'],
  hdLabelMore: ' IMAGE',
  close: 'Close',
  noteLabel: '[ NOTE ]',
  closeRender: 'Close the studio render',
  renderHelp:
    'A 3D studio render, not a photograph. Pinch, double-tap, scroll, or use the zoom buttons to zoom; drag or use the pan buttons to move around.',
  zoomPanControls: 'Zoom and pan controls',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  zoomReset: 'Reset zoom',
  panUp: 'Pan up',
  panDown: 'Pan down',
  panLeft: 'Pan left',
  panRight: 'Pan right',
  dialogName: (name, colour) => `Studio render: ${name} in ${colour}`,
  useArrows: ' Swipe or use the arrows to see the other colours.',
  loadingHd: 'LOADING HD IMAGE',
  previousColour: (colour) => `Previous colour: ${colour}`,
  nextColour: (colour) => `Next colour: ${colour}`,
  almostReady: 'Almost ready',
  timeLeft: TIME_LEFT_EN,
  preparing: 'Preparing',
  working: 'Working',
  view3dSuffix: ' · 3D view',
  preparingEllipsis: 'Preparing…',
  mbDownloaded: (mb) => `${mb} MB downloaded`,
  mbDone: (mb) => `${mb} MB done`,
  mbLeft: (mb) => `${mb} MB left`,
  modelDownload: '3D model download',
  reloadPage: 'Reload Page',
  waitingForConnection: 'Waiting for Connection…',
  offlineReloadNote:
    'This device is offline. The button will work again as soon as the signal returns.',
  breadcrumb: 'Breadcrumb',
  home: 'Home',
  products: 'Products',
  pictureFailed: 'The picture could not load.',
  tryPictureAgain: 'TRY PICTURE AGAIN',
  tryingPicture: 'TRYING PICTURE…',
  loadingTapCue: 'LOADING 3D — READY IN A MOMENT',
}

/** The English words, the page's own until a Russian page registers its list (lib/locale.ts). */
export const WORDS_EN = EN

/** The garment page's own words, in the page's language. */
export function words(): ViewerWords {
  return russian()?.words ?? EN
}
