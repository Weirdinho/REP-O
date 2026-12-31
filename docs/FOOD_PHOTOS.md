# Food photos

The barcode scanner was removed in December 2026: camera scanning, typed barcodes, `GET /api/food/barcode/:code`, `/api/nutrition/scans`, the product cache, the USDA lookup and the `@zxing` packages. Products people had saved with it are still in their food search as custom foods. The `scannedproducts` collection is no longer written or shown, but is kept because it is their data: it stays in the data export and is deleted with the account. `productcaches` empties itself (14-day TTL) and can be dropped.

## Photo recognition (`POST /api/food/recognize`)
Needs `GEMINI_API_KEY`; without it the endpoint answers 503 with a message pointing to search and manual entry.

* `mode: "package"`: reads name, brand and the nutrition label. The name is searched in Open Food Facts and matches are offered (never auto-selected), and the values read from the label are offered as a draft marked `provenance: "label"` for the person to confirm. Per-serving values are converted to per 100 g only when the serving weight was read; anything not visible stays empty.
* `mode: "meal"`: lists foods with estimated grams. Each is matched to REPWISE's own food table first (Nigerian and international foods); otherwise the model's estimate is used and labelled "AI estimate, not verified". Items with no usable values are shown but cannot be logged. The UI always shows that photo estimates are approximate.
* Photos are checked by magic number (JPEG, PNG, WebP), capped at about 1.1 MB (the apps downscale first), analysed in memory and never stored or logged. Only the extracted text is cached for 24 hours keyed by a hash of the image (`RecognitionCache`, no user id). The same photo is not analysed twice and does not use the daily allowance.
* Limits: 12 requests per 10 minutes per person; a daily allowance (`RECOGNITION_DAILY_FREE`, default 3; `RECOGNITION_DAILY_PRO`, default 40). Usage counters (`RecognitionUsage`) are deleted with the account.

## Logging
`POST /api/nutrition/log/batch` logs several items at once (a recognised plate). Items are either `{foodId, grams}` or an inline `{name, grams, per100g}`. Photo logging works on the free plan.

## Environment variables
`OPENFOODFACTS_URL` (optional), `RECOGNITION_DAILY_FREE`, `RECOGNITION_DAILY_PRO`, `GEMINI_API_KEY` (existing).

## Not verified in development
The sandbox cannot reach Open Food Facts or Google, and has no camera. Tests use local servers that imitate the documented response shapes and injected vision results. Real responses, recognition accuracy on real photos (especially Nigerian dishes and portion sizes) and device cameras need checking by hand.
