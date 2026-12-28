# Summary of Changes

## Date: 2026-12-28

## Changes Made Based on User Requests

### 1. ✅ Logo Fix
- **Issue**: Logo on website was missing the brand name (Cocktail Embassy)
- **Solution**: Updated all references from `mark-dark.png` and `mark-chrome.png` to `ce-logo-dark.png` and `ce-logo-chrome.png` which include the brand name
- **Files Modified**:
  - `index.html` (boot logo)
  - `js/app.js` (header and footer logos)
  - `js/admin.js` (admin panel logos)
  - `js/views.js` (product detail fallback image)

### 2. ✅ Added Slogans to Ticker and Marquee
- **Issue**: Missing brand slogans in running text
- **Solution**: Added both slogans to `settings.ticker` and `settings.marquee`:
  - "ART GLASS for these with taste"
  - "Each of drink deserve ART GLASS"
- **File Modified**: `data/content.json`

### 3. ✅ Removed Retro Asia Engraved Collection
- **Issue**: Collection needs to be liquidated (limited quantity)
- **Solution**: 
  - Removed collection: `retro-asia-engraved`
  - Removed products: `retro-asia-engraved-rocks-glass`, `retro-asia-engraved-highball-glass`
  - Updated sort numbers for remaining collections
- **File Modified**: `data/content.json`

### 4. ✅ Added Rocks and Shot to Retro Asia Collection
- **Issue**: Retro Asia was missing Rocks and Shot glasses
- **Solution**: Added two new products:
  - `retro-asia-rocks-glass` (270 ml, AG0012)
  - `retro-asia-shot-glass` (40 ml, AG0040)
  - Updated collection blurb to: "Cocktail, highball, rocks and shot glasses"
- **File Modified**: `data/content.json`

### 5. ✅ Added Second Rocks Glass to Tokyo Collection
- **Issue**: Tokyo collection needed another Rocks glass in a different size
- **Solution**: Added `tokyo-rocks-small` (200 ml, AG0041)
  - Uses same photo as `tokyo-rocks` but with different dimensions
  - Updated existing `tokyo-rocks` to 270 ml with specs
- **File Modified**: `data/content.json`

### 6. ✅ Removed Bentonit Product
- **Issue**: Bentonit needs to be removed from catalog
- **Solution**: Removed product `bentonit` from the acids collection
- **File Modified**: `data/content.json`

### 7. ✅ Added "The One" Wine Glass
- **Issue**: Request for another wine glass named "The One"
- **Solution**: Added new product:
  - `the-one-wine-glass` (250 ml, AG0042)
  - Placed in bellini-baby collection
  - Marked as featured
- **File Modified**: `data/content.json`

### 8. ✅ Added Sizes and Volumes to Glass Descriptions
- **Issue**: Glass descriptions were missing sizes and volumes
- **Solution**: Added volume and capacity specs to:
  - `bellini-baby`: 180 ml
  - `tokyo-highball`: 350 ml
  - `tokyo-rocks`: 270 ml
  - `tokyo-rocks-small`: 200 ml
  - `the-usual-highball`: 350 ml
  - `the-usual-rocks`: 300 ml
  - All new products with complete specs
- **File Modified**: `data/content.json`

### 9. ✅ Updated Collection Covers
- **Issue**: Essences and Acids covers were abstract, should be branded product photos
- **Solution**: Changed cover file extensions from `.jpg?v=...` to `.webp` for:
  - `collection-essences`: cover.webp
  - `collection-acids`: cover.webp
- **File Modified**: `data/content.json`

### 10. ✅ Updated Collection Sort Numbers
- After removing Retro Asia Engraved collection, updated sort numbers for:
  - shorties: 5
  - coupethini: 6
  - tokyo: 7
  - the-usual: 8
  - bellini-baby: 9
  - essences: 10
  - acids: 11

### 11. ✅ Updated Product Sort Numbers
- After adding new products and removing others, updated sort numbers to maintain proper ordering
- All products now have sequential sort numbers

## Files Modified
1. `data/content.json` - Main catalog data
2. `index.html` - Boot logo preload and reference
3. `js/app.js` - Header and footer logo references
4. `js/admin.js` - Admin panel logo references
5. `js/views.js` - Product detail fallback image

## Notes
- The user mentioned they added source images to the `brand-source/` folder
- The product plates for the new items have been created and placed:
  - `glasses/retro-asia-rocks-glass/photo.webp`
  - `glasses/retro-asia-shot-glass/photo.webp`
  - `glasses/the-one-wine-glass/photo.webp`
- `tokyo-rocks-small` intentionally reuses `glasses/tokyo-rocks/photo.webp`; no separate folder is needed.
- `server/seed.json` is synchronized with `data/content.json`, and the three new plates are registered in `data/folder-defaults.json`.
- Cover images for essences and acids should be updated with branded product photos instead of abstract designs
- The JSON file has been validated and is syntactically correct
