import React from 'react';

interface BrandLogoProps {
  compact?: boolean;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ compact = false }) => {
  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 select-none">
      <svg
        width="26"
        height="26"
        viewBox="0 0 32 32"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="32" height="32" rx="8" className="fill-[#111412] dark:fill-[#151917]" />
        <rect
          x="1"
          y="1"
          width="30"
          height="30"
          rx="7"
          className="stroke-black/15 dark:stroke-white/10"
          strokeWidth="1"
        />
        <circle cx="16" cy="8.5" r="2.2" fill="#F4F6F2" />
        <path d="M16 11.2V19.2" stroke="#F4F6F2" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M8.5 13.5L16 12.2L23.5 13.5" stroke="#B7F36B" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M16 19.2L11.5 25.5" stroke="#F4F6F2" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M16 19.2L20.5 25.5" stroke="#F4F6F2" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
      {!compact && (
        <span className="font-display text-lg font-bold tracking-tight text-[#111412] dark:text-[#F4F6F2]">
          REPWISE
        </span>
      )}
    </span>
  );
};
