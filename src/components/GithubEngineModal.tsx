import React, { useState } from 'react';
import {
  X,
  GitBranch,
  Download,
  RefreshCw,
  Loader2,
  GitCommitHorizontal,
  Radar,
} from 'lucide-react';
import { TargetRegistryState } from '../types/targets';

interface GithubEngineModalProps {
  open: boolean;
  onClose: () => void;
  registry: TargetRegistryState | null;
  onRegistryUpdated: (state: TargetRegistryState) => void;
  lang: 'uk' | 'ru';
}

export const GithubEngineModal: React.FC<GithubEngineModalProps> = ({
  open,
  onClose,
  registry,
  onRegistryUpdated,
  lang,
}) => {
  const [owner, setOwner] = useState(registry?.githubConfig?.owner || '');
  const [repo, setRepo] = useState(registry?.githubConfig?.repo || '');
  const [branch, setBranch] = useState(registry?.githubConfig?.branch || 'main');
  const [filePath, setFilePath] = useState(
    registry?.githubConfig?.filePath || 'data/targets.geojson'
  );
  const [syncing, setSyncing] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  if (!open) return null;

  const isUk = lang === 'uk';

  const handleGitHubSync = async (e: React.FormEvent) => {
    e.preventDefault();
    setSyncing(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/engine/github-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ owner, repo, branch, filePath }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Помилка синхронізації');
      if (data.state) onRegistryUpdated(data.state);
      setFeedback({
        type: 'ok',
        text: isUk
          ? `Синхронізовано: +${data.added} нових, ${data.updated} оновлено.`
          : `Синхронизировано: +${data.added} новых, ${data.updated} обновлено.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Помилка синхронізації з GitHub',
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleAutoScan = async () => {
    setScanning(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/engine/scan', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Помилка авто-сканування');
      if (data.state) onRegistryUpdated(data.state);
      setFeedback({
        type: 'ok',
        text: isUk
          ? `Опрацьовано ${data.scannedMessages} сигналів, виділено ${data.extractedCount} планових цілей (+${data.added} нових, ${data.updated} оновлено).`
          : `Обработано ${data.scannedMessages} сигналов, выделено ${data.extractedCount} плановых целей (+${data.added} новых, ${data.updated} обновлено).`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Помилка автоматичного сканування',
      });
    } finally {
      setScanning(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[600] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-3xl max-h-[88vh] flex flex-col bg-[#121418] border border-white/14 rounded-xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <GitBranch className="w-4 h-4 text-blue-400" />
            <h2 className="text-base font-semibold text-slate-100">
              {isUk ? 'Двигун GitHub та версійний реєстр' : 'Движок GitHub и версионный реестр'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрити"
            className="p-1.5 text-slate-400 hover:text-white rounded-md hover:bg-white/10 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-6 space-y-6">
          {/* Quick Actions: Auto AI Scan + GeoJSON Export */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              disabled={scanning}
              onClick={handleAutoScan}
              className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
            >
              {scanning ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Radar className="w-4 h-4" />
              )}
              {scanning
                ? isUk
                  ? 'Сканування та ШІ-фільтрація...'
                  : 'Сканирование и ИИ-фильтрация...'
                : isUk
                  ? 'Авто-скан потоків через ШІ'
                  : 'Авто-скан потоков через ИИ'}
            </button>

            <a
              href="/api/engine/export.geojson"
              download="targets.geojson"
              className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] border border-white/12 text-slate-100 text-xs font-semibold transition-colors"
            >
              <Download className="w-4 h-4 text-slate-300" />
              {isUk ? 'Експортувати GeoJSON для GitHub' : 'Экспортировать GeoJSON для GitHub'}
            </a>
          </div>

          {feedback && (
            <div
              className={`p-3 rounded-lg border text-xs ${
                feedback.type === 'ok'
                  ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-300'
                  : 'bg-red-500/10 border-red-500/35 text-red-300'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {/* GitHub Repository Pull Form */}
          <form onSubmit={handleGitHubSync} className="space-y-3 pt-4 border-t border-white/10">
            <div className="text-xs font-semibold text-slate-200">
              {isUk
                ? 'Синхронізація з публічним GitHub-репозиторієм (JSON / GeoJSON)'
                : 'Синхронизация с публичным GitHub-репозиторием (JSON / GeoJSON)'}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Owner</label>
                <input
                  type="text"
                  value={owner}
                  onChange={(e) => setOwner(e.target.value)}
                  placeholder="organization-or-user"
                  className="w-full px-3 py-2 text-xs font-mono bg-white/[0.04] border border-white/10 rounded-lg text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-blue-500/60"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Repository</label>
                <input
                  type="text"
                  value={repo}
                  onChange={(e) => setRepo(e.target.value)}
                  placeholder="targets-data"
                  className="w-full px-3 py-2 text-xs font-mono bg-white/[0.04] border border-white/10 rounded-lg text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-blue-500/60"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Branch</label>
                <input
                  type="text"
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                  placeholder="main"
                  className="w-full px-3 py-2 text-xs font-mono bg-white/[0.04] border border-white/10 rounded-lg text-slate-100 focus:outline-none focus:border-blue-500/60"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">File Path</label>
                <input
                  type="text"
                  value={filePath}
                  onChange={(e) => setFilePath(e.target.value)}
                  placeholder="data/targets.geojson"
                  className="w-full px-3 py-2 text-xs font-mono bg-white/[0.04] border border-white/10 rounded-lg text-slate-100 focus:outline-none focus:border-blue-500/60"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={syncing || !owner.trim() || !repo.trim()}
                className="flex items-center gap-2 px-4 py-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] disabled:opacity-45 text-xs font-medium text-slate-100 transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                {isUk ? 'Підтягнути з GitHub' : 'Синхронизировать с GitHub'}
              </button>
            </div>
          </form>

          {/* Commit History */}
          <div className="pt-4 border-t border-white/10">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold text-slate-200">
                {isUk ? 'Історія комітів реєстру' : 'История коммитов реестра'}
              </span>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                v{registry?.version || 1}
              </span>
            </div>
            <div className="divide-y divide-white/8 border border-white/10 rounded-lg bg-black/25">
              {(registry?.commits || []).slice(0, 8).map((c) => (
                <div key={c.sha} className="px-4 py-2.5 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-xs text-slate-200 leading-snug">{c.message}</div>
                    <div className="flex items-center gap-2 text-[11px] text-slate-500 font-mono tabular-nums mt-1">
                      <span className="flex items-center gap-1 text-blue-400">
                        <GitCommitHorizontal className="w-3 h-3" />
                        {c.sha}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{new Date(c.timestamp).toLocaleString('uk-UA')}</span>
                    </div>
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0 whitespace-nowrap">
                    +{c.added} / ~{c.updated} / -{c.archived}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
