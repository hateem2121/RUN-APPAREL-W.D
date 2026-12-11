import type { ReactNode } from 'react'
import { motion } from '../../lib/diagramMotion'
import { type DiagramPanel, diagramMotionLabels, diagramWords } from '../../lib/guideDiagrams'
import type { GuideDiagram } from '../../lib/guides'
import type { Locale } from '../../lib/locale'
import { DiagramMotion } from './DiagramMotion'

/**
 * The guides' drawn diagrams (owner, 10 Dec 2026): one small schematic per stitch class, seam class
 * or print method, each an inline SVG with its words as `<text>` (so the Russian page draws Russian)
 * and its own accessible name and description (`role="img"`, `<title>`, `<desc>`). No picture file
 * and nothing generated: every line below is a coordinate, and what each draws, with its source, is
 * in `lib/guideDiagrams.ts`.
 *
 * ⚠️ NO COLOUR IS WRITTEN HERE. The shapes carry classes; `site.css` paints them from the Paper & Ink
 * tokens (`--text` for fabric and needle thread, `--dimension`, the one accent, for any other thread,
 * for a seam's needle line and for the print; `--danger`, the site's error colour, for an AQL panel's
 * defectives and rejected lot, always with a cross beside it), so both themes follow the tokens and
 * `tokens.test.ts` has nothing to catch.
 *
 * ⚠️ ONE PATH PER THREAD in the stitch panels: `guideDiagrams.test.ts` counts the `gd__needle` and
 * `gd__other` paths of each class against its type's threads (101: one; 301 and 401: two; 504: three;
 * 602: four), so drawing two threads as one path, or one as two, fails there.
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

/**
 * Two plies of fabric seen from the side, one on the other (78–88 and 88–98): every stitch class
 * joins plies (GOST 12807-2003, Table 1: 301, 401 and 504 "for joining parts"), and a lockstitch's
 * threads lock midway through them, which one band could not show.
 */
const sidePlies = (
  <>
    <rect className="gd__fabric" x="20" y="78" width="200" height="10" />
    <rect className="gd__fabric" x="20" y="88" width="200" height="10" />
  </>
)

/**
 * A ply of fabric seen across the seam, from x1 to x2, y to y + h: wavy where it goes on, straight
 * where it is cut (ISO 4916, 6.3 and 6.4).
 */
function crossPly(x1: number, x2: number, y: number, h: number, wavy: 'left' | 'right') {
  const down = `q4 ${h / 4} 0 ${h / 2} q-4 ${h / 4} 0 ${h / 2}`
  const up = `q4 ${-h / 4} 0 ${-h / 2} q-4 ${-h / 4} 0 ${-h / 2}`
  const d =
    wavy === 'left' ? `M${x2} ${y} V${y + h} H${x1} ${up} Z` : `M${x1} ${y} H${x2} ${down} H${x1} Z`
  return <path className="gd__fabric" d={d} />
}

/** A ply of fabric in a seam's cross-section (ISO 4916, 6.2: a layer is a heavy line). */
const ply = (x1: number, x2: number, y: number, step = 1) => (
  <path className="gd__ply" d={`M${x1} ${y} H${x2}`} {...motion(step, 'down')} />
)

/** ISO 4916's mark for an edge that goes on (an "unlimited" edge, 6.3): a wavy line across the ply. */
const goesOn = (x: number, y: number, step = 1) => (
  <path
    {...motion(step, 'down')}
    className="gd__edge"
    d={`M${x} ${y - 7} q3 1.75 0 3.5 q-3 1.75 0 3.5 q3 1.75 0 3.5 q-3 1.75 0 3.5`}
  />
)

/**
 * Where the needle passes through a seam (ISO 4916, 6.5.1): a straight line through every layer,
 * standing out on both sides. `guideDiagrams.test.ts` checks each crosses the layers it should.
 */
const needleAt = (x: number, top: number, bottom: number, step = 3) => (
  <path className="gd__pass" d={`M${x} ${top} V${bottom}`} {...motion(step, 'draw')} />
)

