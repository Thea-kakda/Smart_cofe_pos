import React, { useEffect, useState } from 'react';
import { Wifi, WifiOff, RefreshCw } from 'lucide-react';
import { productionStream } from '../../lib/api/production-stream';
import { RealtimeConnectionStatus } from '../../types/stream';
import { useLocale } from '../../lib/i18n/locale-provider';

/**
 * Live status of the real STOMP production stream (Checkpoint 13). Reads the
 * singleton client's connection state — no mock. Clicking forces a clean
 * reconnect (drop + re-dial) so an operator can recover a wedged socket.
 */
export const RealtimeConnectionBadge: React.FC = () => {
  const { t } = useLocale();
  const [status, setStatus] = useState<RealtimeConnectionStatus>(productionStream.getStatus());

  useEffect(() => productionStream.onStatusChange(setStatus), []);

  const handleReconnect = () => {
    productionStream.disconnect();
    productionStream.connect();
  };

  const getStatusDisplay = () => {
    switch (status) {
      case 'CONNECTED':
        return {
          icon: <Wifi className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />,
          text: t('realtime.connected'),
          badgeClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
          dotClass: 'bg-emerald-500 animate-pulse',
        };
      case 'CONNECTING':
      case 'RECONNECTING':
        return {
          icon: <RefreshCw className="w-3.5 h-3.5 text-primary animate-spin" />,
          text: t('realtime.connecting'),
          badgeClass: 'bg-primary/15 text-primary border-primary/30',
          dotClass: 'bg-primary',
        };
      case 'POLLING_FALLBACK':
        return {
          icon: <RefreshCw className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />,
          text: t('realtime.polling'),
          badgeClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
          dotClass: 'bg-amber-500',
        };
      case 'DISCONNECTED':
      default:
        return {
          icon: <WifiOff className="w-3.5 h-3.5 text-destructive" />,
          text: t('realtime.disconnected'),
          badgeClass: 'bg-destructive/15 text-destructive border-destructive/30',
          dotClass: 'bg-destructive',
        };
    }
  };

  const current = getStatusDisplay();

  return (
    <button
      type="button"
      onClick={handleReconnect}
      title={t('realtime.reconnectHint')}
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-all hover:opacity-85 active:scale-95 ${current.badgeClass}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${current.dotClass}`} />
      {current.icon}
      <span className="hidden sm:inline">{current.text}</span>
    </button>
  );
};
