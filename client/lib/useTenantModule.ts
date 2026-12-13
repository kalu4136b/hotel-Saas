'use client';

import { useState, useEffect } from 'react';
import { getTenantModules } from './permissions';

/**
 * Reactively checks whether the active tenant has a given module flag enabled.
 * Safe for Next.js SSR/hydration and automatically updates when DashboardLayout
 * refreshes the tenant profile via /api/auth/me.
 */
export function useTenantModule(moduleId: string): boolean {
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    const sync = () => {
      setEnabled(getTenantModules().includes(moduleId));
    };

    sync();

    const handleModulesUpdated = (event: Event) => {
      const custom = event as CustomEvent<string[] | undefined>;
      if (Array.isArray(custom.detail)) {
        setEnabled(custom.detail.includes(moduleId));
      } else {
        sync();
      }
    };

    window.addEventListener('tenant-modules-updated', handleModulesUpdated);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('tenant-modules-updated', handleModulesUpdated);
      window.removeEventListener('storage', sync);
    };
  }, [moduleId]);

  return enabled;
}