/** The printing panels' fabric: one row of yarns, seen end on. */
const YARNS = [36, 54, 72, 90, 108, 126, 144, 162, 180, 198] as const
const inPrint = (x: number) => x > 60 && x < 182
const yarns = (dyed = false) =>
  YARNS.map((x) => (
    <circle
      key={x}
      className={dyed && inPrint(x) ? 'gd__yarn gd__yarn--dyed' : 'gd__yarn'}
      {...(dyed && inPrint(x) ? motion(2, 'soak') : {})}
      cx={x}
      cy="96"
      r="8"
    />
  ))

/** A sheet that does the job and does not stay (a screen, paper, film or carrier): a dashed line. */
const removed = (d: string) => <path className="gd__mesh" d={d} {...motion(1, 'stamp', 3)} />

/*
 * The AQL panels' lot (owner, 11 Dec 2026): the same 30 garments in every panel, 10 by 3, each a
 * small T-shirt 13 units across on a 17-unit pitch, inside a frame that is the lot.
 *
 * ⚠️ NO PLAN FROM THE STANDARDS. ISO 2859-1 and ANSI/ASQ Z1.4 may not be reproduced, and the guide
 * says it prints no figure from them, so the drawing must not picture one of their plans either: the
 * sample here is 7, a size not in their series of sample sizes (checked 11 Dec 2026 against a
 * transcription of MIL-STD-105E's sample sizes, whose tables Z1.4 kept; the standards themselves were
 * not read, and the series is not printed here). The counts picture the rule, not a plan.
 */
export const LOT_COLUMNS = 10
export const LOT_PIECES = 30
const LOT_X = 16
const LOT_Y = 62
const PITCH = 17
/** Which garments the sample takes, scattered so it reads as picked at random (NIST 6.2.1). */
export const SAMPLE = [1, 4, 8, 13, 16, 22, 27] as const
/** The sample's defectives: one where the plan allows one (c), three where it rejects (> c). */
export const ONE_DEFECTIVE = [16] as const
export const THREE_DEFECTIVES = [4, 16, 22] as const

const pieceAt = (index: number) => ({
  x: LOT_X + (index % LOT_COLUMNS) * PITCH,
  y: LOT_Y + Math.floor(index / LOT_COLUMNS) * PITCH,
})

/** A T-shirt 13 units across and 13 down, its top-left corner at x, y: neck, sleeves, body. */
const tee = (index: number) => {
  const { x, y } = pieceAt(index)
  return `M${x + 4.5} ${y} Q${x + 6.5} ${y + 2.5} ${x + 8.5} ${y} L${x + 13} ${y + 2.5} L${x + 11.5} ${y + 5.5} L${x + 9.5} ${y + 4.5} V${y + 13} H${x + 3.5} V${y + 4.5} L${x + 1.5} ${y + 5.5} L${x} ${y + 2.5} Z`
}

/** The whole lot: 30 plain garments in their frame. Nothing here moves. */
const lot = (
  <>
    <rect className="gd__lot" x="10" y="56" width="178" height="59" rx="4" />
    {Array.from({ length: LOT_PIECES }, (_, index) => tee(index)).map((d) => (
      <path key={d} className="gd__piece" d={d} />
    ))}
  </>
)

/** The sample, marked in the accent over the same garments (step 1: picked). */
const sample = SAMPLE.map((index) => (
  <path key={index} className="gd__sampled" d={tee(index)} {...motion(1, 'fade')} />
))

/**
 * Defectives found in the sample (step 2): outlined in `--danger` with a cross, so the cross, not the
 * colour alone, says "defective" (WCAG 1.4.1; tokens.css says the same of `--danger`).
 */
const defectives = (found: readonly number[]) =>
  found.map((index) => {
    const { x, y } = pieceAt(index)
    return (
      <g key={index}>
        <path className="gd__defective" d={tee(index)} {...motion(2, 'fade')} />
        <path
          className="gd__flaw"
          d={`M${x + 3} ${y + 4} L${x + 10} ${y + 11} M${x + 10} ${y + 4} L${x + 3} ${y + 11}`}
          {...motion(2, 'draw')}
        />
      </g>
    )
  })

