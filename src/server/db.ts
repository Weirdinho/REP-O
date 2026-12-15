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

  // Use MONGODB_DB, else the database named in the URI, else "repwise".
  // The driver default "test" is never used, even if the URI names it.
  const inUri = uri.match(/^mongodb(?:\+srv)?:\/\/[^/]+\/([^?]*)/)?.[1] ?? '';
  const dbName = config.mongoDbName || (inUri && inUri !== 'test' ? inUri : 'repwise');

  await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 10_000 });
  // Create collections and indexes up front so uniqueness rules are enforced from the first request.
  await Promise.all(ALL_MODELS.map((model) => model.init()));
}
