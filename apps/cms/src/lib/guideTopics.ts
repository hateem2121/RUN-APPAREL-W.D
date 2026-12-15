import { type Guide, GUIDES } from './guides'
import { recommendedTemplateForGuide, type TemplateId } from './templateCatalog'

/**
 * The guides index in five groups (owner, 28 Nov 2026: "Group, those 5 names").
 *
 * ⚠️ THE INDEX WAS 30 IDENTICAL BOXES IN ONE BLOCK (look-and-feel audit, 28 Nov 2026): a buyer looking
 * for the printing guide read every title to find it. The names are the owner's, approved word for
 * word; the Russian names are translations of them, to be read by the owner (not yet approved).
 * Inside a group the guides keep the order `GUIDES` gives them. `guideTopics.test.ts` fails if a guide
 * has no group, or two, so a new guide cannot drop off the index.
 */
export const GUIDE_TOPICS: readonly { name: string; nameRu: string; paths: readonly string[] }[] = [
  {
    name: 'Planning an order',
    nameRu: 'Планирование заказа',
    paths: [
      '/guides/how-a-private-label-order-works',
      '/guides/minimum-order-and-samples',
      '/guides/cost-to-start-an-activewear-brand',
      '/guides/how-to-vet-a-clothing-manufacturer',
      '/guides/pakistan-vs-china-vs-turkey',
      '/guides/how-to-order-team-kits',
      '/guides/tech-pack-template',
      '/guides/what-sportswear-buyers-ask',
    ],
  },
  {
    name: 'Fabrics and fibres',
    nameRu: 'Ткани и волокна',
    paths: [
      '/guides/sportswear-fabrics-and-weights',
      '/guides/sportswear-fibers',
      '/guides/yarn-count-and-denier',
      '/guides/outerwear-and-waterproof-fabrics',
      '/guides/dyeing-and-color-matching',
    ],
  },
  {
    name: 'How garments are made',
    nameRu: 'Как шьётся одежда',
    paths: [
      '/guides/3d-garment-reference',
      '/guides/sportswear-pattern-making',
      '/guides/garment-cutting',
      '/guides/stitch-and-seam-types',
      '/guides/apparel-manufacturing-machinery',
      '/guides/apparel-design-software',
      '/guides/apparel-manufacturing-technology',
      '/guides/how-soccer-balls-are-made',
    ],
  },
  {
    name: 'Printing, labels and trims',
    nameRu: 'Печать, этикетки и фурнитура',
    paths: [
      '/guides/garment-printing-methods',
      '/guides/clothing-labels',
      '/guides/apparel-trims',
      '/guides/private-label-packaging',
    ],
  },
  {
    name: 'Quality, rules and shipping',
    nameRu: 'Качество, правила и доставка',
    paths: [
      '/guides/aql-inspection',
      '/guides/fabric-and-garment-testing',
      '/guides/sportswear-compliance-by-market',
      '/guides/shipping-and-import-duties',
      '/guides/how-we-write-our-guides',
    ],
  },
]

/** Each group with its guides, in `GUIDES` order; a group with none is left out. */
export function guidesByTopic(): { name: string; nameRu: string; guides: Guide[] }[] {
  return GUIDE_TOPICS.map((topic) => ({
    name: topic.name,
    nameRu: topic.nameRu,
    guides: GUIDES.filter((guide) => topic.paths.includes(guide.path)),
  })).filter((topic) => topic.guides.length > 0)
}

/** The `id` a group's heading carries, from its English name ("Planning an order" → `topic-planning-an-order`). */
export function topicId(name: string): string {
  return `topic-${name
    .toLowerCase()
    .replace(/[^a-z]+/g, '-')
    .replace(/^-|-$/g, '')}`
}

/** Deterministic free template recommendation for any buyer guide path, from its `GUIDE_TOPICS` group. */
export function recommendedTemplateFor(path: string): TemplateId {
  return recommendedTemplateForGuide(path, GUIDE_TOPICS)
}
