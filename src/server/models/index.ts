import { UserModel } from './User.ts';
import { ActionTokenModel } from './ActionToken.ts';
import { AccountDeletionModel } from './AccountDeletion.ts';
import { ExerciseModel } from './Exercise.ts';
import { WorkoutPlanModel } from './WorkoutPlan.ts';
import { WorkoutSessionModel } from './WorkoutSession.ts';
import { BodyMeasurementModel } from './BodyMeasurement.ts';
import { ConversationModel } from './Conversation.ts';
import { ContentVideoModel } from './ContentVideo.ts';
import { FavoriteModel } from './Favorite.ts';
import { ContentProjectModel } from './ContentProject.ts';
import { BillingEventModel, PaymentModel, StoreSubscriptionModel } from './Payment.ts';
import { SettingModel } from './Setting.ts';
import { AdminAccessModel, RevokedSessionModel, TrialClaimModel } from './Security.ts';
import { IdempotencyKeyModel } from './IdempotencyKey.ts';
import { CardioGoalModel, CardioSessionModel } from './Cardio.ts';
import { ExercisePrefsModel, MealFavoriteModel, MealPlanModel, MealPreferenceModel, MealShownModel } from './Meals.ts';
import { RecognitionCacheModel, RecognitionUsageModel } from './FoodPhoto.ts';
import { ScannedProductModel } from './LegacyProduct.ts';
import { ProgrammeModel, RecoveryLogModel, ShareLinkModel, TrainingRecommendationModel, WorkoutFeedbackModel } from './Adaptive.ts';
import { ChallengeModel, ChallengeParticipantModel, FriendModel, LeaderboardProfileModel, NotificationModel, NotificationPrefModel, PushDeliveryModel, PushDeviceModel, UserBadgeModel, UserProgressModel, XpEventModel, AdminAuditModel, DuelModel, MobilitySessionModel } from './Engagement.ts';
import { CustomFoodModel, FoodEntryModel, NutritionGoalModel, SavedMealModel, WaterLogModel } from './Nutrition.ts';

export * from './User.ts';
export * from './ActionToken.ts';
export * from './IdempotencyKey.ts';
export * from './AccountDeletion.ts';
export * from './Exercise.ts';
export * from './WorkoutPlan.ts';
export * from './WorkoutSession.ts';
export * from './BodyMeasurement.ts';
export * from './Conversation.ts';
export * from './ContentVideo.ts';
export * from './Favorite.ts';
export * from './ContentProject.ts';
export * from './Payment.ts';
export * from './Setting.ts';
export * from './Security.ts';
export * from './Nutrition.ts';
export * from './Cardio.ts';
export * from './Meals.ts';
export * from './FoodPhoto.ts';
export * from './LegacyProduct.ts';
export * from './Engagement.ts';
export * from './Adaptive.ts';
export * from './shared.ts';

export const ALL_MODELS: Array<{ init: () => Promise<unknown> }> = [
  UserModel,
  ActionTokenModel,
  AccountDeletionModel,
  ExerciseModel,
  WorkoutPlanModel,
  WorkoutSessionModel,
  BodyMeasurementModel,
  ConversationModel,
  ContentVideoModel,
  FavoriteModel,
  ContentProjectModel,
  PaymentModel,
  StoreSubscriptionModel,
  BillingEventModel,
  SettingModel,
  RevokedSessionModel,
  AdminAccessModel,
  TrialClaimModel,
  IdempotencyKeyModel,
  FoodEntryModel,
  CustomFoodModel,
  SavedMealModel,
  NutritionGoalModel,
  WaterLogModel,
  CardioSessionModel,
  CardioGoalModel,
  MealPreferenceModel,
  ExercisePrefsModel,
  MealFavoriteModel, MealPlanModel,
  MealShownModel,
  ScannedProductModel,
  NotificationModel,
  NotificationPrefModel,
  PushDeviceModel,
  PushDeliveryModel,
  ChallengeModel,
  ChallengeParticipantModel,
  UserBadgeModel,
  XpEventModel,
  AdminAuditModel,
  DuelModel,
  MobilitySessionModel,
  UserProgressModel,
  LeaderboardProfileModel,
  FriendModel,
  TrainingRecommendationModel,
  RecoveryLogModel,
  WorkoutFeedbackModel,
  ProgrammeModel,
  ShareLinkModel,
  RecognitionCacheModel,
  RecognitionUsageModel,
];
