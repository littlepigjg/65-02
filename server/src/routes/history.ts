import express from 'express';
import { syncEngine } from '../modules/SyncEngine';

const router = express.Router();

router.get('/stats', async (req, res) => {
  try {
    const stats = await syncEngine.getHistoryStats();
    res.json(stats);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/cleanup', async (req, res) => {
  try {
    const result = await syncEngine.cleanupHistory();
    res.json(result);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/file', async (req, res) => {
  try {
    const filePath = req.query.filePath as string;
    if (!filePath) {
      res.status(400).json({ error: 'filePath is required' });
      return;
    }

    const startTime = req.query.startTime ? parseInt(req.query.startTime as string) : undefined;
    const endTime = req.query.endTime ? parseInt(req.query.endTime as string) : undefined;
    const limit = req.query.limit ? parseInt(req.query.limit as string) : undefined;
    const offset = req.query.offset ? parseInt(req.query.offset as string) : undefined;

    const result = await syncEngine.getFileHistory({
      filePath,
      startTime,
      endTime,
      limit,
      offset
    });
    res.json(result);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/file/:filePath/version/:versionId', async (req, res) => {
  try {
    const { filePath, versionId } = req.params;
    const decodedPath = decodeURIComponent(filePath);
    const version = await syncEngine.getFileVersion(decodedPath, versionId);
    if (!version) {
      res.status(404).json({ error: 'Version not found' });
      return;
    }
    res.json(version);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/file/:filePath/version/:versionId/content', async (req, res) => {
  try {
    const { filePath, versionId } = req.params;
    const decodedPath = decodeURIComponent(filePath);
    const content = await syncEngine.getVersionContent(decodedPath, versionId);
    if (content === null) {
      res.status(404).json({ error: 'Content not found or not stored' });
      return;
    }
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.send(content);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/file/:filePath/diff', async (req, res) => {
  try {
    const { filePath } = req.params;
    const decodedPath = decodeURIComponent(filePath);
    const versionId1 = req.query.version1 as string;
    const versionId2 = req.query.version2 as string;
    const compareWithCurrent = req.query.compareWithCurrent === 'true';
    const side = (req.query.side as 'source' | 'target') || 'source';

    let diff;
    if (compareWithCurrent && versionId1) {
      diff = await syncEngine.getVersionDiffWithCurrent(decodedPath, versionId1, side);
    } else if (versionId1 && versionId2) {
      diff = await syncEngine.getVersionDiff(decodedPath, versionId1, versionId2);
    } else {
      res.status(400).json({ error: 'Provide version1 and version2, or version1 with compareWithCurrent=true' });
      return;
    }

    if (!diff) {
      res.status(404).json({ error: 'Diff not available' });
      return;
    }
    res.json(diff);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/file/:filePath/rollback/:versionId', async (req, res) => {
  try {
    const { filePath, versionId } = req.params;
    const decodedPath = decodeURIComponent(filePath);
    const result = await syncEngine.rollbackToVersion(decodedPath, versionId);
    if (!result.success) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

export default router;
