/** Collections that exist only for security: ended sessions, administrators' second step, and who already had a trial. */
import mongoose from 'mongoose';

/** Sessions that were signed out before they ran out. Only a hash of the token; removed when the token would have expired anyway. */
const revokedSessionSchema = new mongoose.Schema({ _id: { type: String }, expiresAt: { type: Date, required: true, expires: 0 } }, { versionKey: false });
export const RevokedSessionModel = mongoose.model('RevokedSession', revokedSessionSchema);

/** An administrator's second step. The role itself is on the account (User.role). */
const adminAccessSchema = new mongoose.Schema(
  {
    _id: { type: String }, // user id
    /** Bumped when the role or the second step changes: every open administrator session ends. */
    version: { type: Number, default: 0 },
    /** Secret of the authenticator app, encrypted. `pending` until the first code was right. */
    totp: { type: String },
    pending: { type: String },
    confirmedAt: Date,
    /** Last 30-second step that was used, so a code works once. */
    lastStep: { type: Number, default: 0 },
    /** One-time recovery codes, hashed. */
    recovery: { type: [String], default: [] },
  },
  { timestamps: true, versionKey: false },
);
export const AdminAccessModel = mongoose.model('AdminAccess', adminAccessSchema);

/** That an email address already had the free trial. A keyed hash: it cannot be turned back into the address, and only this server can make it. */
const trialClaimSchema = new mongoose.Schema({ _id: { type: String }, at: { type: Date, default: Date.now, expires: 3 * 365 * 86_400 } }, { versionKey: false });
export const TrialClaimModel = mongoose.model('TrialClaim', trialClaimSchema);
