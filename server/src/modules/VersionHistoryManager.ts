import fs from 'fs-extra';
import path from 'path';
import crypto from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import {
  FileVersion,
  FileHistoryIndex,
  HistoryQueryOptions,
  RollbackResult,
  FileState,
  DiffResult
} from '../types';
import { getConfig } from '../utils/storage';
import { readTextFile, writeTextFile } from '../utils/file';
import { DiffComparer } from './DiffComparer';

const HISTORY_DIR = path.join(process.cwd(), 'data', 'history');
const SNAPSHOT_DIR = path.join(HISTORY_DIR, 'snapshots');
const INDEX_DIR = path.join(HISTORY_DIR, 'index');

function getFilePathHash(filePath: string): string {
  return crypto.createHash('md5').update(filePath).digest('hex');
}

function getIndexPath(filePath: string): string {
  const hash = getFilePathHash(filePath);
  return path.join(INDEX_DIR, `${hash}.json`);
}

function getSnapshotDir(filePath: string): string {
  const hash = getFilePathHash(filePath);
  return path.join(SNAPSHOT_DIR, hash);
}

function getSnapshotPath(filePath: string, versionId: string): string {
  return path.join(getSnapshotDir(filePath), `${versionId}.dat`);
}

export class VersionHistoryManager {
  private static initialized = false;

  static async init(): Promise<void> {
    if (this.initialized) return;
    await fs.ensureDir(HISTORY_DIR);
    await fs.ensureDir(SNAPSHOT_DIR);
    await fs.ensureDir(INDEX_DIR);
    this.initialized = true;
  }

  static async saveVersion(
    fileState: FileState,
    action: 'create' | 'update' | 'delete' | 'rollback',
    content?: string,
    syncedFrom?: 'source' | 'target'
  ): Promise<FileVersion | null> {
    await this.init();

    const version: FileVersion = {
      id: uuidv4(),
      filePath: fileState.path,
      hash: fileState.hash,
      size: fileState.size,
      mtime: fileState.mtime,
      timestamp: Date.now(),
      source: fileState.source,
      action,
      syncedFrom,
      contentStored: false
    };

    if (action !== 'delete' && content !== undefined) {
      try {
        const snapshotPath = getSnapshotPath(fileState.path, version.id);
        await fs.ensureDir(path.dirname(snapshotPath));
        await writeTextFile(snapshotPath, content);
        version.contentStored = true;
      } catch (err) {
        console.error(`[VersionHistoryManager] Failed to store snapshot for ${fileState.path}:`, err);
      }
    }

    await this.appendVersionToIndex(fileState.path, version);
    await this.cleanupOldVersions(fileState.path);

    return version;
  }

  private static async appendVersionToIndex(filePath: string, version: FileVersion): Promise<void> {
    const indexPath = getIndexPath(filePath);
    let index: FileHistoryIndex;

    if (await fs.pathExists(indexPath)) {
      index = await fs.readJson(indexPath);
    } else {
      index = {
        filePath,
        versions: [],
        lastUpdated: 0
      };
    }

    index.versions.unshift(version);
    index.lastUpdated = Date.now();

    await fs.ensureDir(path.dirname(indexPath));
    await fs.writeJson(indexPath, index, { spaces: 2 });
  }

  static async getHistoryIndex(filePath: string): Promise<FileHistoryIndex | null> {
    await this.init();
    const indexPath = getIndexPath(filePath);
    if (!(await fs.pathExists(indexPath))) {
      return null;
    }
    return fs.readJson(indexPath);
  }

  static async queryVersions(options: HistoryQueryOptions): Promise<{ versions: FileVersion[]; total: number }> {
    await this.init();
    const index = await this.getHistoryIndex(options.filePath);
    if (!index) {
      return { versions: [], total: 0 };
    }

    let filtered = index.versions;

    if (options.startTime !== undefined) {
      filtered = filtered.filter(v => v.timestamp >= options.startTime!);
    }
    if (options.endTime !== undefined) {
      filtered = filtered.filter(v => v.timestamp <= options.endTime!);
    }

    const total = filtered.length;

    const offset = options.offset || 0;
    const limit = options.limit || 50;
    const paginated = filtered.slice(offset, offset + limit);

    return { versions: paginated, total };
  }

  static async getVersionById(filePath: string, versionId: string): Promise<FileVersion | null> {
    await this.init();
    const index = await this.getHistoryIndex(filePath);
    if (!index) return null;
    return index.versions.find(v => v.id === versionId) || null;
  }

  static async getVersionContent(filePath: string, versionId: string): Promise<string | null> {
    await this.init();
    const version = await this.getVersionById(filePath, versionId);
    if (!version || !version.contentStored) return null;

    const snapshotPath = getSnapshotPath(filePath, versionId);
    if (!(await fs.pathExists(snapshotPath))) return null;

    try {
      return await readTextFile(snapshotPath);
    } catch (err) {
      console.error(`[VersionHistoryManager] Failed to read snapshot ${versionId}:`, err);
      return null;
    }
  }

  static async getVersionDiff(
    filePath: string,
    versionId1: string,
    versionId2: string
  ): Promise<DiffResult | null> {
    const [content1, content2] = await Promise.all([
      this.getVersionContent(filePath, versionId1),
      this.getVersionContent(filePath, versionId2)
    ]);

    if (content1 === null || content2 === null) return null;
    return DiffComparer.compare(content1, content2);
  }