/** The decision on the whole lot (step 3): its frame, and a ring beside it with a tick or a cross. */
const RING = 'M200 85.5 A14 14 0 1 1 228 85.5 A14 14 0 1 1 200 85.5'
const verdict = (accepted: boolean) => {
  const className = accepted ? 'gd__accepted' : 'gd__rejected'
  return (
    <>
      <rect
        className={className}
        x="10"
        y="56"
        width="178"
        height="59"
        rx="4"
        {...motion(3, 'fade')}
      />
      <path className={className} d={RING} {...motion(3, 'draw')} />
      <path
        className={className}
        d={accepted ? 'M207 86 L212 91 L221 80' : 'M208.5 80 L219.5 91 M219.5 80 L208.5 91'}
        {...motion(3, 'draw')}
      />
    </>
  )
}

export const DRAWINGS: Readonly<Record<GuideDiagram, Readonly<Record<string, () => ReactNode>>>> = {
  /*
   * ISO 4915:1991, clause 3, each class drawn by one common type (the note names it). Seen from the
   * side for 100 to 400 (the needle side up), across the seam for 500 and 600, where a side view hides
   * the edge and the two covered faces. 500 and 600 are drawn on the seams ISO 4916 itself pairs them
   * with in its examples (6.8): 1.01.01/504, two plies laid on each other, and 4.01.01/602, two plies
   * edge to edge.
   */
  'stitch-classes': {
    // 101 (ISO 4915, 6): one needle thread, a loop of which passes through the material from the
    // needle side and is intralooped on the other side: each loop reaches past the next hole and the
    // next leg comes down through it (ISO 4915, 3.1: "intralooping with a succeeding loop"; reality
    // check, 10 Dec 2026: drawn end to end, the loops never passed through each other).
    '100': () => (
      <>
        {sidePlies}
        <path
          {...motion(1, 'draw', 2)}
          className="gd__needle"
          d={`M20 72 H195 ${PENETRATIONS.map((x) => `M${x} 72 V108`).join(' ')} ${PENETRATIONS.map(
            (x) => lens(x + 8, Math.max(x - 58, 18), 103, 5),
          ).join(' ')}`}
        />
      </>
    ),
    // Class 200 (ISO 4915, 3.2): a single thread passing in and out of the material.
    '200': () => (
      <>
        {sidePlies}
        <path
          className="gd__needle"
          d="M20 72 H45 V103 H95 V72 H145 V103 H195 V72 H220"
          {...motion(1, 'draw', 2)}
        />
      </>
    ),
    // 301: the needle thread and the bobbin thread interlace midway between the two surfaces, here
    // where the two plies meet (the guide; Coats, "Basic Stitch Types": needle and bobbin thread).
    '300': () => (
      <>
        {sidePlies}
        <path
          {...motion(1, 'draw')}
          className="gd__needle"
          d={`M20 72 ${PENETRATIONS.map((x) => `H${x - 3} V88 A3 3 0 0 0 ${x + 3} 88 V72`).join(' ')} H220`}
        />
        <path
          {...motion(2, 'draw')}
          className="gd__other"
          d={`M20 103 ${PENETRATIONS.map((x) => `H${x - 1.5} V86 A1.5 1.5 0 0 1 ${x + 1.5} 86 V103`).join(' ')} H220`}
        />
      </>
    ),
    // 401: the needle thread's loops pass through both plies and through the looper thread's own
    // loops underneath (ISO 4915, 3.4: "secured by interlacing and interlooping with loops of another
    // group"), so each needle loop is drawn through a loop of the looper thread, pulled up against the
    // underside and reaching on towards the next hole (A&E, "ISO Stitch Terminology", 2006: "pulled up
    // to the underside"; until 10 Dec 2026 it floated below the fabric).
    '400': () => (
      <>
        {sidePlies}
        <path
          {...motion(1, 'draw')}
          className="gd__needle"
          d={`M20 72 ${PENETRATIONS.map((x) => `H${x - 3} V106 A3 3 0 0 0 ${x + 3} 106 V72`).join(' ')} H220`}
        />
        <path
          {...motion(2, 'draw')}
          className="gd__other"
          d={`M20 102 ${PENETRATIONS.map(
            (x) =>
              `H${x - 10} C${x - 10} 108 ${x + 12} 108 ${x + 12} 102 C${x + 12} 97 ${x - 10} 97 ${x - 10} 102 M${x + 12} 102`,
          ).join(' ')} H220`}
        />
      </>
    ),
    // 504 across the seam (ISO 4916, 6.8: 1.01.01/504): two plies laid on each other, one needle
    // thread through both, an upper looper thread over the top and a lower one under the bottom,
    // meeting round the cut edge (ISO 4915, 3.5; Coats: "one needle thread and two looper threads").
    '500': () => (
      <>
        {crossPly(30, 178, 79, 9, 'left')}
        {crossPly(30, 178, 88, 9, 'left')}
        <path className="gd__needle" d="M152 70 V106" {...motion(1, 'draw')} />
        {/* The two loopers cross beside the edge, so the eye sees two threads hooked, not one. */}
        <path
          className="gd__other"
          d="M152 74 H170 C181 74 184 82 184 90 Q184 97 191 97"
          {...motion(2, 'draw')}
        />
        <path
          className="gd__other"
          d="M152 102 H170 C186 102 193 96 193 86 Q193 79 186 79"
          {...motion(3, 'draw')}
        />
      </>
    ),
    // 602 across the seam (ISO 4916, 6.8: 4.01.01/602): two plies edge to edge, two needle threads,
    // a cover thread across the top and a looper thread underneath, so both faces are covered
    // (ISO 4915, 3.6; Coats: two needle threads, one looper thread and a top cover thread). Both run
    // between the two needles only, as flat spans: a zigzag is how they look from above, not across
    // (A&E 2006; reality check, 10 Dec 2026: they ran past each needle by more than half the gap).
    '600': () => (
      <>
        {crossPly(30, 116, 82, 12, 'left')}
        {crossPly(124, 210, 82, 12, 'right')}
        <path className="gd__needle" d="M104 66 V110" {...motion(1, 'draw')} />
        <path className="gd__needle" d="M136 66 V110" {...motion(1, 'draw')} />
        <path className="gd__other" d="M104 77 H136" {...motion(3, 'draw')} />
        <path className="gd__other" d="M104 99 H136" {...motion(2, 'draw')} />
      </>
    ),
  },
  /*
   * ISO 4916:1991, Table 1: each class's basic material configuration, in cross-section, with the
   * needle line (6.5.1) of one common seam of the class: 1.01.01 and 4.01.01 as ISO 4916 draws them
   * (6.8), the others where the guide's own example for the class sews (its table: "a set distance
   * from the edges", "overlapped ... sewn", "sewn through both", "stitched to the fabric").
   */
  'seam-classes': {
    // Two plies, both cut on the same side; sewn a set distance from the edges (1.01.01).
    '1': () => (
      <>
        {ply(40, 180, 80)}
        {goesOn(40, 80)}
        {ply(40, 180, 96, 2)}
        {goesOn(40, 96, 2)}
        {needleAt(164, 70, 106)}
      </>
    ),
    // Two plies cut on opposite sides, at different levels, overlapping; sewn through the overlap.
    '2': () => (
      <>
        {ply(90, 200, 80)}
        {goesOn(200, 80)}
        {ply(40, 150, 96, 2)}
        {goesOn(40, 96, 2)}
        {needleAt(120, 70, 106)}
      </>
    ),
    // One ply cut on one side; a strip cut on both sides straddles its edge, sewn through all three.
    '3': () => (
      <>
        {ply(40, 170, 88)}
        {goesOn(40, 88)}
        <path
          className="gd__ply"
          d="M125 77 H168 A11 11 0 0 1 168 99 H125"
          {...motion(2, 'down')}
        />
        {needleAt(142, 67, 109)}
      </>
    ),
    // Two plies cut on opposite sides, on the same level, edge to edge; a needle line in each (4.01.01).
    '4': () => (
      <>
        {ply(30, 114, 88)}
        {goesOn(30, 88)}
        {ply(126, 210, 88, 2)}
        {goesOn(210, 88, 2)}
        {needleAt(102, 78, 98)}
        {needleAt(138, 78, 98)}
      </>
    ),
    // One ply that goes on both ways: no cut edge; the stitching runs on it.
    '5': () => (
      <>
        {ply(40, 200, 88)}
        {goesOn(40, 88)}
        {goesOn(200, 88)}
        {needleAt(120, 78, 98, 2)}
      </>
    ),
    // One ply, its edge turned under and stitched through both thicknesses: a hem, the guide's own
    // example for the class ("the edge turned and stitched", EFa-1), drawn after its last operation
    // as ISO 4916 draws a seam (6.7; owner, 10 Dec 2026: "Draw the hem").
    '6': () => (
      <>
        <path className="gd__ply" d="M40 88 H172 A6 6 0 0 1 172 100 H136" {...motion(1, 'down')} />
        {goesOn(40, 88)}
        {needleAt(156, 78, 110, 2)}
      </>
    ),
    // One ply cut on one side, and a piece cut on both sides laid on it, sewn on near each of its edges.
    '7': () => (
      <>
        {ply(40, 190, 96)}
        {goesOn(40, 96)}
        {ply(90, 150, 82, 2)}
        {needleAt(100, 72, 106)}
        {needleAt(140, 72, 106)}
      </>
    ),
    // One strip cut on both sides, its edges folded in, as Table 1 draws it; sewn through each fold.
    '8': () => (
      <>
        <path
          className="gd__ply"
          d="M105 98 H72 A8 8 0 0 1 72 82 H168 A8 8 0 0 1 168 98 H135"
          {...motion(1, 'down')}
        />
        {needleAt(84, 72, 108, 2)}
        {needleAt(156, 72, 108, 2)}
      </>
    ),
  },
  /*
   * The guide's seven methods, each as its maker or the guide's own words place the print. A dashed
   * line is what does the job and does not stay: the screen's mesh, sublimation's paper, the DTF film,
   * the vinyl's carrier, each peeled or lifted away.
   */
  'print-layers': {
    // Ink through a mesh (the dashed line), left on the fabric and fused into the yarns' tops, not a
    // slab resting on them (SGIA TGB-01: washing bares "the underside of the printed fibers").
    screen: () => (
      <>
        {removed('M40 66 H200')}
        {yarns()}
        <rect className="gd__print" x="62" y="82" width="118" height="10" {...motion(2, 'down')} />
      </>
    ),
    // The dye turns to gas and bonds into the polyester fibers, nothing on top; the paper that
    // carried it is lifted away (Sawgrass's glossary: "transfer paper", "sublimation").
    sublimation: () => (
      <>
        {removed('M40 72 H200')}
        {yarns(true)}
      </>
    ),
    // Colour over a white base over a layer of glue, pressed on top; the film is peeled away (Epson's
    // DTF Film Printing Guide: the powder sticks only where "White ink is used"; reality check,
    // 10 Dec 2026: the white base was missing).
    dtf: () => (
      <>
        {removed('M62 70 H138 Q160 70 188 54')}
        {yarns()}
        <rect className="gd__glue" x="62" y="84" width="118" height="4" {...motion(1, 'down')} />
        <rect className="gd__white" x="62" y="79" width="118" height="5" {...motion(1, 'down')} />
        <rect className="gd__print" x="62" y="74" width="118" height="5" {...motion(1, 'down')} />
      </>
    ),
    // Ink sunk into the fibers, not sitting on top (Epson).
    dtg: () => (
      <>
        {yarns()}
        {YARNS.filter(inPrint).map((x) => (
          <path
            key={x}
            className="gd__print"
            d={`M${x - 8} 96 A8 8 0 0 1 ${x + 8} 96 Z`}
            {...motion(1, 'down', 2)}
          />
        ))}
      </>
    ),
    // A cut film on its own glue, square at its cut edges; the clear carrier is peeled away after
    // pressing (Stahls', "What Is HTV?").
    vinyl: () => (
      <>
        {removed('M70 74 H128 Q150 74 178 58')}
        {yarns()}
        <rect className="gd__glue" x="70" y="85" width="100" height="3" {...motion(1, 'down')} />
        <rect className="gd__print" x="70" y="78" width="100" height="7" {...motion(1, 'down')} />
      </>
    ),
    // Thread over the face, down between the yarns and through the backing under the fabric
    // (Madeira: backing "is a material placed underneath the fabric being embroidered"), locked under it
    // with a bobbin thread, as machine embroidery is a lockstitch (Madeira USA, "Adjusting Thread
    // Tensions": "1/3 bobbin and 2/3 top thread color on the underside"; reality check, 10 Dec 2026).
    embroidery: () => (
      <>
        {yarns()}
        <rect className="gd__backing" x="50" y="106" width="148" height="5" {...motion(1, 'up')} />
        <path
          className="gd__stitch"
          d="M63 117 V82 H117 V117 M135 117 V82 H189 V117"
          {...motion(2, 'draw', 2)}
        />
        <path className="gd__bobbin" d="M56 114 H196" {...motion(3, 'draw')} />
      </>
    ),
    // A raised layer, spreading a little past where it was printed (International Coatings: "a raised
    // or puff effect"; Permaset Puff Paste, May 2020: it "swells upon heating").
    special: () => (
      <>
        {yarns()}
        <path
          className="gd__print"
          d="M58 88 V74 Q58 66 66 66 H176 Q184 66 184 74 V88 Z"
          {...motion(1, 'grow', 2)}
        />
      </>
    ),
  },
  /*
   * A single sampling plan deciding a lot (NIST/SEMATECH e-Handbook 6.2.3: "the lot is rejected if
   * there are more than c defectives in the sample; otherwise the lot is accepted"). Every panel
   * draws the same lot and the same sample; `guideDiagrams.test.ts` holds each verdict to the rule.
   */
  'aql-decision': {
    // n: the sample, picked at random from the whole lot.
    n: () => (
      <>
        {lot}
        {sample}
      </>
    ),
    // c: the most defectives allowed, drawn as one defective in the sample.
    c: () => (
      <>
        {lot}
        {sample}
        {defectives(ONE_DEFECTIVE)}
      </>
    ),
    // c or fewer: the same one defective, and the lot accepted.
    accept: () => (
      <>
        {lot}
        {sample}
        {defectives(ONE_DEFECTIVE)}
        {verdict(true)}
      </>
    ),
    // More than c: three defectives, and the whole lot rejected, its frame included.
    reject: () => (
      <>
        {lot}
        {sample}
        {defectives(THREE_DEFECTIVES)}
        {verdict(false)}
      </>
    ),
  },
}

