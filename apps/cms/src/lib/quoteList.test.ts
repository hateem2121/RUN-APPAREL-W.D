import { describe, expect, it } from 'vitest'
import { quoteFromHash, toggled } from './quoteList'

describe('the quote list on /products', () => {
  it('reads back what an address holds, and nothing malformed, repeated or past ten', () => {
    expect(quoteFromHash('#quote=rxps:wine,r-xmp:black')).toEqual(['rxps:wine', 'r-xmp:black'])
    expect(quoteFromHash('#quote=rxps:wine,rxps:wine,rxps,:wine,a:b:c,')).toEqual(['rxps:wine'])
    expect(quoteFromHash('#outerwear')).toEqual([])
    expect(quoteFromHash('')).toEqual([])
    const twelve = Array.from({ length: 12 }, (_, i) => `g${i}:wine`)
    expect(quoteFromHash(`#quote=${twelve.join(',')}`)).toEqual(twelve.slice(0, 10))
  })

  it('adds, takes out, and refuses an eleventh', () => {
    expect(toggled([], 'rxps:wine')).toEqual(['rxps:wine'])
    expect(toggled(['rxps:wine', 'r-xmp:black'], 'rxps:wine')).toEqual(['r-xmp:black'])
    const ten = Array.from({ length: 10 }, (_, i) => `g${i}:wine`)
    expect(toggled(ten, 'rxps:wine')).toEqual(ten)
    expect(toggled(ten, 'g3:wine')).toHaveLength(9)
  })
})
