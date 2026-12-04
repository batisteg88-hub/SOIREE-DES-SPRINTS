'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

type FloatColor = 'red' | 'blue' | 'white';

function CrawlSwimmer({
  direction,
  stroking,
}: {
  direction: 'down' | 'up';
  stroking: boolean;
}) {
  return (
    <div
      className={cn(
        'lane-swimmer relative h-11 w-7 drop-shadow-[0_2px_6px_rgba(15,23,42,0.45)] transition-transform duration-300 ease-out',
        stroking && 'lane-swimmer--stroking',
        // SVG head is drawn at the top: flip only when swimming down the page
        direction === 'down' && 'rotate-180'
      )}
    >
      <svg viewBox="0 0 28 44" className="h-full w-full overflow-visible" aria-hidden>
        {/* Near arm (behind body) */}
        <g className="lane-swimmer__arm lane-swimmer__arm--back">
          <path
            d="M14 16 C10 12 6 8 5 4 C4.4 2 6 1.5 7 3 C9 7 12 12 14 16"
            fill="none"
            stroke="#0ea5e9"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <circle cx="5.2" cy="2.8" r="1.6" fill="#38bdf8" />
        </g>

        {/* Legs */}
        <g className="lane-swimmer__leg lane-swimmer__leg--l">
          <path d="M14 30 L11 40 L10 43" fill="none" stroke="#0369a1" strokeWidth="2.1" strokeLinecap="round" />
        </g>
        <g className="lane-swimmer__leg lane-swimmer__leg--r">
          <path d="M14 30 L17 40 L18 43" fill="none" stroke="#0284c7" strokeWidth="2.1" strokeLinecap="round" />
        </g>

        {/* Torso + swim cap silhouette */}
        <ellipse cx="14" cy="22" rx="4.2" ry="9.5" fill="#0284c7" />
        <ellipse cx="14" cy="10.5" rx="3.4" ry="3.8" fill="#0ea5e9" />
        <path d="M11 9.2 C12 7.4 16 7.4 17 9.2" fill="none" stroke="#0369a1" strokeWidth="1.2" strokeLinecap="round" />

        {/* Far arm (in front) */}
        <g className="lane-swimmer__arm lane-swimmer__arm--front">
          <path
            d="M14 16 C18 12 22 8 23 4 C23.6 2 22 1.5 21 3 C19 7 16 12 14 16"
            fill="none"
            stroke="#38bdf8"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <circle cx="22.8" cy="2.8" r="1.7" fill="#7dd3fc" />
        </g>

        {/* Tiny splash / wake when stroking */}
        {stroking && (
          <g className="opacity-70">
            <circle cx="8" cy="18" r="1.1" fill="#bae6fd" className="lane-swimmer__bubble" />
            <circle cx="20" cy="24" r="0.9" fill="#e0f2fe" className="lane-swimmer__bubble lane-swimmer__bubble--delay" />
          </g>
        )}
      </svg>
    </div>
  );
}

/** Competition-style lane rope + crawl swimmer tracking scroll on the homepage. */
export function LaneLineScroll({ className }: { className?: string }) {
  const [progress, setProgress] = useState(0);
  const [visible, setVisible] = useState(false);
  const [direction, setDirection] = useState<'down' | 'up'>('down');
  const [stroking, setStroking] = useState(false);
  const lastY = useRef(0);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    lastY.current = window.scrollY;

    const onScroll = () => {
      const doc = document.documentElement;
      const y = window.scrollY;
      const max = Math.max(1, doc.scrollHeight - window.innerHeight);
      const p = Math.min(1, Math.max(0, y / max));
      setProgress(p);
      setVisible(y > 24 && p < 0.998);

      const delta = y - lastY.current;
      if (Math.abs(delta) > 1) {
        setDirection(delta > 0 ? 'down' : 'up');
        setStroking(true);
        if (idleTimer.current) clearTimeout(idleTimer.current);
        idleTimer.current = setTimeout(() => setStroking(false), 180);
      }
      lastY.current = y;
    };

    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (idleTimer.current) clearTimeout(idleTimer.current);
    };
  }, []);

  // ~25m rope: red end zones (first/last 5), red every 5m, else blue/white discs
  const floats = useMemo(() => {
    const count = 26;
    return Array.from({ length: count }, (_, i) => {
      const meter = i;
      const inEndZone = meter < 5 || meter >= count - 5;
      const everyFive = meter > 0 && meter % 5 === 0;
      const isRed = inEndZone || everyFive;
      const isBlue = !isRed && meter % 2 === 0;
      const color: FloatColor = isRed ? 'red' : isBlue ? 'blue' : 'white';
      return { key: i, color };
    });
  }, []);

  return (
    <aside
      aria-hidden
      className={cn(
        'pointer-events-none fixed left-1.5 sm:left-3 md:left-5 top-1/2 z-40 -translate-y-1/2 transition-opacity duration-500',
        visible ? 'opacity-100' : 'opacity-0',
        className
      )}
    >
      <div className="relative flex h-[min(72vh,580px)] w-5 flex-col items-center md:w-6">
        {/* Soft pool-water wash so the rope sits in the page */}
        <div className="absolute -inset-x-3 inset-y-0 rounded-full bg-gradient-to-b from-sky-500/10 via-blue-600/5 to-sky-500/10 blur-[2px]" />

        {/* Tension cable */}
        <div className="absolute inset-y-2 left-1/2 w-[1.5px] -translate-x-1/2 rounded-full bg-slate-500/50 shadow-[0_0_8px_rgba(14,165,233,0.25)]" />

        {/* Anchors */}
        <div className="absolute top-0 left-1/2 z-20 h-2.5 w-2.5 -translate-x-1/2 rounded-full border border-slate-400/60 bg-slate-700 shadow" />
        <div className="absolute bottom-0 left-1/2 z-20 h-2.5 w-2.5 -translate-x-1/2 rounded-full border border-slate-400/60 bg-slate-700 shadow" />

        <div className="relative z-10 flex h-full w-full flex-col justify-between py-3">
          {floats.map((f, i) => (
            <span
              key={f.key}
              className={cn(
                'lane-float mx-auto block shrink-0 rounded-[3px]',
                'h-[7px] w-[14px] md:h-2 md:w-4',
                f.color === 'red' && 'bg-gradient-to-b from-red-400 to-red-600 shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_1px_2px_rgba(127,29,29,0.35)]',
                f.color === 'blue' && 'bg-gradient-to-b from-sky-400 to-blue-600 shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_1px_2px_rgba(30,64,175,0.3)]',
                f.color === 'white' && 'bg-gradient-to-b from-white to-slate-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_1px_2px_rgba(15,23,42,0.2)]'
              )}
              style={{
                transform: `translateX(${i % 2 === 0 ? -0.5 : 0.5}px) rotate(${i % 2 === 0 ? -4 : 4}deg)`,
              }}
            />
          ))}
        </div>

        {/* Crawl swimmer = scroll position */}
        <div
          className="absolute left-1/2 z-30 -translate-x-1/2 will-change-transform"
          style={{
            top: `calc(${progress * 100}% - 22px)`,
            transition: stroking ? 'top 80ms linear' : 'top 220ms ease-out',
          }}
        >
          <CrawlSwimmer direction={direction} stroking={stroking} />
        </div>
      </div>
    </aside>
  );
}
