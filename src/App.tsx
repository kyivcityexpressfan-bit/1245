import { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Loader2 } from 'lucide-react';
import {
  TargetPoint,
  TargetRegistryState,
  RelevanceLevel,
  TargetCategory,
} from './types/targets';
import { INITIAL_TARGETS, INITIAL_COMMITS } from './data/initialTargets';
import { ThreatMap, MapLayerMode } from './components/ThreatMap';
import { FilterPanel, TimePreset } from './components/FilterPanel';
import { TargetDetailDrawer } from './components/TargetDetailDrawer';
import { AiFilterModal } from './components/AiFilterModal';
import { GithubEngineModal } from './components/GithubEngineModal';
import { AboutModal } from './components/AboutModal';
import { PWAInstallControl } from './components/PWAInstallControl';
import { OfflineIndicator } from './components/OfflineIndicator';

const ALL_RELEVANCES: RelevanceLevel[] = ['critical', 'high', 'medium', 'outdated'];

export default function App() {
  const [registry, setRegistry] = useState<TargetRegistryState>({
    version: 1,
    lastUpdated: '2026-12-15T14:20:00Z',
    commits: INITIAL_COMMITS,
    githubConfig: {
      owner: '',
      repo: '',
      branch: 'main',
      filePath: 'data/targets.geojson',
      lastSyncedAt: null,
    },
    targets: INITIAL_TARGETS,
  });

  const [lang, setLang] = useState<'uk' | 'ru'>('uk');
  const [layerMode, setLayerMode] = useState<MapLayerMode>('both');
  const [timePreset, setTimePreset] = useState<TimePreset>('all');
  const [dateFrom, setDateFrom] = useState<string>('2025-11-01');
  const [dateTo, setDateTo] = useState<string>('2026-12-16');
  const [selectedRelevances, setSelectedRelevances] = useState<RelevanceLevel[]>(ALL_RELEVANCES);
  const [selectedCategories, setSelectedCategories] = useState<TargetCategory[]>([]);
  const [onlyShahedOverflights, setOnlyShahedOverflights] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [showBorders, setShowBorders] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [showPowerGrid, setShowPowerGrid] = useState(true);
  const [selectedTarget, setSelectedTarget] = useState<TargetPoint | null>(null);

  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [githubModalOpen, setGithubModalOpen] = useState(false);
  const [aboutModalOpen, setAboutModalOpen] = useState(false);

  const [scanning, setScanning] = useState(false);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const isUk = lang === 'uk';

  // Fetch initial persisted registry from Express backend
  useEffect(() => {
    let active = true;
    fetch('/api/targets')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: TargetRegistryState | null) => {
        if (active && data && Array.isArray(data.targets)) {
          setRegistry(data);
        }
      })
      .catch(() => {
        // Keep initial seed if server fetch fails during startup
      });
    return () => {
      active = false;
    };
  }, []);

  // Auto-dismiss toast notifications
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  const filteredTargets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const nowRef = Date.now();
    const dayMs = 86400000;

    return registry.targets.filter((t) => {
      if (!selectedRelevances.includes(t.relevance)) return false;

      if (selectedCategories.length > 0 && !selectedCategories.includes(t.category)) {
        return false;
      }

      if (onlyShahedOverflights && !t.shahedOverflight) {
        return false;
      }

      if (q) {
        const hay = `${t.title} ${t.region} ${t.settlement} ${t.assessment}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      const targetTime = new Date(t.updatedAt || t.detectedAt).getTime();
      if (timePreset === '7d') {
        if (nowRef - targetTime > 7 * dayMs) return false;
      } else if (timePreset === '30d') {
        if (nowRef - targetTime > 30 * dayMs) return false;
      } else if (timePreset === 'archived') {
        if (t.relevance !== 'outdated' && targetTime >= new Date('2026-11-01T00:00:00Z').getTime()) {
          return false;
        }
      } else if (timePreset === 'custom') {
        if (dateFrom) {
          const fromTs = new Date(`${dateFrom}T00:00:00Z`).getTime();
          if (targetTime < fromTs) return false;
        }
        if (dateTo) {
          const toTs = new Date(`${dateTo}T23:59:59Z`).getTime();
          if (targetTime > toTs) return false;
        }
      }

      return true;
    });
  }, [
    registry.targets,
    selectedRelevances,
    selectedCategories,
    onlyShahedOverflights,
    searchQuery,
    timePreset,
    dateFrom,
    dateTo,
  ]);

  const handleToggleRelevance = (rel: RelevanceLevel) => {
    setSelectedRelevances((prev) =>
      prev.includes(rel) ? prev.filter((r) => r !== rel) : [...prev, rel]
    );
  };

  const handleToggleCategory = (cat: TargetCategory) => {
    setSelectedCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const handleHeaderScan = async () => {
    if (scanning) return;
    setScanning(true);
    try {
      const res = await fetch('/api/engine/scan', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Помилка сканування');
      if (data.state) setRegistry(data.state);
      setToast({
        type: 'ok',
        text: isUk
          ? `Оновлено: +${data.added} нових, ${data.updated} актуалізовано.`
          : `Обновлено: +${data.added} новых, ${data.updated} актуализировано.`,
      });
    } catch (err) {
      setToast({
        type: 'err',
        text: err instanceof Error ? err.message : 'Помилка оновлення даних',
      });
    } finally {
      setScanning(false);
    }
  };

  const handleFilterCriticalMru = () => {
    setLayerMode('mru');
    setSelectedRelevances(['critical', 'high']);
    setTimePreset('30d');
  };

  const activeModal = aiModalOpen || githubModalOpen || aboutModalOpen;

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0e1013] text-[#eceef2] overflow-hidden">
      {/* Top Bar Contract: strictly 3 zones separated by gap-8 */}
      <header className="h-14 flex items-center justify-between gap-8 px-5 bg-[#0b0d10] border-b border-white/10 shrink-0 z-[500]">
        {/* Zone 1: Single-element wordmark */}
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            setAiModalOpen(false);
            setGithubModalOpen(false);
            setAboutModalOpen(false);
          }}
          className="text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0"
        >
          цілі
        </a>

        {/* Zone 2: Clean single-line navigation links */}
        <nav className="hidden md:flex items-center gap-6 text-[13px] font-medium text-slate-300">
          <button
            type="button"
            onClick={() => {
              setAiModalOpen(false);
              setGithubModalOpen(false);
              setAboutModalOpen(false);
            }}
            className={`hover:text-white transition-colors whitespace-nowrap shrink-0 pb-0.5 border-b ${
              !activeModal ? 'text-white border-blue-400' : 'border-transparent'
            }`}
          >
            {isUk ? 'Мапа' : 'Карта'}
          </button>
          <button
            type="button"
            onClick={() => {
              setGithubModalOpen(false);
              setAboutModalOpen(false);
              setAiModalOpen(true);
            }}
            className={`hover:text-white transition-colors whitespace-nowrap shrink-0 pb-0.5 border-b ${
              aiModalOpen ? 'text-white border-blue-400' : 'border-transparent'
            }`}
          >
            {isUk ? 'ШІ-фільтр' : 'ИИ-фильтр'}
          </button>
          <button
            type="button"
            onClick={() => {
              setAiModalOpen(false);
              setAboutModalOpen(false);
              setGithubModalOpen(true);
            }}
            className={`hover:text-white transition-colors whitespace-nowrap shrink-0 pb-0.5 border-b ${
              githubModalOpen ? 'text-white border-blue-400' : 'border-transparent'
            }`}
          >
            {isUk ? 'Двигун GitHub' : 'Движок GitHub'}
          </button>
          <button
            type="button"
            onClick={() => {
              setAiModalOpen(false);
              setGithubModalOpen(false);
              setAboutModalOpen(true);
            }}
            className={`hover:text-white transition-colors whitespace-nowrap shrink-0 pb-0.5 border-b ${
              aboutModalOpen ? 'text-white border-blue-400' : 'border-transparent'
            }`}
          >
            {isUk ? 'Про проєкт' : 'О проекте'}
          </button>
          <PWAInstallControl lang={lang} />
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            disabled={scanning}
            onClick={handleHeaderScan}
            className="flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white transition-colors whitespace-nowrap shrink-0"
          >
            {scanning ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>
              {scanning
                ? isUk
                  ? 'Оновлення...'
                  : 'Обновление...'
                : isUk
                  ? 'Оновити дані'
                  : 'Обновить данные'}
            </span>
          </button>
        </div>
      </header>

      {/* Mobile quick navigation strip (only below md) */}
      <div className="flex md:hidden items-center gap-4 px-4 py-2 bg-[#0e1014] border-b border-white/10 text-xs font-medium text-slate-300 overflow-x-auto shrink-0">
        <button
          type="button"
          onClick={() => setAiModalOpen(true)}
          className="whitespace-nowrap shrink-0 hover:text-white"
        >
          {isUk ? 'ШІ-фільтр' : 'ИИ-фильтр'}
        </button>
        <button
          type="button"
          onClick={() => setGithubModalOpen(true)}
          className="whitespace-nowrap shrink-0 hover:text-white"
        >
          {isUk ? 'Двигун GitHub' : 'Движок GitHub'}
        </button>
        <button
          type="button"
          onClick={() => setAboutModalOpen(true)}
          className="whitespace-nowrap shrink-0 hover:text-white"
        >
          {isUk ? 'Про проєкт' : 'О проекте'}
        </button>
        <PWAInstallControl lang={lang} compact />
      </div>

      {/* Main Map Viewport */}
      <main className="relative flex-1 w-full min-h-[420px]">
        <ThreatMap
          targets={filteredTargets}
          allTargetsCount={registry.targets.length}
          layerMode={layerMode}
          selectedTargetId={selectedTarget?.id || null}
          onSelectTarget={setSelectedTarget}
          showBorders={showBorders}
          showLabels={showLabels}
          showPowerGrid={showPowerGrid}
          onToggleBorders={() => setShowBorders((v) => !v)}
          onToggleLabels={() => setShowLabels((v) => !v)}
          onTogglePowerGrid={() => setShowPowerGrid((v) => !v)}
          lang={lang}
          onFilterCriticalMru={handleFilterCriticalMru}
        />

        <FilterPanel
          layerMode={layerMode}
          onChangeLayerMode={setLayerMode}
          timePreset={timePreset}
          onChangeTimePreset={setTimePreset}
          dateFrom={dateFrom}
          dateTo={dateTo}
          onChangeDateFrom={setDateFrom}
          onChangeDateTo={setDateTo}
          selectedRelevances={selectedRelevances}
          onToggleRelevance={handleToggleRelevance}
          onSelectAllRelevances={() => setSelectedRelevances(ALL_RELEVANCES)}
          selectedCategories={selectedCategories}
          onToggleCategory={handleToggleCategory}
          onlyShahedOverflights={onlyShahedOverflights}
          onToggleShahedOverflights={() => setOnlyShahedOverflights((v) => !v)}
          showPowerGrid={showPowerGrid}
          onTogglePowerGrid={() => setShowPowerGrid((v) => !v)}
          searchQuery={searchQuery}
          onChangeSearch={setSearchQuery}
          filteredTargets={filteredTargets}
          totalTargets={registry.targets.length}
          onSelectTarget={setSelectedTarget}
          selectedTargetId={selectedTarget?.id || null}
          lang={lang}
          onChangeLang={setLang}
        />

        <TargetDetailDrawer
          target={selectedTarget}
          onClose={() => setSelectedTarget(null)}
          lang={lang}
        />

        <OfflineIndicator lang={lang} />

        {toast && (
          <div
            role="status"
            className={`fixed bottom-16 right-4 z-[650] px-4 py-2.5 rounded-lg border text-xs font-medium shadow-xl backdrop-blur-md ${
              toast.type === 'ok'
                ? 'bg-[#121814]/95 border-emerald-500/40 text-emerald-200'
                : 'bg-[#1a1114]/95 border-red-500/45 text-red-200'
            }`}
          >
            {toast.text}
          </div>
        )}
      </main>

      <AiFilterModal
        open={aiModalOpen}
        onClose={() => setAiModalOpen(false)}
        onRegistryUpdated={(next) => setRegistry(next)}
        lang={lang}
      />

      <GithubEngineModal
        open={githubModalOpen}
        onClose={() => setGithubModalOpen(false)}
        registry={registry}
        onRegistryUpdated={(next) => setRegistry(next)}
        lang={lang}
      />

      <AboutModal
        open={aboutModalOpen}
        onClose={() => setAboutModalOpen(false)}
        lang={lang}
      />
    </div>
  );
}
