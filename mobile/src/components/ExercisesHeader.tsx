import React from 'react';
import { router } from 'expo-router';
import { Header, Segmented } from '@/components/ui';

/** The library and the videos are one place with two tabs, as on the website. */
export const ExercisesHeader: React.FC<{ current: 'library' | 'explore' }> = ({ current }) => (
  <>
    <Header title="Exercises" onBack={() => (router.canGoBack() ? router.back() : router.navigate('/plans'))} />
    <Segmented options={[{ value: 'library', label: 'Library' }, { value: 'explore', label: 'Videos' }]} value={current} onChange={(v) => { if (v !== current) router.replace(v === 'library' ? '/library' : '/explore'); }} />
  </>
);
