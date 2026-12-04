'use client';

import { useState, useEffect, useCallback } from 'react';
import { Card } from '@/components/ui/card';

interface TimeLeft {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

export function CountdownTimer({ targetDate }: { targetDate: string }) {
  const [timeLeft, setTimeLeft] = useState<TimeLeft>({ days: 0, hours: 0, minutes: 0, seconds: 0 });
  const [isExpired, setIsExpired] = useState(false);
  const [isMounted, setIsMounted] = useState(false);

  const calculateTimeLeft = useCallback(() => {
    if (!targetDate) return { days: 0, hours: 0, minutes: 0, seconds: 0 };
    
    const targetTime = new Date(targetDate).getTime();
    const now = new Date().getTime();
    
    if (isNaN(targetTime)) return { days: 0, hours: 0, minutes: 0, seconds: 0 };

    const difference = targetTime - now;
    
    if (difference <= 0) {
      setIsExpired(true);
      return { days: 0, hours: 0, minutes: 0, seconds: 0 };
    }

    setIsExpired(false);
    return {
      days: Math.floor(difference / (1000 * 60 * 60 * 24)),
      hours: Math.floor((difference / (1000 * 60 * 60)) % 24),
      minutes: Math.floor((difference / 1000 / 60) % 60),
      seconds: Math.floor((difference / 1000) % 60),
    };
  }, [targetDate]);

  useEffect(() => {
    setIsMounted(true);
    // Calcul immédiat pour éviter le 00 flash
    setTimeLeft(calculateTimeLeft());

    const timer = setInterval(() => {
      const nextTime = calculateTimeLeft();
      setTimeLeft(nextTime);
    }, 1000);

    return () => clearInterval(timer);
  }, [calculateTimeLeft]);

  // Squelette de chargement pendant l'hydratation
  if (!isMounted) {
    return (
      <div className="flex gap-2 md:gap-4 animate-pulse">
        {[1, 2, 3, 4].map(i => (
          <div key={i} className="w-14 h-14 md:w-16 md:h-16 bg-white/10 rounded-xl" />
        ))}
      </div>
    );
  }

  if (isExpired) {
    return (
      <div className="bg-emerald-500/20 backdrop-blur-sm border border-emerald-500/50 rounded-2xl p-4 md:px-8">
        <p className="text-lg md:text-xl font-black text-emerald-400 uppercase tracking-tighter">Événement en cours ! 🏊‍♂️</p>
      </div>
    );
  }

  const TimeBlock = ({ value, label }: { value: number; label: string }) => (
    <div className="flex flex-col items-center">
      <Card className="w-14 h-14 md:w-16 md:h-16 flex items-center justify-center bg-white/10 border-white/20 backdrop-blur-md shadow-xl mb-2 rounded-xl">
        <span className="text-xl md:text-2xl font-black text-white tabular-nums">
          {value.toString().padStart(2, '0')}
        </span>
      </Card>
      <span className="text-[8px] md:text-[10px] uppercase tracking-widest font-black text-white/50">
        {label}
      </span>
    </div>
  );

  return (
    <div className="animate-in fade-in slide-in-from-bottom-2 duration-700">
      <div className="flex gap-2 md:gap-4 justify-center">
        <TimeBlock value={timeLeft.days} label="Jours" />
        <TimeBlock value={timeLeft.hours} label="Heures" />
        <TimeBlock value={timeLeft.minutes} label="Min" />
        <TimeBlock value={timeLeft.seconds} label="Sec" />
      </div>
    </div>
  );
}