  static async getVersionDiffWithCurrent(
    filePath: string,
    versionId: string,
    currentContent: string
  ): Promise<DiffResult | null> {
    const versionContent = await this.getVersionContent(filePath, versionId);
    if (versionContent === null) return null;
    return DiffComparer.compare(versionContent, currentContent);
  }

  static async rollbackToVersion(
    filePath: string,
    versionId: string
  ): Promise<RollbackResult> {
    await this.init();
    const config = await getConfig();
    const version = await this.getVersionById(filePath, versionId);

    if (!version) {
      return {
        success: false,
        versionId,
        filePath,
        message: 'Version not found'
      };
    }

    if (version.action === 'delete') {
      return {
        success: false,
        versionId,
        filePath,
        message: 'Cannot rollback to a delete version'
      };
    }

    if (!version.contentStored) {
      return {
        success: false,
        versionId,
        filePath,
        message: 'Content snapshot not available for this version'
      };
    }

    const content = await this.getVersionContent(filePath, versionId);
    if (content === null) {
      return {
        success: false,
        versionId,
        filePath,
        message: 'Failed to read version content'
      };
    }

    try {
      const sourcePath = path.join(config.sourceDir, filePath);
      const targetPath = path.join(config.targetDir, filePath);

      await writeTextFile(sourcePath, content);
      await writeTextFile(targetPath, content);

      const { getFileState } = await import('../utils/file');
      const [sourceState, targetState] = await Promise.all([
        getFileState(sourcePath, config.sourceDir, 'source'),
        getFileState(targetPath, config.targetDir, 'target')
      ]);

      if (sourceState) {
        await this.saveVersion(sourceState, 'rollback', content);
      }

      return {
        success: true,
        versionId,
        filePath,
        message: `Successfully rolled back to version ${versionId}`
      };
    } catch (error: any) {
      return {
        success: false,
        versionId,
        filePath,
        message: `Rollback failed: ${error.message}`
      };
    }
  }

  static async cleanupOldVersions(filePath: string): Promise<number> {
    await this.init();
    const config = await getConfig();
    const index = await this.getHistoryIndex(filePath);
    if (!index) return 0;

    const retentionDays = config.historyRetentionDays || 30;
    const maxVersions = config.maxVersionsPerFile || 10;
    const cutoffTime = Date.now() - retentionDays * 24 * 60 * 60 * 1000;

    let removedCount = 0;
    const versionsToDelete: FileVersion[] = [];
    const keptVersions: FileVersion[] = [];

    for (let i = 0; i < index.versions.length; i++) {
      const v = index.versions[i];
      const tooOld = v.timestamp < cutoffTime;
      const exceedMax = i >= maxVersions;

      if (tooOld || exceedMax) {
        versionsToDelete.push(v);
        removedCount++;
      } else {
        keptVersions.push(v);
      }
    }

    for (const v of versionsToDelete) {
      if (v.contentStored) {
        const snapshotPath = getSnapshotPath(filePath, v.id);
        try {
          await fs.remove(snapshotPath);
        } catch (err) {
          console.error(`[VersionHistoryManager] Failed to delete snapshot ${v.id}:`, err);
        }
      }
    }

    if (removedCount > 0) {
      index.versions = keptVersions;
      index.lastUpdated = Date.now();
      const indexPath = getIndexPath(filePath);
      await fs.writeJson(indexPath, index, { spaces: 2 });

      const snapshotDir = getSnapshotDir(filePath);
      try {
        const files = await fs.readdir(snapshotDir);
        if (files.length === 0) {
          await fs.remove(snapshotDir);
        }
      } catch (err) {
      }
    }

    return removedCount;
  }

  static async cleanupAllHistory(): Promise<{ totalRemoved: number; filesProcessed: number }> {
    await this.init();
    let totalRemoved = 0;
    let filesProcessed = 0;

    try {
      const indexFiles = await fs.readdir(INDEX_DIR);
      for (const file of indexFiles) {
        if (!file.endsWith('.json')) continue;
        const indexPath = path.join(INDEX_DIR, file);
        try {
          const index: FileHistoryIndex = await fs.readJson(indexPath);
          const removed = await this.cleanupOldVersions(index.filePath);
          totalRemoved += removed;
          filesProcessed++;
        } catch (err) {
          console.error(`[VersionHistoryManager] Failed to process index ${file}:`, err);
        }
      }
    } catch (err) {
      console.error('[VersionHistoryManager] Failed to list index files:', err);
    }

    return { totalRemoved, filesProcessed };
  }

  static async getStatistics(): Promise<{
    totalFiles: number;
    totalVersions: number;
    totalSizeBytes: number;
  }> {
    await this.init();
    let totalFiles = 0;
    let totalVersions = 0;
    let totalSizeBytes = 0;

    try {
      const indexFiles = await fs.readdir(INDEX_DIR);
      for (const file of indexFiles) {
        if (!file.endsWith('.json')) continue;
        const indexPath = path.join(INDEX_DIR, file);
        try {
          const index: FileHistoryIndex = await fs.readJson(indexPath);
          totalFiles++;
          totalVersions += index.versions.length;
          for (const v of index.versions) {
            totalSizeBytes += v.size;
          }
        } catch (err) {
        }
      }
    } catch (err) {
      console.error('[VersionHistoryManager] Failed to calculate statistics:', err);
    }

    return { totalFiles, totalVersions, totalSizeBytes };
  }

  static async hasHistory(filePath: string): Promise<boolean> {
    const index = await this.getHistoryIndex(filePath);
    return index !== null && index.versions.length > 0;
  }
}

export const versionHistoryManager = VersionHistoryManager;
