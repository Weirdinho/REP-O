import mongoose from 'mongoose';
import { config, getMongoUri } from './config.ts';
import { ALL_MODELS } from './models/index.ts';

export async function connectDatabase(): Promise<void> {
  const uri = getMongoUri();
  if (!uri) {
    throw new Error(
      'MONGODB_URI is not set. Add your MongoDB connection string to .env (local) or to your host\'s environment secrets.'
    );
  }

  // Use MONGODB_DB, else the database named in the URI, else "repwise" (never the driver default "test").
  const hasDbInUri = /^mongodb(\+srv)?:\/\/[^/]+\/[^?]+/.test(uri);
  const dbName = config.mongoDbName || (hasDbInUri ? undefined : 'repwise');

  await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 10_000 });
  // Create collections and indexes up front so uniqueness rules are enforced from the first request.
  await Promise.all(ALL_MODELS.map((model) => model.init()));
}
