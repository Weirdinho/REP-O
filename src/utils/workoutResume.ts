/**
 * Hand-off between the "Resume workout" banner and ActiveWorkout: the banner marks which plan the athlete chose to
 * resume; ActiveWorkout peeks at it while initialising and clears it once mounted (peek, not consume, so React
 * StrictMode's double initialisation still sees it).
 */
let pendingPlanId: string | null = null;

export const markResumeRequest = (planId: string) => {
  pendingPlanId = planId;
};
export const peekResumeRequest = (planId: string): boolean => pendingPlanId !== null && pendingPlanId === planId;
export const clearResumeRequest = () => {
  pendingPlanId = null;
};
