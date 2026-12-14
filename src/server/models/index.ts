import { ContentProjectModel, ContentVideoModel, FavoriteModel, PaymentModel, SettingModel } from './platform.ts';
import {
  BodyMeasurementModel,
  ConversationModel,
  ExerciseModel,
  WorkoutPlanModel,
  WorkoutSessionModel,
} from './training.ts';
import { ActionTokenModel, UserModel } from './user.ts';

export * from './platform.ts';
export * from './training.ts';
export * from './user.ts';
export * from './shared.ts';

export const ALL_MODELS: Array<{ init: () => Promise<unknown> }> = [
  UserModel,
  ActionTokenModel,
  ExerciseModel,
  WorkoutPlanModel,
  WorkoutSessionModel,
  BodyMeasurementModel,
  ConversationModel,
  ContentVideoModel,
  FavoriteModel,
  ContentProjectModel,
  PaymentModel,
  SettingModel,
];
