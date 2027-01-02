import { Children, type CSSProperties, isValidElement, type ReactNode } from 'react'

/** The parts a line may break between: a no-break space holds its two words together ("your standard."). */
const lineParts = (text: string) => text.split(/[ \t\n\r]+/)

/** The heading's longest word, as the line breaks see it (a hyphenated word is kept whole). */
export function longestWord(text: string): number {
  return Math.max(0, ...lineParts(text).map((word) => word.length))
}

/**
 * ⚠️ A LETTER IS NOT A UNIT OF WIDTH (C1, 2026-11-06). "MEASUREMENTS" is 12 letters and 11.03em in the
 * section heading's face (0.919em a letter, past the 0.9 above): its two M's are 1.13em each where an
 * I is 0.37em, and TY-12 caught it splitting in three of the tech pack guide's headings. So the count
 * the CSS divides by is the word's real width: each character's advance, measured in Chromium on
 * 2026-11-06 (uppercase Archivo as the headings draw it, tracking included, in em), plus the same 4%,
 * in "0.9em letters". Never fewer than the word's letters, so no heading shrinks less than before.
 */
const ADVANCE_EM: Readonly<Record<string, number>> = {
  A: 0.914,
  B: 0.895,
  C: 0.91,
  D: 0.903,
  E: 0.833,
  F: 0.776,
  G: 0.98,
  H: 0.969,
  I: 0.372,
  J: 0.73,
  K: 0.943,
  L: 0.748,
  M: 1.13,
  N: 0.967,
  O: 0.977,
  P: 0.835,
  Q: 0.977,
  R: 0.908,
  S: 0.846,
  T: 0.836,
  U: 0.951,
  V: 0.895,
  W: 1.185,
  X: 0.92,
  Y: 0.914,
  Z: 0.84,
  '0': 0.773,
  '1': 0.702,
  '2': 0.771,
  '3': 0.775,
  '4': 0.775,
  '5': 0.775,
  '6': 0.777,
  '7': 0.713,
  '8': 0.788,
  '9': 0.777,
  '-': 0.396,
  '’': 0.302,
  "'": 0.292,
  ',': 0.353,
  '.': 0.353,
  ':': 0.347,
  ';': 0.354,
  // biome-ignore lint/suspicious/noApproximativeNumericConstant: the question mark's measured advance, not one over root two
  '?': 0.707,
  '!': 0.361,
  '(': 0.372,
  ')': 0.372,
  '&': 1.008,
  '%': 1.123,
  '/': 0.298,
}

/**
 * The Cyrillic capitals, measured in Chromium, WebKit and Firefox on 2 January 2027 (the same in all three) at
 * the heading's tightest tracking, so `wordLetters` adds 0.03em back. Until then each counted as a W, and a
 * Russian heading hardly grew with the reader's text.
 */
const CYRILLIC_EM: Readonly<Record<string, number>> = {
  А: 0.684,
  Б: 0.652,
  В: 0.667,
  Г: 0.541,
  Д: 0.756,
  Е: 0.595,
  Ж: 1.033,
  З: 0.662,
  И: 0.752,
  К: 0.689,
  Л: 0.751,
  М: 0.937,
  Н: 0.746,
  О: 0.746,
  П: 0.74,
  Р: 0.643,
  С: 0.691,
  Т: 0.602,
  У: 0.655,
  Ф: 0.936,
  Х: 0.642,
  Ц: 0.767,
  Ч: 0.712,
  Ш: 1.049,
  Щ: 1.074,
  Ъ: 0.753,
  Ы: 0.946,
  Ь: 0.647,
  Э: 0.706,
  Ю: 1.035,
  Я: 0.678,
  '«': 0.599,
  '»': 0.599,
}

/** A word's width in em, as the headings draw it; a character not measured counts as the widest, W. */
export function wordEm(word: string): number {
  let width = 0
  for (const char of word.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase()) {
    width += ADVANCE_EM[char] ?? 1.185
  }
  return width
}

/** The `--fit-letters` a heading's words need: their widest, in 0.9em letters with a 4% margin. */
export function fitLetters(text: string): number {
  return Math.max(
    0,
    ...lineParts(text).map((word) =>
      Math.max(word.length, Math.ceil(((wordEm(word) * 1.04) / 0.9) * 100) / 100),
    ),
  )
}

/** As `fitLetters`, by each letter's real width alone, Cyrillic too: the most a heading can grow. */
export function wordLetters(text: string): number {
  const em = (word: string) =>
    [...word.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase()].reduce(
      (sum, char) => sum + (CYRILLIC_EM[char] ? CYRILLIC_EM[char] + 0.03 : wordEm(char)),
      0,
    )
  return Math.max(
    0,
    ...lineParts(text).map((word) => Math.ceil(((em(word) * 1.04) / 0.9) * 100) / 100),
  )
}

/** The words inside a heading, however they are wrapped. */
function wordsOf(node: ReactNode): string {
  return Children.toArray(node)
    .map((each) =>
      isValidElement<{ children?: ReactNode }>(each) ? wordsOf(each.props.children) : String(each),
    )
    .join('')
}

/**
 * A section's heading. With the reader's own text made larger it grows too, and stops where its longest word
 * fills its column, so no word is split (D76, D77; `.fit-heading` in site.css). At the usual text it is the
 * size `.display--section` always was.
 */
export function SectionHeading({
  as: Tag = 'h2',
  className,
  id,
  letters,
  before,
  children,
}: {
  as?: 'h2' | 'h3' | 'dt' | 'dd'
  className?: string
  id?: string
  /** Its widest word, where a child draws the words itself and holds none to read. */
  letters?: number
  /** A guide's long heading: the count that has set its size at the usual text (`.fit-long`, guides.css). */
  before?: number
  children?: ReactNode
}) {
  return (
    <Tag
      className={`display display--section fit-heading${className ? ` ${className}` : ''}`}
      id={id}
    >
      <span
        className="fit-words"
        style={
          {
            '--fit-letters': letters ?? wordLetters(wordsOf(children)),
            '--fit-before': before,
          } as CSSProperties
        }
      >
        {children}
      </span>
    </Tag>
  )
}
