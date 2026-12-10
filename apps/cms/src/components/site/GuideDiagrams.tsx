import type { ReactNode } from 'react'
import { type DiagramPanel, diagramWords } from '../../lib/guideDiagrams'
import type { GuideDiagram } from '../../lib/guides'
import type { Locale } from '../../lib/locale'

/**
 * The guides' drawn diagrams (owner, 10 Dec 2026): one small schematic per stitch class, seam class
 * or print method, each an inline SVG with its words as `<text>` (so the Russian page draws Russian)
 * and its own accessible name and description (`role="img"`, `<title>`, `<desc>`). No picture file
 * and nothing generated: every line below is a coordinate, and what each draws, with its source, is
 * in `lib/guideDiagrams.ts`.
 *
 * ⚠️ NO COLOUR IS WRITTEN HERE. The shapes carry classes; `site.css` paints them from the Paper & Ink
 * tokens (`--text` for fabric and needle thread, `--dimension`, the one accent, for any other thread
 * and for the print), so both themes follow the tokens and `tokens.test.ts` has nothing to catch.
 *
 * ⚠️ A FIXED 240-UNIT PANEL, DRAWN ABOUT ITS OWN SIZE: the panels sit in a grid of columns at least
 * 15rem wide (`.guide-diagram__panels`), one column on a 320px phone, so the text stays about the
 * size site.css gives it and nothing scrolls sideways. A line's length is held by `MAX_LINE`.
 */

const WIDTH = 240
const HEIGHT = 160
/** The drawing area's top and bottom: below the name, above the note. */
const NOTE_Y = 136
const LINE = 16

/** The stitch panels' needle penetrations, seen from the side. */
const PENETRATIONS = [45, 95, 145, 195] as const

/** A lens-shaped loop from x1 to x2 around the line y (a chain stitch's loop). */
const lens = (x1: number, x2: number, y: number, h: number) =>
  `M${x1} ${y} C${x1} ${y + h} ${x2} ${y + h} ${x2} ${y} C${x2} ${y - h} ${x1} ${y - h} ${x1} ${y}`

/** The fabric seen from the side: one band under the stitches. */
const sideFabric = <rect className="gd__fabric" x="20" y="80" width="200" height="16" />

/** A fabric band seen across the seam, wavy where it goes on (`left`, `right`) and straight where cut. */
function crossFabric(x1: number, x2: number, { right }: { right: 'wavy' | 'cut' }) {
  const down = right === 'wavy' ? `q-4 3 0 6 q4 3 0 6` : 'V94'
  return (
    <path className="gd__fabric" d={`M${x1} 82 H${x2} ${down} H${x1} q4 -3 0 -6 q-4 -3 0 -6 Z`} />
  )
}

/** A ply of fabric in a seam's cross-section (ISO 4916 draws a layer as a heavy line). */
const ply = (x1: number, x2: number, y: number) => (
  <path className="gd__ply" d={`M${x1} ${y} H${x2}`} />
)

/** ISO 4916's mark for an edge that goes on (an "unlimited" edge): a wavy line across the ply. */
const goesOn = (x: number, y: number) => (
  <path className="gd__edge" d={`M${x} ${y - 6} q3 1.5 0 3 q-3 1.5 0 3 q3 1.5 0 3 q-3 1.5 0 3`} />
)

/** The printing panels' fabric: one row of yarns, seen end on. */
const YARNS = [36, 54, 72, 90, 108, 126, 144, 162, 180, 198] as const
const inPrint = (x: number) => x > 60 && x < 182
const yarns = (dyed = false) =>
  YARNS.map((x) => (
    <circle
      key={x}
      className={dyed && inPrint(x) ? 'gd__yarn gd__yarn--dyed' : 'gd__yarn'}
      cx={x}
      cy="96"
      r="8"
    />
  ))

