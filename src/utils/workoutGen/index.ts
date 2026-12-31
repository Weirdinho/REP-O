/** Workout generator shared by the server, the web app, the phone app and the AI planner. See docs/WORKOUT_GENERATOR.md. */
export * from './metadata.ts';
export * from './params.ts';
export * from './history.ts';
export * from './programming.ts';
export * from './validate.ts';
export * from './generate.ts';
export { withExercises, replaceExercise, draftBody, needsText, generateOffline } from './draft.ts';
