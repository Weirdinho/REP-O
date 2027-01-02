/** The code of each page, loaded when it is first needed, and fetched quietly beforehand so that changing pages does not wait for the network. */
import type { ConsumerTab } from '../context/AppContext';
import { quietly } from './update';

export const PAGES = {
  home: () => import('../pages/HomeDashboard'),
  workouts: () => import('../pages/WorkoutPlanner'),
  exercises: () => import('../pages/ExerciseLibrary'),
  progress: () => import('../pages/ProgressDashboard'),
  nutrition: () => import('../pages/NutritionPage'),
  coach: () => import('../pages/AICoachPage'),
  community: () => import('../pages/CommunityPage'),
  cardio: () => import('../pages/CardioPage'),
  explore: () => import('../pages/ExplorePage'),
  learn: () => import('../pages/SupplementEducationPage'),
  notifications: () => import('../pages/NotificationsPage'),
  profile: () => import('../pages/ProfileSettingsPage'),
  workout: () => import('../pages/ActiveWorkout'),
};

/** Somebody is about to press this. */
export const expect = (tab: ConsumerTab): void => void quietly(PAGES[tab === 'pricing' ? 'profile' : tab]);

let done = false;
/** Once the first page is up and the device is idle: the places people go next, one after the other. Not for people who save data or are on a very slow line. */
export function fetchAhead(): void {
  if (done) return;
  done = true;
  const line = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (line?.saveData || /2g/.test(line?.effectiveType ?? '')) return;
  const idle = (f: () => void) => ('requestIdleCallback' in window ? window.requestIdleCallback(f, { timeout: 4000 }) : setTimeout(f, 300));
  const list = [PAGES.home, PAGES.workouts, PAGES.workout, PAGES.progress, PAGES.nutrition, PAGES.exercises, PAGES.coach, PAGES.community, PAGES.profile];
  const next = () => { const load = list.shift(); if (load) void quietly(load).then(() => idle(next)); };
  setTimeout(() => idle(next), 1200);
}