export const DRAWINGS: Readonly<Record<GuideDiagram, Readonly<Record<string, () => ReactNode>>>> = {
  /*
   * ISO 4915:1991, clause 3. Seen from the side for 100 to 400 (the needle side up), across the seam
   * for 500 (loops around the edge) and 600 (both surfaces covered), where a side view hides it.
   */
  'stitch-classes': {
    // 101: one needle thread, its loops intralooped on the other side.
    '100': () => (
      <>
        {sideFabric}
        <path
          className="gd__needle"
          d={`M20 74 H195 ${PENETRATIONS.map((x) => `M${x} 74 V106`).join(' ')} ${PENETRATIONS.map(
            (x) => lens(x + 3, Math.max(x - 50, 18), 106, 6),
          ).join(' ')}`}
        />
      </>
    ),
    // Class 200: a single thread passing in and out of the material.
    '200': () => (
      <>
        {sideFabric}
        <path className="gd__needle" d="M20 74 H45 V102 H95 V74 H145 V102 H195 V74 H220" />
      </>
    ),
    // 301: the needle thread and the bobbin thread interlace midway through the material.
    '300': () => (
      <>
        {sideFabric}
        <path
          className="gd__needle"
          d={`M20 74 ${PENETRATIONS.map((x) => `H${x - 3} V88 A3 3 0 0 0 ${x + 3} 88 V74`).join(' ')} H220`}
        />
        <path
          className="gd__other"
          d={`M20 102 ${PENETRATIONS.map((x) => `H${x - 1.5} V86 A1.5 1.5 0 0 1 ${x + 1.5} 86 V102`).join(' ')} H220`}
        />
      </>
    ),
    // 401: the needle thread's loops pass through and are held by a looper thread underneath.
    '400': () => (
      <>
        {sideFabric}
        <path
          className="gd__needle"
          d={`M20 74 ${PENETRATIONS.map((x) => `H${x - 3} V110 A3 3 0 0 0 ${x + 3} 110 V74`).join(' ')} H220`}
        />
        <path className="gd__other" d="M20 105 H220" />
      </>
    ),
    // Class 500, across the seam: loops from one group of threads pass around the cut edge.
    '500': () => (
      <>
        {crossFabric(30, 170, { right: 'cut' })}
        <path className="gd__needle" d="M145 70 V106" />
        <path className="gd__other" d="M145 76 H172 C183 76 183 100 172 100 H145" />
      </>
    ),
    // Class 600, across the seam: needle threads through, cover thread on top, looper underneath.
    '600': () => (
      <>
        {crossFabric(30, 210, { right: 'wavy' })}
        <path className="gd__needle" d="M95 68 V108 M145 68 V108" />
        <path className="gd__other" d="M78 77 L95 73 L120 78 L145 73 L162 77" />
        <path className="gd__other" d="M78 99 L95 103 L120 98 L145 103 L162 99" />
      </>
    ),
  },
  /* ISO 4916:1991, Table 1: each class's basic material configuration, in cross-section. */
  'seam-classes': {
    // Two plies, both cut on the same side.
    '1': () => (
      <>
        {ply(40, 180, 80)}
        {goesOn(40, 80)}
        {ply(40, 180, 96)}
        {goesOn(40, 96)}
      </>
    ),
    // Two plies cut on opposite sides, at different levels, overlapping.
    '2': () => (
      <>
        {ply(90, 200, 80)}
        {goesOn(200, 80)}
        {ply(40, 150, 96)}
        {goesOn(40, 96)}
      </>
    ),
    // One ply cut on one side; a strip cut on both sides straddles its edge.
    '3': () => (
      <>
        {ply(40, 170, 88)}
        {goesOn(40, 88)}
        <path className="gd__ply" d="M125 77 H168 A11 11 0 0 1 168 99 H125" />
      </>
    ),
    // Two plies cut on opposite sides, on the same level, edge to edge.
    '4': () => (
      <>
        {ply(30, 114, 88)}
        {goesOn(30, 88)}
        {ply(126, 210, 88)}
        {goesOn(210, 88)}
      </>
    ),
    // One ply that goes on both ways: no cut edge.
    '5': () => (
      <>
        {ply(40, 200, 88)}
        {goesOn(40, 88)}
        {goesOn(200, 88)}
      </>
    ),
    // One ply, cut on one side.
    '6': () => (
      <>
        {ply(40, 180, 88)}
        {goesOn(40, 88)}
      </>
    ),
    // One ply cut on one side, and a piece cut on both sides laid on it.
    '7': () => (
      <>
        {ply(40, 190, 96)}
        {goesOn(40, 96)}
        {ply(90, 150, 82)}
      </>
    ),
    // One strip cut on both sides, its edges folded in, as Table 1 draws it.
    '8': () => (
      <path className="gd__ply" d="M105 98 H72 A8 8 0 0 1 72 82 H168 A8 8 0 0 1 168 98 H135" />
    ),
  },
  /* The guide's seven methods, each as its maker or the guide's own words place the print. */
  'print-layers': {
    // Ink through a mesh (the dashed line), left on the fabric.
    screen: () => (
      <>
        <path className="gd__mesh" d="M40 66 H200" />
        {yarns()}
        <rect className="gd__print" x="62" y="82" width="118" height="6" />
      </>
    ),
    // The dye inside the fibers, nothing on top (Sawgrass).
    sublimation: () => <>{yarns(true)}</>,
    // Ink over a layer of glue, pressed on top; the film itself is peeled away (Epson).
    dtf: () => (
      <>
        {yarns()}
        <rect className="gd__glue" x="62" y="84" width="118" height="4" />
        <rect className="gd__print" x="62" y="78" width="118" height="6" />
      </>
    ),
    // Ink sunk into the fibers, not sitting on top (Epson).
    dtg: () => (
      <>
        {yarns()}
        {YARNS.filter(inPrint).map((x) => (
          <path key={x} className="gd__print" d={`M${x - 8} 96 A8 8 0 0 1 ${x + 8} 96 Z`} />
        ))}
      </>
    ),
    // A cut film on top, square at its cut edges (Stahls').
    vinyl: () => (
      <>
        {yarns()}
        <rect className="gd__print" x="70" y="80" width="100" height="8" />
      </>
    ),
    // Thread over the face and down between the yarns.
    embroidery: () => (
      <>
        {yarns()}
        <path className="gd__stitch" d="M63 110 V82 H117 V110 M135 110 V82 H189 V110" />
      </>
    ),
    // A raised layer (International Coatings: "a raised or puff effect").
    special: () => (
      <>
        {yarns()}
        <path className="gd__print" d="M62 88 V74 Q62 66 70 66 H172 Q180 66 180 74 V88 Z" />
      </>
    ),
  },
}

