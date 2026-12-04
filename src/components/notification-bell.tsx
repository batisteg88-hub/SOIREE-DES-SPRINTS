'use client';

import { Bell } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { useLinkedProfile } from '@/hooks/use-linked-profile';
import { useAppNotifications } from '@/hooks/use-app-notifications';
import { cn } from '@/lib/utils';

export function NotificationBell() {
  const { isAuthenticated, user } = useLinkedProfile();
  const { notifications, unreadCount, markRead, markAllRead } = useAppNotifications(
    isAuthenticated ? user?.uid || null : null
  );

  if (!isAuthenticated) return null;

  return (
    <Popover>
      <TooltipProvider delayDuration={400}>
        <Tooltip>
          <TooltipTrigger asChild>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                data-testid="notification-bell"
                aria-label={
                  unreadCount > 0
                    ? `Notifications (${unreadCount} non lues)`
                    : 'Notifications'
                }
                className={cn(
                  'relative h-9 px-2.5 border',
                  unreadCount > 0
                    ? 'text-amber-300 hover:bg-amber-400/10 border-amber-400/30'
                    : 'text-slate-300 hover:bg-slate-700 hover:text-white border-slate-600'
                )}
              >
                <Bell className="w-4 h-4 md:w-5 md:h-5" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-amber-400 text-slate-900 text-[10px] font-black flex items-center justify-center">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </Button>
            </PopoverTrigger>
          </TooltipTrigger>
          <TooltipContent side="bottom">
            <p>Notifications</p>
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>

      <PopoverContent align="end" className="w-80 p-0 overflow-hidden border-slate-200 shadow-xl">
        <div className="bg-slate-900 px-4 py-3 text-white flex items-center justify-between gap-2">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-amber-300/90">
              Alertes
            </p>
            <p className="font-black uppercase tracking-tight text-sm mt-0.5">Notifications</p>
          </div>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => void markAllRead()}
              className="text-[10px] font-bold uppercase tracking-wider text-slate-300 hover:text-white"
            >
              Tout lire
            </button>
          )}
        </div>
        <div className="max-h-80 overflow-y-auto">
          {notifications.length === 0 ? (
            <div className="p-4 text-center space-y-1">
              <p className="text-sm text-slate-600 font-semibold">Aucune notification pour l’instant.</p>
              <p className="text-xs text-slate-500">
                Les confirmations de demandes d’engagement apparaissent ici.
              </p>
            </div>
          ) : (
            <ul className="divide-y">
              {notifications.slice(0, 20).map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => {
                      if (!n.read) void markRead(n.id);
                    }}
                    className={cn(
                      'w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors',
                      !n.read && 'bg-amber-50/60'
                    )}
                  >
                    <p className="text-xs font-black uppercase tracking-wide text-slate-800">
                      {n.title}
                    </p>
                    <p className="text-sm text-slate-600 mt-0.5">{n.body}</p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
