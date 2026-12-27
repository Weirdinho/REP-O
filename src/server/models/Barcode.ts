import mongoose from 'mongoose';
import { idField } from './shared.ts';

const macros = {
  kcal: { type: Number, required: true, min: 0, max: 900 },
  proteinG: { type: Number, required: true, min: 0, max: 100 },
  carbsG: { type: Number, required: true, min: 0, max: 100 },
  fatG: { type: Number, required: true, min: 0, max: 100 },
};

/** Shared lookup cache of Open Food Facts responses (public product data, no user information). */
const productCacheSchema = new mongoose.Schema(
  {
    _id: { type: String }, // canonical barcode
    found: { type: Boolean, required: true },
    product: { type: mongoose.Schema.Types.Mixed },
    fetchedAt: { type: Date, default: Date.now, expires: 14 * 86_400 },
  },
  { versionKey: false },
);
export const ProductCacheModel = mongoose.model('ProductCache', productCacheSchema);

/** A product one person scanned and saved. */
const scannedProductSchema = new mongoose.Schema(
  {
    _id: idField('scan'),
    userId: { type: String, ref: 'User', required: true },
    barcode: { type: String, required: true, match: /^\d{8}$|^\d{13}$/ },
    name: { type: String, required: true, maxlength: 120 },
    brand: { type: String, maxlength: 60 },
    imageUrl: { type: String, maxlength: 400 },
    servingLabel: { type: String, required: true, maxlength: 80 },
    servingGrams: { type: Number, required: true, min: 1, max: 5000 },
    servingAssumed: { type: Boolean, default: false },
    per100g: macros,
    extras: { type: mongoose.Schema.Types.Mixed, default: {} },
    quality: { type: String, enum: ['complete', 'partial', 'insufficient'], default: 'complete' },
    source: { type: String, enum: ['openfoodfacts', 'manual', 'cache'], default: 'manual' },
    /** The custom food created for this product, so it can be logged through the normal food-log endpoint. */
    customFoodId: { type: String },
    scanCount: { type: Number, default: 1 },
    lastScannedAt: { type: Date, default: Date.now },
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false },
);
scannedProductSchema.index({ userId: 1, barcode: 1 }, { unique: true });
scannedProductSchema.index({ userId: 1, lastScannedAt: -1 });
export const ScannedProductModel = mongoose.model('ScannedProduct', scannedProductSchema);
