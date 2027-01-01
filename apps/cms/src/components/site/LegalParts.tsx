import { Children, Fragment, isValidElement, type ReactNode } from 'react'

/**
 * A legal page's text, each heading followed by one box that holds its words, so a wide computer can set
 * long words in two columns beside their heading (`privacy.css`). It adds the box and nothing else:
 * `privacyText.test.ts` holds every word, link and id in its order.
 */
export function LegalParts({ children }: { children: ReactNode }) {
  const parts: { heading?: ReactNode; words: ReactNode[] }[] = [{ words: [] }]
  for (const child of Children.toArray(children)) {
    if (isValidElement(child) && child.type === 'h2') parts.push({ heading: child, words: [] })
    else parts.at(-1)?.words.push(child)
  }
  return parts.map(({ heading, words }, index) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: the parts are fixed in the source and never move
    <Fragment key={index}>
      {heading}
      {heading ? <div className="legal__text">{words}</div> : words}
    </Fragment>
  ))
}
