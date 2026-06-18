export interface SyncConfig {
  sourceDir: string;
  targetDir: string;
  syncInterval: number;
  ignoredPatterns: string[];
  autoResolve: boolean;
  conflictStrategy: 'latest' | 'source' | 'target' | 'manual';
  historyRetentionDays: number;
  maxVersionsPerFile: number;
}

export interface FileState {
  path: string;
  hash: string;
  size: number;
  mtime: number;
  source: 'source' | 'target';
}

export interface SyncRecord {
  id: string;
  timestamp: number;
  action: 'copy' | 'delete' | 'update' | 'conflict';
  filePath: string;
  source: 'source' | 'target';
  status: 'success' | 'failed' | 'pending';
  message?: string;
}

export interface ConflictFile {
  id: string;
  filePath: string;
  sourceVersion: FileState;
  targetVersion: FileState;
  detectedAt: number;
  resolved: boolean;
  resolution?: 'source' | 'target' | 'merge';
  resolvedAt?: number;
}

export interface DiffLine {
  type: 'added' | 'removed' | 'unchanged';
  content: string;
  lineNumber: number;
}

export interface DiffResult {
  additions: number;
  removals: number;
  lines: DiffLine[];
}

export interface SideBySideLine {
  content: string;
  type: string;
  lineNumber: number;
}

export interface ConflictDiff {
  conflict: ConflictFile;
  sourceContent: string;
  targetContent: string;
  diff: DiffResult;
  sideBySide: {
    left: SideBySideLine[];
    right: SideBySideLine[];
  };
}

export interface SyncStatus {
  isRunning: boolean;
  sourceDir: string;
  targetDir: string;
  lastSyncTime: number;
  pendingSyncCount: number;
  conflictCount: number;
  totalFiles: number;
  recentRecords: SyncRecord[];
}

export interface FileVersion {
  id: string;
  filePath: string;
  hash: string;
  size: number;
  mtime: number;
  timestamp: number;
  source: 'source' | 'target';
  action: 'create' | 'update' | 'delete' | 'rollback';
  syncedFrom?: 'source' | 'target';
  contentStored: boolean;
}

export interface FileHistoryResult {
  versions: FileVersion[];
  total: number;
}

export interface RollbackResult {
  success: boolean;
  versionId: string;
  filePath: string;
  message: string;
}

export interface HistoryStats {
  totalFiles: number;
  totalVersions: number;
  totalSizeBytes: number;
}

export interface CleanupResult {
  totalRemoved: number;
  filesProcessed: number;
}
