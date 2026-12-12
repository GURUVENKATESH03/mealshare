# Database action toast plan

**Goal:** Show compact, dismissible success/error notifications like the supplied reference after user actions.

1. Add a small shared toast store and accessible viewport: white card, outlined status icon, shadow, close button, five-second dismissal paused during hover/focus/hidden tabs, responsive bottom-left placement, and reduced-motion support.
2. Use the Supabase client's supported custom fetch hook to report known interactive mutation RPCs consistently. Keep reads, realtime reconciliation, automatic read markers, and recurring position writes quiet. Respect semantic handover failures, backend errors, transport failures, and legacy RPC fallback.
3. Mount the viewport once outside route changes; add explicit feedback for clipboard and user-driven location controls. Preserve contextual form errors.
4. Check mutation feedback with focused tests and verify real app save/error/dismiss/expiry/mobile behavior in a controlled browser. Run TypeScript and production build.
