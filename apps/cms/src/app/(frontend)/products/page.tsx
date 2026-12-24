import type { Metadata } from 'next'
import '../products.css'
import { ProductsPageView } from '../../../components/site/ProductsPage'
import { PRODUCTS_DESCRIPTION, PRODUCTS_TITLE } from '../../../lib/pageDescriptions'
import { buildMetadata } from '../../../lib/seo'

export const dynamic = 'force-dynamic'

export async function generateMetadata(): Promise<Metadata> {
  return buildMetadata({
    title: PRODUCTS_TITLE,
    description: PRODUCTS_DESCRIPTION,
    path: '/products',
  })
}

/**
 * The gallery is drawn by `ProductsPageView` in `components/site/ProductsPage.tsx` (since
 * 2026-11-15), which /ru/products draws too; this file is the English address and its metadata.
 */
export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ family?: string | string[] }>
}) {
  return <ProductsPageView searchParams={searchParams} />
}
