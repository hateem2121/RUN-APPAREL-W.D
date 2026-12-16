import type { EnquiryContext, ViewerApiSuccess, ViewerColourway } from '@run-apparel/shared'
import { useCallback, useEffect, useState } from 'react'
import type { PictureRequest } from '../lib/firstPicture'
import { words } from '../lib/words'
import { COLOURWAY_PANEL_ID, ColourwayTabs, colourwayTabId } from './ColourwayTabs'
import { type AskedGarment, StageContact } from './Contact'
import { ProductIdentity } from './ProductIdentity'
import { ProductNameLine } from './ProductNameLine'
import { Stage } from './Stage'

interface StageBandProps {
  data: ViewerApiSuccess
  selected: ViewerColourway
  selectedIndex: number
  identityInAside: boolean
  specsInCorners: boolean
  enquiry: EnquiryContext
  garment: AskedGarment
  actionGlow: boolean
  onCameraInteract?: () => void
  onSelectColourway: (colourway: ViewerColourway) => void
  onFallbackChange: (fallback: boolean) => void
  onPicture: (picture: PictureRequest | null) => void
  forCrawler: boolean
}

/**
 * The garment and the controls that recolour it, in one band.
 *
 * Owns `previewedColourway` locally so hovering or arrowing through colourway
 * tabs updates only `<Stage>` (and the tablist) without re-rendering `App` or
 * any sibling page section (`Header`, `GarmentTrail`, `ProductPanel`,
 * `ProductFilm`, `CustomisationSection`, `RelatedGarments`, `ContactSection`,
 * `MobileActionBar`, and `Footer`).
 */
export function StageBand({
  data,
  selected,
  selectedIndex,
  identityInAside,
  specsInCorners,
  enquiry,
  garment,
  actionGlow,
  onCameraInteract,
  onSelectColourway,
  onFallbackChange,
  onPicture,
  forCrawler,
}: StageBandProps) {
  // Hovering a colourway tab shows that colour ON the loaded model. Kept here
  // because <Stage> and <ColourwayTabs> are siblings, and deliberately separate
  // from `selected`: a preview must never move the URL or the enquiry payload.
  const [previewedColourway, setPreviewedColourway] = useState<ViewerColourway | null>(null)

  // Clear any stale preview if selection changes externally (e.g. browser back/forward).
  // biome-ignore lint/correctness/useExhaustiveDependencies: clear preview specifically when the selected colourway slug changes
  useEffect(() => {
    setPreviewedColourway(null)
  }, [selected.slug])

  const handleSelectColourway = useCallback(
    (colourway: ViewerColourway) => {
      setPreviewedColourway(null)
      onSelectColourway(colourway)
    },
    [onSelectColourway],
  )

  return (
    <div className="stage-block">
      {/*
        ⚠️ ONE NAME LINE OVER THE GARMENT, ON A PHONE ONLY (owner, 2026-10-26, site check).
        Polish M5, F11 and X1 (owner-approved 2026-10-04) had taken the earlier
        `.stage-block__name` away: it cost the garment 20px and was cut to "GEOVENT TENN…"
        on laptops (X1). The owner has since looked at a phone's first screen without the
        garment's name and asked for it back, "NAME · CODE". `page.css` shows it only at
        699px wide and under and 501px tall and over, so an upright tablet (garment
        shortened so the heading is on the first screen, F11) and every computer (name
        beside the garment, useIdentityInAside.ts, D8) stay as they were. It renders only
        where the heading is not beside the garment. `aria-hidden`: the <h1> is the name.
      */}
      {!identityInAside && <ProductNameLine product={data.product} />}
      {/* The panel half of <ColourwayTabs>'s tablist. Labelled by whichever
          tab is selected, so a screen reader reaching the stage is told
          which colourway it is showing. */}
      <div
        id={COLOURWAY_PANEL_ID}
        role="tabpanel"
        aria-labelledby={colourwayTabId(selected.slug)}
        tabIndex={-1}
      >
        <Stage
          data={data}
          selected={selected}
          preview={previewedColourway}
          onSelectColourway={handleSelectColourway}
          onCameraInteract={onCameraInteract}
          cornerSpecs={specsInCorners}
          onFallbackChange={onFallbackChange}
          onPicture={onPicture}
          forCrawler={forCrawler}
        />
      </div>
      {/*
        The aside is a WRAPPER, not a relocation. `.stage__aside` is a
        plain block in one column and the second column when the screen is
        wide or short-and-wide — see the two-column rules in page.css.

        ⚠️ The tablist still directly follows its own tabpanel in reading
        order, which is the property the 2026-08-13 fix was for: they are
        declared to belong together via `aria-controls` → COLOURWAY_PANEL_ID
        and the layout used to disagree. Wrapping them keeps them adjacent;
        do not move <ColourwayTabs> away from this position.
      */}
      <div className="stage__aside">
        {/*
          The product's own name and description, in the column that used
          to be 81-93% empty — measured 526px of 650 at 1280x720, 910 of
          1010 at 1920x1080 and 1270 of 1370 at 2560x1440, because the
          column stretches with the band and its two controls do not.

          ⚠️ THE SAME FIELDS RENDER IN `.content` WHEN THIS IS FALSE, never
          as well as. `<ProductPanel showIdentity={!identityInAside}>` below is
          the other half of that switch and the two must stay opposite:
          both true is two <h1> elements sharing one id, both false loses
          the product's name from the page entirely.
        */}
        {identityInAside && (
          <ProductIdentity
            product={data.product}
            selected={selected}
            selectedIndex={selectedIndex}
            clampDescription
          />
        )}
        <ColourwayTabs
          colourways={data.colourways}
          selected={selected}
          onSelect={handleSelectColourway}
          onPreview={setPreviewedColourway}
        />
        <StageContact
          settings={data.siteSettings}
          enquiry={enquiry}
          garment={garment}
          actionGlow={actionGlow}
        />
      </div>
      {/*
        The only thing on the first screen that says the page continues.

        ⚠️ IT IS ORNAMENT, AND ORNAMENT WAS THE LAST RESORT — chosen because
        measurement removed the other two. Letting the next section peek is
        the honest cue (it shows WHAT is below, not merely that something
        is), and it costs 110px of garment: the fixed action bar hides the
        bottom 72px of every phone screen and `.content` adds 24px of
        padding before its first ink, so nothing appears until more has
        been spent than Parts A, C1 and C5 gained between them. A fade at
        the band's edge fails for the same reason — the region it would
        fade is empty reserved space, so it would fade nothing.

        This sits INSIDE the ~88px the band already reserves for the bar
        and nobody can see, so it costs the garment zero pixels.

        `aria-hidden`: a screen-reader user is not looking for a visual
        affordance and already has the document outline. It is not
        animated — see the CSS.
      */}
      <button
        type="button"
        className="stage__more"
        aria-label={words().moreBelow}
        onClick={() => {
          const target = document.getElementById('garment-specs')
          if (!target) return
          const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
          target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' })
        }}
      >
        <svg viewBox="0 0 16 10" width="16" height="10" aria-hidden="true" focusable="false">
          <path
            d="M1 1l7 7 7-7"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="square"
          />
        </svg>
      </button>
    </div>
  )
}
