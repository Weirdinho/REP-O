import { fetch as streamingFetch } from 'expo/fetch';
import { streamCoach, type CoachStreamOptions } from '@shared/utils/coachStream';
import { API_URL } from './config';
import { streamAuthHeaders } from './api';

/**
 * Live coach replies on the phone. React Native's built-in fetch cannot read a response while it is still
 * arriving; expo/fetch can, so it is used here with the same shared stream reader the website uses.
 */
export const streamCoachReply = (opts: Pick<CoachStreamOptions, 'body' | 'signal' | 'idleMs' | 'onMeta' | 'onDelta' | 'onDone'>) =>
  streamCoach({
    ...opts,
    fetchImpl: (url, init) => streamingFetch(url, init),
    url: `${API_URL}/api/ai/coach/stream`,
    headers: streamAuthHeaders(),
  });
