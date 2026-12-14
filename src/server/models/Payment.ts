import mongoose from 'mongoose';
import { idField } from './shared.ts';

const paymentSchema = new mongoose.Schema(
  {
    _id: idField('pay'),
    userId: { type: String, ref: 'User', required: true, index: true },
    userName: { type: String, required: true },
    provider: { type: String, enum: ['stripe', 'paystack'], required: true },
    /** Provider transaction / checkout-session id. */
    reference: { type: String, unique: true, sparse: true },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, enum: ['USD', 'NGN'], required: true },
    interval: { type: String, enum: ['monthly', 'yearly'], required: true },
    status: { type: String, enum: ['succeeded', 'pending', 'refunded'], default: 'pending' },
    planLabel: { type: String, required: true },
  },
  { timestamps: true, versionKey: false },
);

export const PaymentModel = mongoose.model('Payment', paymentSchema);
