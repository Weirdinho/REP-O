import React from 'react';
import { passwordChecks } from '../../utils/password';

// Plates from the collar outwards: [distance from the bar's centre, half height].
const PLATES: Array<[number, number]> = [[34, 15], [42, 12], [50, 9]];

/** The password rule as a barbell: each requirement met slides a plate onto both sides. The text carries the same information. */
export const PasswordBarbell: React.FC<{ value: string; /** Set where the page follows the theme; the sign-in screens are always dark. */ themed?: boolean }> = ({ value, themed }) => {
  const checks = passwordChecks(value);
  const loaded = checks.filter((c) => c.met).length;
  return (
    <div className="flex items-center gap-3 px-1">
      <svg viewBox="0 0 132 34" className="h-[27px] w-[104px] shrink-0" aria-hidden="true">
        <rect x="2" y="15.5" width="128" height="3" rx="1.5" fill="#59625B" />
        {[-1, 1].map((side) => (
          <g key={side}>
            <rect x={66 + side * 28 - 1.5} y="11" width="3" height="12" rx="1.5" fill="#929B94" />
            {PLATES.map(([x, half], i) => (
              <g key={i}>
                <rect x={66 + side * x - 3} y={17 - half} width="6" height={half * 2} rx="2" fill="none" stroke="#3A423C" />
                <rect
                  x={66 + side * x - 3}
                  y={17 - half}
                  width="6"
                  height={half * 2}
                  rx="2"
                  fill="#B7F36B"
                  className="transition-[transform,opacity] duration-300 ease-out motion-reduce:transition-none"
                  style={{ opacity: i < loaded ? 1 : 0, transform: `translateX(${i < loaded ? 0 : side * 16}px)` }}
                />
              </g>
            ))}
          </g>
        ))}
      </svg>
      <ul className="flex flex-wrap gap-x-2.5 gap-y-0.5 text-[13px]" aria-label="Password requirements">
        {checks.map((c) => (
          <li key={c.id} className={`transition-colors ${c.met ? `font-semibold ${themed ? 'text-[#3d6b0f] dark:text-[#B7F36B]' : 'text-[#B7F36B]'}` : themed ? 'text-[#5A635C] dark:text-[#A3ACA5]' : 'text-[#A3ACA5]'}`}>
            {c.label}
            <span className="sr-only">{c.met ? ' (met)' : ' (not met yet)'}</span>
          </li>
        ))}
      </ul>
    </div>
  );
};
