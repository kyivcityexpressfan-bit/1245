import React, { useState } from 'react';
import {
  X,
  GitBranch,
  Download,
  RefreshCw,
  Loader2,
  GitCommitHorizontal,
  Radar,
  FolderSearch,
  FileJson,
  PackageOpen,
  Zap,
} from 'lucide-react';
import { TargetRegistryState } from '../types/targets';

interface GithubEngineModalProps {
  open: boolean;
  onClose: () => void;
  registry: TargetRegistryState | null;
  onRegistryUpdated: (state: TargetRegistryState) => void;
  lang: 'uk' | 'ru';
}

interface RepoFileItem {
  path: string;
  size: number;
}

export const GithubEngineModal: React.FC<GithubEngineModalProps> = ({
  open,
  onClose,
  registry,
  onRegistryUpdated,
  lang,
}) => {
  const [repoUrl, setRepoUrl] = useState('');
  const [owner, setOwner] = useState(registry?.githubConfig?.owner || '');
  const [repo, setRepo] = useState(registry?.githubConfig?.repo || '');
  const [branch, setBranch] = useState(registry?.githubConfig?.branch || 'main');
  const [filePath, setFilePath] = useState(
    registry?.githubConfig?.filePath || 'data/targets.geojson'
  );
  const [repoFiles, setRepoFiles] = useState<RepoFileItem[]>([]);
  const [browsing, setBrowsing] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  if (!open) return null;

  const isUk = lang === 'uk';

  const handleUrlChange = (val: string) => {
    setRepoUrl(val);
    const trimmed = val.trim();
    try {
      if (/^https?:\/\//i.test(trimmed)) {
        const parsed = new URL(trimmed);
        const parts = parsed.pathname.split('/').filter(Boolean);
        if (parsed.hostname.includes('raw.githubusercontent.com') && parts.length >= 4) {
          setOwner(parts[0]);
          setRepo(parts[1]);
          setBranch(parts[2]);
          setFilePath(parts.slice(3).join('/'));
        } else if (parsed.hostname.includes('github.com') && parts.length >= 2) {
          setOwner(parts[0]);
          setRepo(parts[1].replace(/\.git$/i, ''));
          if ((parts[2] === 'blob' || parts[2] === 'raw' || parts[2] === 'tree') && parts.length >= 4) {
            setBranch(parts[3]);
            if (parts.length > 4) {
              setFilePath(parts.slice(4).join('/'));
            }
          }
        }
      } else if (trimmed.includes('/') && !trimmed.includes(' ')) {
        const parts = trimmed.split('/').filter(Boolean);
        if (parts.length >= 2) {
          setOwner(parts[0]);
          setRepo(parts[1].replace(/\.git$/i, ''));
        }
      }
    } catch {
      // Let user keep typing incomplete URL
    }
  };

  const buildQueryParams = (includeFile = true) => {
    const params = new URLSearchParams();
    if (repoUrl.trim()) params.set('url', repoUrl.trim());
    if (owner.trim()) params.set('owner', owner.trim());
    if (repo.trim()) params.set('repo', repo.trim());
    if (branch.trim()) params.set('branch', branch.trim());
    if (includeFile && filePath.trim()) params.set('filePath', filePath.trim());
    return params.toString();
  };

  const hasRepoTarget = Boolean(repoUrl.trim() || (owner.trim() && repo.trim()));

  const handleBrowseFiles = async () => {
    if (!hasRepoTarget) return;
    setBrowsing(true);
    setFeedback(null);
    try {
      const qs = buildQueryParams(false);
      const res = await fetch(`/api/engine/github-files?${qs}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Помилка читання репозиторію');
      setOwner(data.owner);
      setRepo(data.repo);
      setBranch(data.branch);
      setRepoFiles(data.files || []);
      setFeedback({
        type: 'ok',
        text: isUk
          ? `Знайдено ${(data.files || []).length} JSON/GeoJSON файлів у ${data.owner}/${data.repo}@${data.branch}.`
          : `Найдено ${(data.files || []).length} JSON/GeoJSON файлов в ${data.owner}/${data.repo}@${data.branch}.`,
      });
    } catch (err) {
      setRepoFiles([]);
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Помилка перегляду файлів GitHub',
      });
    } finally {
      setBrowsing(false);
    }
  };

  const handleGitHubSync = async (e: React.FormEvent) => {
    e.preventDefault();
    setSyncing(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/engine/github-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: repoUrl.trim() || undefined,
          owner,
          repo,
          branch,
          filePath,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Помилка синхронізації');
      if (data.state) onRegistryUpdated(data.state);
      setFeedback({
        type: 'ok',
        text: isUk
          ? `Завантажено на мапу: +${data.added} нових, ${data.updated} оновлено.`
          : `Загружено на карту: +${data.added} новых, ${data.updated} обновлено.`,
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
          {/* Quick Actions: Full Project GitHub Archive + GeoJSON Exports + AI Scan */}
          <div className="space-y-2.5">
            <div className="text-xs font-semibold text-slate-200">
              {isUk
                ? 'Завантажити готові файли та архів проєкту для GitHub'
                : 'Скачать готовые файлы и архив проекта для GitHub'}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <a
                href="/api/engine/download-project.zip"
                download="tsili-github-project.zip"
                className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-200 text-xs font-semibold transition-colors"
              >
                <PackageOpen className="w-4 h-4 text-emerald-300 shrink-0" />
                <span>
                  {isUk
                    ? 'Завантажити проєкт для GitHub (.zip)'
                    : 'Скачать проект для GitHub (.zip)'}
                </span>
              </a>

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
                className="flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] border border-white/12 text-slate-100 text-xs font-medium transition-colors"
              >
                <Download className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                <span>
                  {isUk ? 'Завантажити targets.geojson' : 'Скачать targets.geojson'}
                </span>
              </a>

              <a
                href="/api/engine/power-grid.geojson"
                download="power-grid.geojson"
                className="flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] border border-white/12 text-slate-100 text-xs font-medium transition-colors"
              >
                <Zap className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span>
                  {isUk
                    ? 'Завантажити ЛЕП (power-grid.geojson)'
                    : 'Скачать ЛЭП (power-grid.geojson)'}
                </span>
              </a>
            </div>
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

          {/* Download / Pull FROM GitHub Repository */}
          <form onSubmit={handleGitHubSync} className="space-y-3 pt-4 border-t border-white/10">
            <div className="text-xs font-semibold text-slate-200">
              {isUk
                ? 'Завантажити та синхронізувати дані з GitHub-репозиторію'
                : 'Скачать и синхронизировать данные из GitHub-репозитория'}
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                {isUk
                  ? 'Посилання на GitHub (репозиторій або файл .geojson / .json)'
                  : 'Ссылка на GitHub (репозиторий или файл .geojson / .json)'}
              </label>
              <input
                type="text"
                value={repoUrl}
                onChange={(e) => handleUrlChange(e.target.value)}
                placeholder="https://github.com/owner/repo або owner/repo"
                className="w-full px-3 py-2 text-xs font-mono bg-white/[0.04] border border-white/10 rounded-lg text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-blue-500/60"
              />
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
                  className="w-full px-3 py-2 text-xs font-mono bg-white/[0.04] border border-white/10 rounded-lg text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-blue-500/60"
                />
              </div>
            </div>

            {repoFiles.length > 0 && (
              <div className="p-2.5 rounded-lg border border-white/10 bg-black/30 space-y-1.5">
                <div className="text-[11px] text-slate-400">
                  {isUk
                    ? 'Оберіть файл із репозиторію для завантаження:'
                    : 'Выберите файл из репозитория для скачивания:'}
                </div>
                <div className="max-h-36 overflow-y-auto space-y-1">
                  {repoFiles.map((f) => (
                    <div
                      key={f.path}
                      className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded text-xs font-mono transition-colors ${
                        filePath === f.path
                          ? 'bg-blue-600/25 border border-blue-500/40 text-blue-200'
                          : 'bg-white/[0.03] hover:bg-white/[0.07] text-slate-300'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setFilePath(f.path)}
                        className="flex items-center gap-2 min-w-0 flex-1 text-left"
                      >
                        <FileJson className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                        <span className="truncate">{f.path}</span>
                      </button>
                      <a
                        href={`/api/engine/github-raw?${new URLSearchParams({
                          owner: owner.trim(),
                          repo: repo.trim(),
                          branch: branch.trim() || 'main',
                          filePath: f.path,
                        }).toString()}`}
                        download
                        title={isUk ? 'Скачати файл' : 'Скачать файл'}
                        className="p-1 text-slate-400 hover:text-white shrink-0"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={browsing || !hasRepoTarget}
                onClick={handleBrowseFiles}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-45 text-xs font-medium text-slate-200 transition-colors"
              >
                {browsing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FolderSearch className="w-3.5 h-3.5" />
                )}
                {isUk ? 'Знайти файли в репо' : 'Найти файлы в репо'}
              </button>

              {hasRepoTarget && (
                <>
                  <a
                    href={`/api/engine/github-raw?${buildQueryParams(true)}`}
                    download
                    className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-xs font-medium text-slate-200 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {isUk ? 'Скачати файл' : 'Скачать файл'}
                  </a>
                  <a
                    href={`/api/engine/github-repo-zip?${buildQueryParams(false)}`}
                    download
                    className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-xs font-medium text-slate-200 transition-colors"
                  >
                    <PackageOpen className="w-3.5 h-3.5" />
                    {isUk ? 'Скачати репо (.zip)' : 'Скачать репо (.zip)'}
                  </a>
                </>
              )}

              <button
                type="submit"
                disabled={syncing || !hasRepoTarget}
                className="flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-45 text-xs font-semibold text-white transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                {isUk ? 'Завантажити на мапу' : 'Загрузить на карту'}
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
