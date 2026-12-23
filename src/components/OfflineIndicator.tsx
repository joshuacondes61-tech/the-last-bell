import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export function OfflineIndicator({ compact = false }: { compact?: boolean }) {
  const isOnline = useOnlineStatus();

  if (isOnline) {
    return null;
  }

  if (compact) return <span role="status" title="Offline solo mode" aria-label="Offline solo mode" className="p-1 rounded bg-black/60 text-amber-300"><WifiOff className="w-3.5 h-3.5" /></span>;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 px-3 py-1.5 bg-[#1a130b]/95 border border-amber-500/40 text-xs text-amber-200 shadow-xl"
    >
      <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
      <span>Offline Mode — Solo play &amp; cached assets active</span>
    </div>
  );
}
