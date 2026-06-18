import { useState, useEffect } from 'react';
import { historyApi } from '../api';
import { FileVersion, DiffResult, HistoryStats, FileHistoryResult } from '../types';

function formatTime(timestamp: number): string {
  if (!timestamp) return '-';
  const date = new Date(timestamp);
  return date.toLocaleString('zh-CN');
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

function getActionLabel(action: string): string {
  const map: Record<string, string> = {
    create: '创建',
    update: '更新',
    delete: '删除',
    rollback: '回滚'
  };
  return map[action] || action;
}

function getActionBadgeClass(action: string): string {
  const map: Record<string, string> = {
    create: 'badge-success',
    update: 'badge-info',
    delete: 'badge-danger',
    rollback: 'badge-warning'
  };
  return map[action] || 'badge-info';
}

export default function FileHistory() {
  const [filePath, setFilePath] = useState('');
  const [searchPath, setSearchPath] = useState('');
  const [history, setHistory] = useState<FileHistoryResult | null>(null);
  const [stats, setStats] = useState<HistoryStats | null>(null);
  const [selectedVersion, setSelectedVersion] = useState<FileVersion | null>(null);
  const [compareVersion, setCompareVersion] = useState<FileVersion | null>(null);
  const [versionContent, setVersionContent] = useState<string>('');
  const [diffResult, setDiffResult] = useState<DiffResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [contentLoading, setContentLoading] = useState(false);
  const [diffLoading, setDiffLoading] = useState(false);
  const [rollbackLoading, setRollbackLoading] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [page, setPage] = useState(0);
  const pageSize = 20;

  useEffect(() => {
    loadStats();
  }, []);

  async function loadStats() {
    try {
      const data = await historyApi.getStats();
      setStats(data);
    } catch (err) {
      console.error('Failed to load history stats:', err);
    }
  }

  async function handleSearch() {
    if (!searchPath.trim()) {
      alert('请输入文件路径');
      return;
    }
    setFilePath(searchPath.trim());
    setPage(0);
    await loadHistory(0);
  }

  async function loadHistory(offset: number) {
    if (!filePath) return;
    setLoading(true);
    try {
      const options: { startTime?: number; endTime?: number; limit: number; offset: number } = {
        limit: pageSize,
        offset
      };
      if (startDate) {
        options.startTime = new Date(startDate).getTime();
      }
      if (endDate) {
        options.endTime = new Date(endDate).getTime() + 24 * 60 * 60 * 1000;
      }
      const data = await historyApi.getFileHistory(filePath, options);
      setHistory(data);
    } catch (err: any) {
      alert('加载历史失败: ' + err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleViewContent(version: FileVersion) {
    if (!version.contentStored) {
      alert('该版本未存储内容快照');
      return;
    }
    setSelectedVersion(version);
    setCompareVersion(null);
    setDiffResult(null);
    setContentLoading(true);
    try {
      const content = await historyApi.getVersionContent(filePath, version.id);
      setVersionContent(content);
    } catch (err: any) {
      alert('加载内容失败: ' + err.message);
    } finally {
      setContentLoading(false);
    }
  }

  async function handleCompare(version: FileVersion) {
    if (!selectedVersion) {
      setSelectedVersion(version);
      return;
    }
    if (selectedVersion.id === version.id) {
      return;
    }
    setCompareVersion(version);
    setDiffLoading(true);
    setDiffResult(null);
    try {
      const diff = await historyApi.getDiff(filePath, {
        version1: selectedVersion.id,
        version2: version.id
      });
      setDiffResult(diff);
    } catch (err: any) {
      alert('加载差异失败: ' + err.message);
    } finally {
      setDiffLoading(false);
    }
  }

  async function handleCompareWithCurrent(version: FileVersion) {
    setSelectedVersion(version);
    setCompareVersion(null);
    setDiffLoading(true);
    setDiffResult(null);
    try {
      const diff = await historyApi.getDiff(filePath, {
        version1: version.id,
        compareWithCurrent: true
      });
      setDiffResult(diff);
    } catch (err: any) {
      alert('加载差异失败: ' + err.message);
    } finally {
      setDiffLoading(false);
    }
  }

  async function handleRollback(version: FileVersion) {
    if (!confirm(`确定要将文件回滚到 ${formatTime(version.timestamp)} 的版本吗？\n此操作会覆盖源目录和目标目录的当前文件。`)) {
      return;
    }
    setRollbackLoading(true);
    try {
      const result = await historyApi.rollback(filePath, version.id);
      if (result.success) {
        alert('回滚成功！');
        await loadHistory(page * pageSize);
        setSelectedVersion(null);
        setCompareVersion(null);
        setDiffResult(null);
        await loadStats();
      } else {
        alert('回滚失败: ' + result.message);
      }
    } catch (err: any) {
      alert('回滚失败: ' + err.message);
    } finally {
      setRollbackLoading(false);
    }
  }

  async function handleCleanup() {
    if (!confirm('确定要立即清理过期的历史版本吗？\n将根据配置的保留策略进行清理。')) {
      return;
    }
    try {
      const result = await historyApi.cleanup();
      alert(`清理完成，共移除 ${result.totalRemoved} 个版本，涉及 ${result.filesProcessed} 个文件`);
      await loadStats();
      if (filePath) {
        await loadHistory(page * pageSize);
      }
    } catch (err: any) {
      alert('清理失败: ' + err.message);
    }
  }

  function clearSelection() {
    setSelectedVersion(null);
    setCompareVersion(null);
    setDiffResult(null);
    setVersionContent('');
  }

  const totalPages = history ? Math.ceil(history.total / pageSize) : 0;

  return (
    <div>
      <div className="card">
        <div className="card-header">
          <h2>📜 历史版本管理</h2>
          <button className="btn btn-secondary" onClick={handleCleanup}>
            🧹 清理过期版本
          </button>
        </div>

        {stats && (
          <div className="status-grid" style={{ marginBottom: '16px' }}>
            <div className="status-card">
              <div className="label">有历史的文件</div>
              <div className="value">{stats.totalFiles}</div>
            </div>
            <div className="status-card">
              <div className="label">总版本数</div>
              <div className="value">{stats.totalVersions}</div>
            </div>
            <div className="status-card">
              <div className="label">占用空间</div>
              <div className="value">{formatFileSize(stats.totalSizeBytes)}</div>
            </div>
          </div>
        )}

        <div className="form-group">
          <label>文件路径</label>
          <div style={{ display: 'flex', gap: '8px' }}>
            <input
              type="text"
              value={searchPath}
              onChange={(e) => setSearchPath(e.target.value)}
              placeholder="例如: docs/readme.txt 或 conflict-1.txt"
              onKeyPress={(e) => e.key === 'Enter' && handleSearch()}
              style={{ flex: 1 }}
            />
            <button className="btn btn-primary" onClick={handleSearch} disabled={loading}>
              {loading ? '加载中...' : '🔍 查询历史'}
            </button>
          </div>
        </div>

        <div className="form-row">
          <div className="form-group">
            <label>开始日期</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </div>
          <div className="form-group">
            <label>结束日期</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>
        </div>
      </div>

      {history && (
        <div className="card">
          <div className="card-header">
            <h2>📋 版本列表 - {filePath}</h2>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <span style={{ fontSize: '13px', color: '#718096' }}>
                共 {history.total} 个版本
              </span>
              {(selectedVersion || diffResult) && (
                <button className="btn btn-secondary" onClick={clearSelection}>
                  清除选择
                </button>
              )}
            </div>
          </div>

          {selectedVersion && (
            <div style={{ padding: '12px', background: '#ebf8ff', borderRadius: '8px', marginBottom: '16px' }}>
              <strong>已选择版本:</strong> {formatTime(selectedVersion.timestamp)}
              {' '}
              <span className={`badge ${getActionBadgeClass(selectedVersion.action)}`}>
                {getActionLabel(selectedVersion.action)}
              </span>
              {compareVersion && (
                <>
                  {' → '}
                  <strong>对比版本:</strong> {formatTime(compareVersion.timestamp)}
                  {' '}
                  <span className={`badge ${getActionBadgeClass(compareVersion.action)}`}>
                    {getActionLabel(compareVersion.action)}
                  </span>
                </>
              )}
              {!compareVersion && (
                <span style={{ marginLeft: '12px', fontSize: '13px', color: '#4a5568' }}>
                  （点击另一个版本进行对比，或点击"与当前对比"）
                </span>
              )}
            </div>
          )}

          {history.versions.length === 0 ? (
            <div className="empty-state">
              <div className="icon">📭</div>
              <h3>暂无历史版本</h3>
              <p>该文件在指定时间范围内没有历史记录</p>
            </div>
          ) : (
            <>
              <table className="table">
                <thead>
                  <tr>
                    <th>时间</th>
                    <th>操作</th>
                    <th>大小</th>
                    <th>来源</th>
                    <th>哈希 (前8位)</th>
                    <th>内容</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {history.versions.map((version) => (
                    <tr
                      key={version.id}
                      style={{
                        background:
                          selectedVersion?.id === version.id
                            ? '#fff3cd'
                            : compareVersion?.id === version.id
                            ? '#d4edda'
                            : undefined
                      }}
                    >
                      <td style={{ fontSize: '12px', color: '#718096' }}>
                        {formatTime(version.timestamp)}
                      </td>
                      <td>
                        <span className={`badge ${getActionBadgeClass(version.action)}`}>
                          {getActionLabel(version.action)}
                        </span>
                      </td>
                      <td>{formatFileSize(version.size)}</td>
                      <td>
                        <span className="badge badge-info">
                          {version.source === 'source' ? '源目录' : '目标目录'}
                        </span>
                      </td>
                      <td style={{ fontFamily: 'Consolas, monospace', fontSize: '12px' }}>
                        {version.hash.substring(0, 8)}
                      </td>
                      <td>
                        {version.contentStored ? (
                          <span className="badge badge-success">已存储</span>
                        ) : (
                          <span className="badge badge-warning">未存储</span>
                        )}
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                          <button
                            className="btn btn-secondary btn-sm"
                            onClick={() => handleViewContent(version)}
                            disabled={!version.contentStored || contentLoading}
                            title="查看内容"
                          >
                            📄
                          </button>
                          <button
                            className="btn btn-secondary btn-sm"
                            onClick={() => handleCompare(version)}
                            disabled={!version.contentStored || diffLoading}
                            title={selectedVersion ? '与选中版本对比' : '选择此版本'}
                          >
                            {selectedVersion && selectedVersion.id !== version.id ? '⚖️' : '✓'}
                          </button>
                          <button
                            className="btn btn-secondary btn-sm"
                            onClick={() => handleCompareWithCurrent(version)}
                            disabled={!version.contentStored || diffLoading}
                            title="与当前文件对比"
                          >
                            🆚
                          </button>
                          <button
                            className="btn btn-warning btn-sm"
                            onClick={() => handleRollback(version)}
                            disabled={!version.contentStored || rollbackLoading || version.action === 'delete'}
                            title="回滚到此版本"
                          >
                            ↩️
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {totalPages > 1 && (
                <div style={{ display: 'flex', justifyContent: 'center', gap: '8px', marginTop: '16px' }}>
                  <button
                    className="btn btn-secondary"
                    onClick={() => { setPage(p => Math.max(0, p - 1)); loadHistory((page - 1) * pageSize); }}
                    disabled={page === 0 || loading}
                  >
                    上一页
                  </button>
                  <span style={{ padding: '8px 16px' }}>
                    第 {page + 1} / {totalPages} 页
                  </span>
                  <button
                    className="btn btn-secondary"
                    onClick={() => { setPage(p => Math.min(totalPages - 1, p + 1)); loadHistory((page + 1) * pageSize); }}
                    disabled={page >= totalPages - 1 || loading}
                  >
                    下一页
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {selectedVersion && versionContent && !diffResult && (
        <div className="card">
          <div className="card-header">
            <h2>📄 版本内容 - {formatTime(selectedVersion.timestamp)}</h2>
          </div>
          {contentLoading ? (
            <div className="loading"><div className="spinner"></div></div>
          ) : (
            <pre
              style={{
                background: '#1a202c',
                color: '#e2e8f0',
                padding: '16px',
                borderRadius: '8px',
                overflowX: 'auto',
                maxHeight: '400px',
                fontFamily: 'Consolas, monospace',
                fontSize: '13px',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word'
              }}
            >
              {versionContent}
            </pre>
          )}
        </div>
      )}

      {diffResult && (
        <div className="card">
          <div className="card-header">
            <h2>
              ⚖️ 差异对比
              {selectedVersion && compareVersion && (
                <span style={{ fontSize: '14px', fontWeight: 'normal', marginLeft: '12px' }}>
                  {formatTime(selectedVersion.timestamp)} → {formatTime(compareVersion.timestamp)}
                </span>
              )}
              {selectedVersion && !compareVersion && (
                <span style={{ fontSize: '14px', fontWeight: 'normal', marginLeft: '12px' }}>
                  {formatTime(selectedVersion.timestamp)} → 当前版本
                </span>
              )}
            </h2>
            <div style={{ display: 'flex', gap: '16px', fontSize: '13px' }}>
              <span>
                <span style={{ color: '#38a169', fontWeight: 'bold' }}>+{diffResult.additions}</span> 新增
              </span>
              <span>
                <span style={{ color: '#e53e3e', fontWeight: 'bold' }}>-{diffResult.removals}</span> 删除
              </span>
            </div>
          </div>
          {diffLoading ? (
            <div className="loading"><div className="spinner"></div></div>
          ) : (
            <div
              style={{
                fontFamily: 'Consolas, monospace',
                fontSize: '13px',
                maxHeight: '500px',
                overflowY: 'auto',
                borderRadius: '8px',
                border: '1px solid #e2e8f0'
              }}
            >
              {diffResult.lines.map((line, idx) => (
                <div
                  key={idx}
                  style={{
                    display: 'flex',
                    padding: '2px 12px',
                    background:
                      line.type === 'added'
                        ? '#f0fff4'
                        : line.type === 'removed'
                        ? '#fff5f5'
                        : '#ffffff',
                    borderLeft: `3px solid ${
                      line.type === 'added'
                        ? '#38a169'
                        : line.type === 'removed'
                        ? '#e53e3e'
                        : 'transparent'
                    }`
                  }}
                >
                  <span
                    style={{
                      width: '50px',
                      color: '#a0aec0',
                      userSelect: 'none',
                      textAlign: 'right',
                      marginRight: '16px',
                      flexShrink: 0
                    }}
                  >
                    {line.lineNumber || ''}
                  </span>
                  <span
                    style={{
                      color:
                        line.type === 'added'
                          ? '#22543d'
                          : line.type === 'removed'
                          ? '#742a2a'
                          : '#2d3748',
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word'
                    }}
                  >
                    {line.type === 'added' ? '+ ' : line.type === 'removed' ? '- ' : '  '}
                    {line.content}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
