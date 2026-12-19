import { useEffect, useState } from 'react';
import { getSupabaseClient } from './supabase.ts';

const closed = { recovery: false, incidents: false, roleSwitch: false, publishing: false };

export function usePilotCapabilities() {
  const [capabilities, setCapabilities] = useState(closed);
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const { data, error } = await getSupabaseClient().rpc('mealshare_pilot_capabilities_v1');
        if (!active || error || !data) return;
        setCapabilities({
          recovery: data.recovery === true, incidents: data.incidents === true,
          roleSwitch: data.role_switch === true, publishing: data.publishing === true,
        });
      } catch { /* Keep unavailable actions closed. */ }
    }
    void load();
    return () => { active = false; };
  }, []);
  return capabilities;
}
