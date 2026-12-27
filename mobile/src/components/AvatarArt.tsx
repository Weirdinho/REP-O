import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { FALLBACK_AVATAR_ID, avatarById, type AvatarShape } from '@shared/data/avatars.ts';

const render = (s: AvatarShape, key: number): React.ReactElement => {
  const a = s.a as any;
  switch (s.t) {
    case 'circle': return <Circle key={key} {...a} />;
    case 'rect': return <Rect key={key} {...a} />;
    case 'ellipse': return <Ellipse key={key} {...a} />;
    case 'path': return <Path key={key} {...a} />;
    default: return <G key={key} {...a}>{(s.c ?? []).map(render)}</G>;
  }
};

/** The gallery avatar's artwork, drawn from the same shape data the website uses. Unknown ids fall back to the default design. */
export const AvatarArt: React.FC<{ id: string; size: number }> = React.memo(({ id, size }) => {
  const d = avatarById(id) ?? avatarById(FALLBACK_AVATAR_ID)!;
  const gid = `bg-${d.id}`;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={size} height={size} viewBox="0 0 96 96">
        <Defs>
          <LinearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={d.bg[0]} />
            <Stop offset="1" stopColor={d.bg[1]} />
          </LinearGradient>
        </Defs>
        <Rect width={96} height={96} fill={`url(#${gid})`} />
        {d.shapes.map(render)}
        <Ellipse cx={30} cy={14} rx={40} ry={18} fill="#fff" opacity={0.06} />
      </Svg>
    </View>
  );
});
