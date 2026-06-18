import axios from 'axios';
import {
  SyncConfig,
  SyncStatus,
  SyncRecord,
  ConflictFile,
  ConflictDiff,
  FileHistoryResult,
  FileVersion,
  DiffResult,
  RollbackResult,
  HistoryStats,
  CleanupResult
} from './types';

const api = axios.create({
  baseURL: '/api',
  timeout: 10000
});

export const configApi = {
  get: () => api.get<SyncConfig>('/config').then(r => r.data),
  update: (config: SyncConfig) => api.put<SyncConfig>('/config', config).then(r => r.data),
  restart: () => api.post('/config/restart').then(r => r.data)
};

export const syncApi = {
  getStatus: () => api.get<SyncStatus>('/sync/status').then(r => r.data),
  start: () => api.post<SyncStatus>('/sync/start').then(r => r.data),
  stop: () => api.post<SyncStatus>('/sync/stop').then(r => r.data),
  syncNow: () => api.post<SyncStatus>('/sync/sync').then(r => r.data)
};

export const conflictsApi = {
  getAll: (all = false) => api.get<ConflictFile[]>(`/conflicts?all=${all}`).then(r => r.data),
  getById: (id: string) => api.get<ConflictFile>(`/conflicts/${id}`).then(r => r.data),
  getDiff: (id: string) => api.get<ConflictDiff>(`/conflicts/${id}/diff`).then(r => r.data),
  resolve: (id: string, resolution: 'source' | 'target' | 'merge', mergedContent?: string) =>
    api.post(`/conflicts/${id}/resolve`, { resolution, mergedContent }).then(r => r.data)
};

export const recordsApi = {
  getAll: (limit?: number) =>
    api.get<SyncRecord[]>(`/records${limit ? `?limit=${limit}` : ''}`).then(r => r.data),
  getRecent: (limit?: number) =>
    api.get<SyncRecord[]>(`/records/recent${limit ? `?limit=${limit}` : ''}`).then(r => r.data)
};

export const historyApi = {
  getStats: () => api.get<HistoryStats>('/history/stats').then(r => r.data),
  cleanup: () => api.post<CleanupResult>('/history/cleanup').then(r => r.data),
  getFileHistory: (
    filePath: string,
    options?: { startTime?: number; endTime?: number; limit?: number; offset?: number }
  ) => {
    const params = new URLSearchParams();
    params.append('filePath', filePath);
    if (options?.startTime !== undefined) params.append('startTime', String(options.startTime));
    if (options?.endTime !== undefined) params.append('endTime', String(options.endTime));
    if (options?.limit !== undefined) params.append('limit', String(options.limit));
    if (options?.offset !== undefined) params.append('offset', String(options.offset));
    return api.get<FileHistoryResult>(`/history/file?${params.toString()}`).then(r => r.data);
  },
  getVersion: (filePath: string, versionId: string) =>
    api.get<FileVersion>(`/history/file/${encodeURIComponent(filePath)}/version/${versionId}`).then(r => r.data),
  getVersionContent: (filePath: string, versionId: string) =>
    api.get<string>(`/history/file/${encodeURIComponent(filePath)}/version/${versionId}/content`, {
      responseType: 'text'
    }).then(r => r.data),
  getDiff: (
    filePath: string,
    options: { version1: string; version2?: string; compareWithCurrent?: boolean; side?: 'source' | 'target' }
  ) => {
    const params = new URLSearchParams();
    params.append('version1', options.version1);
    if (options.version2) params.append('version2', options.version2);
    if (options.compareWithCurrent) params.append('compareWithCurrent', 'true');
    if (options.side) params.append('side', options.side);
    return api.get<DiffResult>(`/history/file/${encodeURIComponent(filePath)}/diff?${params.toString()}`).then(r => r.data);
  },
  rollback: (filePath: string, versionId: string) =>
    api.post<RollbackResult>(`/history/file/${encodeURIComponent(filePath)}/rollback/${versionId}`).then(r => r.data)
};

export function createEventSource(): EventSource {
  return new EventSource('/api/sync/events');
}
