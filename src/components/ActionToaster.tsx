import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { CircleCheck, CircleAlert, X } from 'lucide-react';
import { actionToast, getActionToasts, getServerToasts, subscribeActionToasts, type ActionToast } from '../services/actionToasts.ts';

function ToastCard({ toast, hidden }: { toast: ActionToast; hidden: boolean }) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const remaining = useRef(5000);
  const paused = hidden || hovered || focused;
  useEffect(() => { remaining.current = 5000; }, [toast.createdAt]);
  useEffect(() => {
    if (paused) return;
    const started = Date.now();
    const timer = window.setTimeout(() => actionToast.dismiss(toast.id), remaining.current);
    return () => { window.clearTimeout(timer); remaining.current = Math.max(0, remaining.current - (Date.now() - started)); };
  }, [paused, toast.id, toast.createdAt]);
  const Icon = toast.type === 'success' ? CircleCheck : CircleAlert;
  return <div className="action-toast flex min-h-12 items-center gap-3 rounded-xl border border-black/5 bg-white py-1 pl-3.5 pr-1.5 text-[#292929] shadow-[0_4px_16px_rgba(0,0,0,0.22)]"
    onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)} onFocusCapture={() => setFocused(true)} onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false); }}>
    <Icon aria-hidden="true" size={21} strokeWidth={1.8} className={`shrink-0 ${toast.type === 'success' ? 'text-[#008660]' : 'text-paprika'}`} />
    <p role={toast.type === 'error' ? 'alert' : 'status'} aria-atomic="true" className="min-w-0 flex-1 break-words text-sm leading-5">{toast.message}</p>
    <button type="button" onClick={() => actionToast.dismiss(toast.id)} aria-label="Dismiss notification" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[#555] hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-basil"><X size={18} strokeWidth={1.8} aria-hidden="true" /></button>
  </div>;
}

export function ActionToaster() {
  const toasts = useSyncExternalStore(subscribeActionToasts, getActionToasts, getServerToasts);
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const update = () => setHidden(document.visibilityState === 'hidden');
    update(); document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);
  if (typeof document === 'undefined') return null;
  return createPortal(<section aria-label="Action notifications" className="pointer-events-none fixed bottom-[max(1.5rem,env(safe-area-inset-bottom))] left-4 right-4 z-[10000] flex flex-col gap-3 sm:bottom-8 sm:left-8 sm:right-auto sm:w-[380px]">
    {toasts.map(toast => <div key={toast.id} className="pointer-events-auto"><ToastCard toast={toast} hidden={hidden} /></div>)}
  </section>, document.body);
}
