import { useEffect, useState } from 'react';
import { getSupabaseClient } from './supabase.ts';

export type LiveTopic = 'listings' | 'activity' | 'messages' | 'notifications' | 'preferences';
export type LiveStatus = 'connecting' | 'live' | 'reconnecting';
type Listener = (topic: LiveTopic | 'refresh', status: LiveStatus) => void;
const listeners = new Set<Listener>();
let stop: (() => void) | undefined;
let status: LiveStatus = 'connecting';

/** One shared socket per signed-in workspace; payloads contain no business data. */
export function observeLiveUpdates(listener: Listener) {
  listeners.add(listener);
  if (!stop) {
    const client = getSupabaseClient();
    const publish = (topic: LiveTopic | 'refresh') => { for (const callback of listeners) callback(topic, status); };
    const channel = client.channel(`mealshare-workspace-${crypto.randomUUID()}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'mealshare_live_signals' }, payload => {
        const topic = (payload.new as { topic?: LiveTopic }).topic;
        if (topic) publish(topic);
      }).subscribe(next => {
        status = next === 'SUBSCRIBED' ? 'live' : next === 'CHANNEL_ERROR' || next === 'TIMED_OUT' || next === 'CLOSED' ? 'reconnecting' : 'connecting';
        publish('refresh'); // recover events missed during connection/reconnection
      });
    const refresh = () => { if (document.visibilityState !== 'hidden') publish('refresh'); };
    const timer = window.setInterval(refresh, 30000); // reconciliation/fallback when sockets are unavailable
    window.addEventListener('online', refresh);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    stop = () => {
      window.clearInterval(timer);
      window.removeEventListener('online', refresh);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
      void client.removeChannel(channel);
      status = 'connecting';
    };
  }
  listener('refresh', status);
  return () => { listeners.delete(listener); if (!listeners.size) { stop?.(); stop = undefined; } };
}

export function useLiveUpdates(topics: readonly LiveTopic[]) {
  const [revision, setRevision] = useState(0);
  const [connection, setConnection] = useState<LiveStatus>('connecting');
  const key = topics.join(',');
  useEffect(() => {
    let timer: number | undefined;
    const unsubscribe = observeLiveUpdates((topic, next) => {
      setConnection(next);
      if (topic !== 'refresh' && !key.split(',').includes(topic)) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setRevision(value => value + 1), 180);
    });
    return () => { unsubscribe(); window.clearTimeout(timer); };
  }, [key]);
  return { revision, connection };
}
