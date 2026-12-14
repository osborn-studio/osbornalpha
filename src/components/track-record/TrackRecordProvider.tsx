'use client';

import { createContext, useContext, type ReactNode } from 'react';

const TrackRecordContext = createContext(false);

export function TrackRecordProvider({ enabled, children }: { enabled: boolean; children?: ReactNode }) {
  return <TrackRecordContext.Provider value={enabled}>{children}</TrackRecordContext.Provider>;
}

export function useTrackRecordEnabled() {
  return useContext(TrackRecordContext);
}
