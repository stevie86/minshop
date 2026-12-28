/**
 * Tests for the pure-logic parts of the variants feature.
 *
 * applyVariantForm depends on D1, so it is covered by integration tests (the
 * D1 gate in test/integration). These tests cover the pure helpers that run in
 * cart resolution, checkout line naming, and storefront purchase forms.
 */
import { describe, it, expect } from 'vitest';
import { validateVariantWeights } from './variants';
import { cartKey, parseCartKey, lineUnitPriceCents } from '../cart/key';

// ── validateVariantWeights ───────────────────────────────────────────────────

describe('validateVariantWeights', () => {
  const withWeights = (...weights: string[]) => {
    const f = new FormData();
    for (const w of weights) f.append('v_weight', w);
    return f;
  };

  it('passes on an empty form (no variant rows)', () => {
    expect(validateVariantWeights(new FormData(), 'g')).toBeNull();
  });

  it('passes for blank (inherit from product), zero, and valid values', () => {
    expect(validateVariantWeights(withWeights('', '0', '250'), 'g')).toBeNull();
    expect(validateVariantWeights(withWeights('1.5'), 'kg')).toBeNull();
  });

  it('rejects non-numeric input', () => {
    expect(validateVariantWeights(withWeights('heavy'), 'g')).toMatch(/must be a number/);
  });

  it('rejects negative weights', () => {
    expect(validateVariantWeights(withWeights('-1'), 'g')).toMatch(/negative/);
  });

  it('rejects too many decimal places for the display unit', () => {
    // 'g' allows only whole numbers
    expect(validateVariantWeights(withWeights('0.5'), 'g')).toMatch(/decimal places/);
  });

  it('rejects weights over the per-parcel limit for the display unit', () => {
    // 2000 kg is well over any parcel carrier limit
    expect(validateVariantWeights(withWeights('2000'), 'kg')).toMatch(/too heavy/);
  });

  it('reports the offending row number (1-indexed)', () => {
    const msg = validateVariantWeights(withWeights('100', 'bad'), 'g');
    expect(msg).toMatch(/^Variant 2:/);
  });

  it('stops at the first invalid row', () => {
    const msg = validateVariantWeights(withWeights('bad', 'also-bad'), 'g');
    expect(msg).toMatch(/^Variant 1:/);
  });
});

// ── cart key with variants ───────────────────────────────────────────────────

const P = 'prod_k7m2qx8vn6';
const V1 = 'var_n9fx2km7qc';
const V2 = 'var_q3vr8jm2np';
const XA = 'xtra_0000000000';

describe('cartKey with variant', () => {
  it('encodes product + variant in the canonical format', () => {
    expect(cartKey(P, V1)).toBe(`${P}:${V1}`);
  });

  it('two different variants produce different keys for the same product', () => {
    expect(cartKey(P, V1)).not.toBe(cartKey(P, V2));
  });

  it('a product without a variant and one with one produce different keys', () => {
    expect(cartKey(P)).not.toBe(cartKey(P, V1));
  });

  it('round-trips through parseCartKey', () => {
    const key = cartKey(P, V1);
    const parsed = parseCartKey(key);
    expect(parsed).toEqual({
      productPublicId: P,
      variantPublicId: V1,
      extraPublicIds: [],
    });
  });

  it('round-trips variant + extras together', () => {
    const key = cartKey(P, V1, [XA]);
    const parsed = parseCartKey(key);
    expect(parsed).toEqual({
      productPublicId: P,
      variantPublicId: V1,
      extraPublicIds: [XA],
    });
  });
});

// ── lineUnitPriceCents with variants ─────────────────────────────────────────

describe('lineUnitPriceCents with variant', () => {
  it('uses the variant price, not the product base price', () => {
    // Product costs 20.00, variant overrides to 25.00 (e.g. large size)
    expect(lineUnitPriceCents(2000, { price_cents: 2500 }, [])).toBe(2500);
  });

  it('adds extras on top of the variant price', () => {
    expect(lineUnitPriceCents(2000, { price_cents: 2500 }, [{ price_delta_cents: 500 }])).toBe(3000);
  });

  it('falls back to the product base when there is no variant', () => {
    expect(lineUnitPriceCents(2000, null, [])).toBe(2000);
  });

  it('a variant priced at 0 still overrides the base (intentionally free)', () => {
    expect(lineUnitPriceCents(2000, { price_cents: 0 }, [])).toBe(0);
  });
});

// ── cart key validation rejects wrong-type IDs in variant slot ───────────────

describe('parseCartKey rejects misrouted variant IDs', () => {
  it('rejects a product ID in the variant slot', () => {
    // "prod_x:prod_y" — wrong prefix in the variant position
    expect(parseCartKey(`${P}:${P}`)).toBeNull();
  });

  it('rejects an extra ID in the variant slot', () => {
    expect(parseCartKey(`${P}:${XA}`)).toBeNull();
  });

  it('rejects a variant ID in the product slot', () => {
    expect(parseCartKey(V1)).toBeNull();
  });
});
