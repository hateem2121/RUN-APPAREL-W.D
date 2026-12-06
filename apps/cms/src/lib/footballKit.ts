/**
 * The football kit minimum, confirmed by the owner on 2026-12-06 (the football kit page plan,
 * `docs/superpowers/plans/2026-12-06-football-kit-and-streetwear-pages.md`, answer 2): a club orders
 * from 20 kits, where ONE KIT IS A SHIRT AND SHORTS, and socks from 20 pairs, ordered with the kits.
 * Everything else stays at the minimum per style in `FACTS`.
 *
 * WHY A FILE OF ITS OWN. These are not among `FACTS`, which the home page's numbers band and
 * `/llms.txt`'s facts list draw five at a time; and `companyFacts.ts` is shared by more pages than
 * this one. The football page, the FAQ's minimum answer and `/llms.txt` read the figures from here,
 * so the three cannot drift apart.
 *
 * ⚠️ SOCKS COME FROM PARTNER MAKERS (owner, 2026-12-06): the team kits guide says "we make the
 * garments, and the socks and shin guards come from partner makers", and the owner chose that over
 * saying we make them. The page says socks are supplied with the kits, never made.
 */
export const FOOTBALL_KIT_MINIMUM = '20'
export const FOOTBALL_SOCKS_MINIMUM = '20'

/**
 * The words the FAQ and `/llms.txt` both say, so the two say the same thing. Two sentences, not one:
 * as one, the FAQ hub set a 77-character line at 768px, past the site's 75 (`e2e/legibility.spec.ts`,
 * 2026-12-06).
 */
export const FOOTBALL_KIT_MINIMUM_SENTENCE = `A football kit starts at ${FOOTBALL_KIT_MINIMUM} kits, a kit being a shirt and shorts. Socks start at ${FOOTBALL_SOCKS_MINIMUM} pairs, ordered with the kits.`
