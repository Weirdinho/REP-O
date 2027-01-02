/**
 * The app's own photographs. Each comes with a preview of a few bytes that is part of the code: it is drawn at once, soft because it is enlarged, and
 * the photo appears over it when it has arrived. To add one: a 640 and a 1200 pixel wide WebP, and a 20 pixel wide WebP as the preview.
 */
import type { CSSProperties } from 'react';
import rack from '../assets/auth/rack.webp';
import dumbbells from '../assets/auth/dumbbells.webp';
import gymSmall from '../assets/covers/gym-640.webp';
import gym from '../assets/covers/gym-1200.webp';
import homeSmall from '../assets/covers/home-640.webp';
import home from '../assets/covers/home-1200.webp';

export interface Photo { src: string; srcSet?: string; style: CSSProperties }
const under = (preview: string): CSSProperties => ({ backgroundImage: `url("${preview}")`, backgroundSize: 'cover', backgroundPosition: 'center' });

/** Spread onto an <img>: src, srcSet and the preview behind it. */
export const PHOTOS = {
  rack: { src: rack, style: under('data:image/webp;base64,UklGRmIAAABXRUJQVlA4IFYAAACQAwCdASoUAAsAPwFqrE8rJiQiMAgBYCAJZQAASm5R9yf6G8wAAP7ScXm1e9CAEtGcU6uj1vj7BJuDsAmUzShjlAnhc3+/ajsMxjKPwdPk4950OAAAAA==') },
  dumbbells: { src: dumbbells, style: under('data:image/webp;base64,UklGRl4AAABXRUJQVlA4IFIAAADwAwCdASoUAA8APwFqrE6rJiQiMAgBYCAJZwAAW+pM1NXVflgSHEQAAP7wvfwpyTEtXkpdMw+3bPe9Opy7yDSSQ1m3qZ6LMxuTmvj+Bo1eLgAA') },
  gym: { src: gym, srcSet: `${gymSmall} 640w, ${gym} 1200w`, style: under('data:image/webp;base64,UklGRl4AAABXRUJQVlA4IFIAAADwAwCdASoUAA8APwFqrU8rJiQiMAgBYCAJZwAAW+pM1NXVggsFnGhAAP7wvfwpyTEtXkpdMw+3bPe9Opy7yDSSQ1m1y6YJMBm3j3U3OvyA3MgA') },
  home: { src: home, srcSet: `${homeSmall} 640w, ${home} 1200w`, style: under('data:image/webp;base64,UklGRnoAAABXRUJQVlA4IG4AAAAQBACdASoUAA8APwFqrE8rJaQiMAgBYCAJYwAAQqUoSCaxu/iuAN8xAAD+rLhIlA12w/dpTeNqMEdHFHuUM919vDkaUYG3dnvpvzdM+W9OZsw+ZlriTswSPe2ZLSH2t/K0UbzuEuwdDoTw1gQAAA==') },
} satisfies Record<string, Photo>;
