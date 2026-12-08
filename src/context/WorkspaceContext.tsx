import React, { createContext, useContext, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { getActiveApiMode, setApiModeOverride, type ApiMode } from '@/config/env';
import type { RegionFilter } from '@/types/domain';

interface WorkspaceContextValue {
  selectedProductId: string;
  setSelectedProductId: (id: string) => void;
  regionFilter: RegionFilter;
  setRegionFilter: (region: RegionFilter) => void;
  apiMode: ApiMode;
  switchApiMode: (mode: ApiMode) => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | undefined>(undefined);

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [selectedProductId, setSelectedProductId] = useState<string>('prod-aquapure-500');
  const [regionFilter, setRegionFilter] = useState<RegionFilter>('EU');
  const [apiMode, setApiMode] = useState<ApiMode>(getActiveApiMode);

  const switchApiMode = (mode: ApiMode) => {
    setApiModeOverride(mode);
    setApiMode(mode);
    queryClient.invalidateQueries();
  };

  return (
    <WorkspaceContext.Provider
      value={{
        selectedProductId,
        setSelectedProductId,
        regionFilter,
        setRegionFilter,
        apiMode,
        switchApiMode,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used within WorkspaceProvider');
  return ctx;
}
