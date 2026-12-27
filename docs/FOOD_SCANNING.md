# Food scanning and recognition

## What happens when someone scans a barcode
1. `GET /api/food/barcode/:code` validates the code (EAN-13, EAN-8, UPC-A, UPC-E, check digit).
2. Our cache is checked (`ProductCache`: found products 14 days, confirmed misses 24 hours, network failures never cached).
3. Open Food Facts API v3 is asked (v2 is the fallback if v3 is down). If the record is complete the answer is returned.
4. If it is missing or incomplete and `USDA_API_KEY` is set, USDA FoodData Central branded foods are searched; only a record whose GTIN equals the scanned code is accepted.
5. The best record is validated (ranges, macros vs calories, serving size). Missing values are listed in `missing` and are never filled in. The response carries `source`, `sourceName`, `provenance` and `category`.
6. If nothing is found, the apps offer: photograph the package, search foods, enter by hand. A person is never left on an empty form.

## Photo recognition (`POST /api/food/recognize`)
Needs `GEMINI_API_KEY`; without it the endpoint answers 503 with a message pointing to search and manual entry.

* `mode: "package"`: reads name, brand, barcode digits and the nutrition label. A valid printed barcode is looked up in the databases; otherwise the name is searched in Open Food Facts and candidates are offered (never auto-selected); otherwise the values read from the label are offered as a draft marked `provenance: "label"` for the person to confirm. Per-serving values are converted to per 100 g only when the serving weight was read; anything not visible stays empty.
* `mode: "meal"`: lists foods with estimated grams. Each is matched to REPWISE's own food table first (Nigerian and international foods); otherwise the model's estimate is used and labelled "AI estimate, not verified". Items with no usable values are shown but cannot be logged. The UI always shows that photo estimates are approximate.
* Photos are checked by magic number (JPEG, PNG, WebP), capped at about 1.1 MB (the apps downscale first), analysed in memory and never stored or logged. Only the extracted text is cached for 24 hours keyed by a hash of the image (`RecognitionCache`, no user id). The same photo is not analysed twice and does not use the daily allowance.
* Limits: 12 requests per 10 minutes per person; a daily allowance (`RECOGNITION_DAILY_FREE`, default 5; `RECOGNITION_DAILY_PRO`, default 40). Usage counters (`RecognitionUsage`) are deleted with the account.

## Logging
`POST /api/nutrition/log/batch` logs several items at once (a recognised plate). Items are either `{foodId, grams}` or an inline `{name, grams, per100g}`. Barcode and photo logging works on the free plan; only the saved scan library and scan history stay Pro.

## Environment variables
`USDA_API_KEY` (optional), `USDA_URL` (optional, testing), `OPENFOODFACTS_URL` (optional), `RECOGNITION_DAILY_FREE`, `RECOGNITION_DAILY_PRO`, `GEMINI_API_KEY` (existing).

## Not verified in development
The sandbox cannot reach Open Food Facts, USDA or Google, and has no camera. Tests use local servers that imitate the documented response shapes and injected vision results. Real responses, recognition accuracy on real photos (especially Nigerian dishes and portion sizes) and device cameras need checking by hand.
