/**
 * Is this Media document named here? The CMS asks before it deletes a file, and the shrink robot before it
 * deletes a model it replaced. One copy since 2 Jan 2027: a rule changed in one only would let the other
 * delete a picture still in use.
 */
export function matchesMediaId(value: unknown, mediaId: number | string): boolean {
  const id = value !== null && typeof value === 'object' ? (value as { id?: unknown }).id : value
  return id != null && String(id) === String(mediaId)
}

/** The same, for an upload anywhere inside a rich-text field. */
export function hasRichTextMediaReference(node: unknown, mediaId: number | string): boolean {
  if (!node || typeof node !== 'object') return false
  const record = node as Record<string, unknown>
  if (
    record.type === 'upload' &&
    record.relationTo === 'media' &&
    matchesMediaId(record.value, mediaId)
  ) {
    return true
  }
  if ('root' in record && hasRichTextMediaReference(record.root, mediaId)) {
    return true
  }
  if (Array.isArray(record.children)) {
    for (const child of record.children) {
      if (hasRichTextMediaReference(child, mediaId)) return true
    }
  }
  return false
}