function Panel({
  diagram,
  panel,
  locale,
}: {
  diagram: GuideDiagram
  panel: DiagramPanel
  locale: Locale
}) {
  const id = `${diagram}-${panel.key}`
  const draw = DRAWINGS[diagram][panel.key]
  const top = panel.tag ? 32 : 16
  // A panel with no tag line (the print layers) moves its drawing and notes up by that line and is
  // shorter by as much: drawn at the tagged panels' height, it left a gap the height of the line
  // between its name and its drawing (browser check, 10 Dec 2026).
  const lift = panel.tag ? 0 : 16
  return (
    <li className="guide-diagram__panel">
      <DiagramMotion
        pauseLabel={diagramMotionLabels(panel, locale).pause}
        playLabel={diagramMotionLabels(panel, locale).play}
      >
        <svg
          role="img"
          aria-labelledby={`${id}-title ${id}-desc`}
          viewBox={`0 0 ${WIDTH} ${HEIGHT - lift}`}
          className="guide-diagram__svg"
        >
          <title id={`${id}-title`}>
            {[panel.tag, ...panel.heading].filter(Boolean).join(' ')}
          </title>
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
      </DiagramMotion>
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
          <Panel key={panel.key} diagram={diagram} panel={panel} locale={locale} />
        ))}
      </ul>
      <figcaption className="guide-diagram__caption">{words.caption}</figcaption>
    </figure>
  )
}
