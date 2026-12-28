# minshop – Produktvarianten

Diese Dokumentation beschreibt die Varianten-Funktion in minshop: wie sie
implementiert ist, wie sie benutzt wird und wo die relevanten Codestellen zu
finden sind.

---

## Übersicht

Produktvarianten erlauben es dem Shop-Betreiber, für ein Produkt mehrere
kaufbare Ausführungen anzubieten – zum Beispiel ein T-Shirt in den Größen
S, M, L, XL oder in verschiedenen Farben. Jede Variante ist eine
eigenständige Inventareinheit mit eigenem Preis und eigenem Lagerbestand.

Ergänzend dazu gibt es **Extras** (Checkbox-Zusatzoptionen, z. B. „Geschenkverpackung"),
die als Preisaufschlag auf jede Variante aufaddiert werden können, aber kein
eigenes Lager haben.

---

## Datenbankschema

Zwei Tabellen kommen hinzu (Migrationen `0017_variants_extras.sql` und
`0018_variant_image.sql`):

```sql
-- Variante = kaufbare Ausführung eines Produkts (eigener Preis + Lager)
CREATE TABLE product_variants (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  public_id   TEXT,                             -- var_ prefixed public ID
  product_id  INTEGER NOT NULL REFERENCES products(id),
  label       TEXT    NOT NULL,                 -- "Small", "Rot"
  price_cents INTEGER NOT NULL,                 -- Vollpreis in kleinster Einheit
  stock       INTEGER NOT NULL DEFAULT 0,
  sku         TEXT,
  position    INTEGER NOT NULL DEFAULT 0,
  active      INTEGER NOT NULL DEFAULT 1,
  image_id    INTEGER,                          -- → product_images.id (optional)
  weight_grams INTEGER                          -- NULL = Produktgewicht erben
);

-- Extras = Checkbox-Aufschlag, kein eigenes Lager
CREATE TABLE product_extras (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  public_id         TEXT,
  product_id        INTEGER NOT NULL REFERENCES products(id),
  label             TEXT    NOT NULL,
  price_delta_cents INTEGER NOT NULL DEFAULT 0,
  position          INTEGER NOT NULL DEFAULT 0,
  active            INTEGER NOT NULL DEFAULT 1
);
```

Zusätzlich hat `products` die Spalte `variant_label` (z. B. „Größe"), und
`order_items` hat `variant_id` (NULL = keine Variante gewählt).

---

## Datenfluss von der Produktseite bis zum Warenkorb

```
Produktseite (/products/<slug>)
  └── loadProductDetail()       — lädt Varianten + Extras aus D1
  └── ProductPurchaseForm.astro — Radio-Buttons für Varianten, Checkboxen für Extras
      └── POST /api/cart (_action=add)
              ├── product_id  = prod_<publicId>
              ├── variant_id  = var_<publicId>   (Pflicht bei Produkten mit Varianten)
              └── extra[]     = xtra_<publicId>  (optional, mehrfach)
  └── cartKey()
      Format: "prod_x:var_y#xtra_a,xtra_b"
  └── Warenkorb-Cookie (v2, httpOnly)
```

### Warenkorb-Cookie-Format (Version 2)

```json
{ "v": 2, "items": { "prod_x:var_y": 2, "prod_x:var_y#xtra_a": 1 } }
```

Der Schlüssel kodiert immer **public IDs** (`prod_`, `var_`, `xtra_`).
Numerische Row-IDs werden abgelehnt.

---

## Admin: Varianten verwalten

Auf der Produktbearbeitungsseite (`/admin/products/<id>/edit`) gibt es den
Abschnitt **„Varianten & Add-ons"**. Dort:

1. **Variant group label** – Anzeigename der Variantengruppe (z. B. „Größe",
   „Farbe"). Bleibt leer, wenn das Produkt keine Varianten hat.
2. **Varianten-Tabelle** – Für jede Variante: Label, Preis, Lagerbestand, SKU,
   optionales Foto aus der Bildergalerie, Gewicht.
3. **Add-ons** – Checkbox-Extras mit Preisaufschlag.

Alle Felder werden zusammen mit dem **„Änderungen speichern"**-Button des
Produktformulars gespeichert (sie sind mit `form="product-form"` verknüpft).

Die Server-seitige Verarbeitung erfolgt in
`src/pages/api/admin/products/[id].ts` via `applyVariantForm()`.

---

## Checkout und Bestellzusammenfassung

Der Checkout (`/checkout`) und die Bestell-Bestätigungsseite (`/order/<token>`)
zeigen die gewählte Variante im Zeilenname an:

```
T-Shirt — Large (Geschenkverpackung)
```

Das geschieht in `checkout.astro`:

```ts
name:
  product.name +
  (variant ? ` — ${variant.label}` : '') +
  (extras.length ? ` (${extras.map((e) => e.label).join(', ')})` : ''),
```

---

## Relevante Dateien

| Datei | Zweck |
|---|---|
| `migrations/0017_variants_extras.sql` | Schema: `product_variants`, `product_extras` |
| `migrations/0018_variant_image.sql` | Schema: `product_variants.image_id` |
| `src/features/products/variants.ts` | DB-Lese-/Schreibfunktionen, `applyVariantForm()` |
| `src/features/products/variants.test.ts` | Unittest: Gewichts-Validierung, Kartenschlüssel |
| `src/features/cart/key.ts` | `cartKey()`, `parseCartKey()`, `lineUnitPriceCents()` |
| `src/features/cart/cart.ts` | `resolveCart()` – löst Varianten aus D1 auf |
| `src/features/storefront/productDetail.ts` | Baut `ProductPurchaseModel` mit Varianten |
| `src/features/storefront/models.ts` | `StorefrontVariant`, `ProductPurchaseModel` |
| `src/features/storefront/controls/ProductPurchaseForm.astro` | Storefront-Varianten-Auswahl |
| `src/pages/api/cart.ts` | `POST /api/cart` – Variante Pflicht, wenn Produkt Varianten hat |
| `src/pages/checkout.astro` | Zeilenname mit Variantenbezeichnung |
| `src/pages/api/admin/products/[id].ts` | Admin-Update: `applyVariantForm()` aufrufen |
| `src/pages/admin/products/[id]/edit.astro` | Admin-UI: Varianten-Editor |

---

## Invarianten (nicht brechen)

- **Kein Preis pro Variante im Warenkorb-Cookie**: Preise werden immer aus D1
  gelesen, nie aus dem Cookie. Der Cookie enthält nur public IDs und Mengen.
- **Variante Pflicht bei Produkten mit Varianten**: `POST /api/cart` lehnt ab
  und leitet zur Produktseite weiter, wenn keine `variant_id` übergeben wird.
- **Öffentliche IDs überall**: Varianten werden in allen API-Grenzen als
  `var_`-prefixed public IDs identifiziert, nie als numerische Row-IDs.
- **Inventareinheit = Variante**: Bei Produkten mit Varianten ist die Variante
  die Inventareinheit. `order_items.variant_id` wird gespeichert.

---

## Tests

```sh
# Alle Unit-Tests (inkl. Varianten)
npm test

# Nur Varianten-Tests
npx vitest run src/features/products/variants.test.ts
```

Die Integrationstests in `test/integration/d1-integration.sh` decken den
vollständigen Checkout-Pfad inkl. Inventar-Reservierungen ab.