function Panel({ diagram, panel }: { diagram: GuideDiagram; panel: DiagramPanel }) {
  const id = `${diagram}-${panel.key}`
  const draw = DRAWINGS[diagram][panel.key]
  const top = panel.tag ? 32 : 16
  // A panel with no tag line (the print layers) moves its drawing and notes up by that line and is
  // shorter by as much: drawn at the tagged panels' height, it left a gap the height of the line
  // between its name and its drawing (browser check, 10 Dec 2026).
  const lift = panel.tag ? 0 : 16
  return (
    <li className="guide-diagram__panel">
      <svg
        role="img"
        aria-labelledby={`${id}-title ${id}-desc`}
        viewBox={`0 0 ${WIDTH} ${HEIGHT - lift}`}
        className="guide-diagram__svg"
      >
        <title id={`${id}-title`}>{[panel.tag, ...panel.heading].filter(Boolean).join(' ')}</title>
        <desc id={`${id}-desc`}>{panel.note.join(' ')}</desc>
        {panel.tag ? (
          <text className="gd__tag" x="12" y="14">
            {panel.tag}
          </text>
        ) : null}
        {panel.heading.map((line, index) => (
          <text key={line} className="gd__name" x="12" y={top + index * LINE}>
            {line}
          </text>
        ))}
        {draw ? <g transform={lift ? `translate(0 -${lift})` : undefined}>{draw()}</g> : null}
        {panel.note.map((line, index) => (
          <text key={line} className="gd__note" x="12" y={NOTE_Y - lift + index * LINE}>
            {line}
          </text>
        ))}
      </svg>
    </li>
  )
}

export function GuideDiagramBlock({
  diagram,
  locale = 'en',
}: {
  diagram: GuideDiagram
  locale?: Locale
}) {
  const words = diagramWords(diagram, locale)
  return (
    <figure className="guide-diagram" id={diagram}>
      <ul className="guide-diagram__panels">
        {words.panels.map((panel) => (
          <Panel key={panel.key} diagram={diagram} panel={panel} />
        ))}
      </ul>
      <figcaption className="guide-diagram__caption">{words.caption}</figcaption>
    </figure>
  )
}
