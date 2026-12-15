import React, { useState } from 'react';
import {
  Layers,
  Calendar,
  Search,
  ChevronDown,
  ChevronUp,
  ListFilter,
  Flame,
  Crosshair,
  SlidersHorizontal,
  Zap,
} from 'lucide-react';
import { RelevanceLevel, TargetCategory, TargetPoint } from '../types/targets';
import { MapLayerMode } from './ThreatMap';

export type TimePreset = 'all' | '7d' | '30d' | 'archived' | 'custom';

interface FilterPanelProps {
  layerMode: MapLayerMode;
  onChangeLayerMode: (mode: MapLayerMode) => void;
  timePreset: TimePreset;
  onChangeTimePreset: (preset: TimePreset) => void;
  dateFrom: string;
  dateTo: string;
  onChangeDateFrom: (val: string) => void;
  onChangeDateTo: (val: string) => void;
  selectedRelevances: RelevanceLevel[];
  onToggleRelevance: (rel: RelevanceLevel) => void;
  onSelectAllRelevances: () => void;
  selectedCategories: TargetCategory[];
  onToggleCategory: (cat: TargetCategory) => void;
  onlyShahedOverflights: boolean;
  onToggleShahedOverflights: () => void;
  showPowerGrid: boolean;
  onTogglePowerGrid: () => void;
  searchQuery: string;
  onChangeSearch: (q: string) => void;
  filteredTargets: TargetPoint[];
  totalTargets: number;
  onSelectTarget: (target: TargetPoint) => void;
  selectedTargetId: string | null;
  lang: 'uk' | 'ru';
  onChangeLang: (lang: 'uk' | 'ru') => void;
}

const RELEVANCE_OPTIONS: Array<{
  value: RelevanceLevel;
  labelUk: string;
  labelRu: string;
  dotColor: string;
}> = [
  { value: 'critical', labelUk: 'Критична', labelRu: 'Критическая', dotColor: 'bg-red-500' },
  { value: 'high', labelUk: 'Висока', labelRu: 'Высокая', dotColor: 'bg-amber-500' },
  { value: 'medium', labelUk: 'Середня', labelRu: 'Средняя', dotColor: 'bg-cyan-400' },
  { value: 'outdated', labelUk: 'Застаріла', labelRu: 'Устаревшая', dotColor: 'bg-slate-500' },
];

const CATEGORY_OPTIONS: Array<{
  value: TargetCategory;
  labelUk: string;
  labelRu: string;
}> = [
  { value: 'energy', labelUk: 'Енергетика', labelRu: 'Энергетика' },
  { value: 'heating', labelUk: 'Котельні / Тепло', labelRu: 'Котельные / Тепло' },
  { value: 'bridges', labelUk: 'Мости', labelRu: 'Мосты' },
  { value: 'railway', labelUk: 'Залізниця / ЖД', labelRu: 'ЖД инфраструктура' },
  { value: 'fuel_gas', labelUk: 'Паливо / Газ', labelRu: 'Топливо / Газ' },
  { value: 'logistics', labelUk: 'Порти / Логістика', labelRu: 'Порты / Логистика' },
  { value: 'military_industrial', labelUk: 'ВПК / ОПК', labelRu: 'ВПК / ОПК' },
  { value: 'industry', labelUk: 'Підприємства / Виробництво', labelRu: 'Предприятия / Производство' },
  { value: 'aviation', labelUk: 'Авіація', labelRu: 'Авиация' },
  { value: 'hydro', labelUk: 'Гідровузли', labelRu: 'Гидроузлы' },
];

export const FilterPanel: React.FC<FilterPanelProps> = ({
  layerMode,
  onChangeLayerMode,
  timePreset,
  onChangeTimePreset,
  dateFrom,
  dateTo,
  onChangeDateFrom,
  onChangeDateTo,
  selectedRelevances,
  onToggleRelevance,
  onSelectAllRelevances,
  selectedCategories,
  onToggleCategory,
  onlyShahedOverflights,
  onToggleShahedOverflights,
  showPowerGrid,
  onTogglePowerGrid,
  searchQuery,
  onChangeSearch,
  filteredTargets,
  totalTargets,
  onSelectTarget,
  selectedTargetId,
  lang,
  onChangeLang,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [showList, setShowList] = useState(false);

  const isUk = lang === 'uk';

  return (
    <aside className="absolute top-4 left-4 z-[460] w-[calc(100vw-2rem)] sm:w-[356px] max-h-[calc(100vh-100px)] flex flex-col bg-[#121418]/94 border border-white/12 rounded-xl shadow-2xl backdrop-blur-md overflow-hidden">
      {/* Compact Header Bar */}
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <Layers className="w-4 h-4 text-blue-400 shrink-0" />
          <span className="text-sm font-semibold text-slate-100 whitespace-nowrap">
            {isUk ? 'Шари та фільтри' : 'Слои и фильтры'}
          </span>
          <span className="text-xs font-mono tabular-nums text-slate-400 whitespace-nowrap">
            {filteredTargets.length}/{totalTargets}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="flex items-center bg-white/5 rounded-md p-0.5 border border-white/10">
            <button
              type="button"
              onClick={() => onChangeLang('uk')}
              className={`px-1.5 py-0.5 text-[11px] font-medium rounded transition-colors ${
                isUk ? 'bg-blue-500/25 text-blue-300' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              UA
            </button>
            <button
              type="button"
              onClick={() => onChangeLang('ru')}
              className={`px-1.5 py-0.5 text-[11px] font-medium rounded transition-colors ${
                !isUk ? 'bg-blue-500/25 text-blue-300' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              RU
            </button>
          </div>
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            aria-label={collapsed ? 'Розгорнути панель' : 'Згорнути панель'}
            className="p-1.5 text-slate-400 hover:text-slate-100 rounded-md hover:bg-white/8 transition-colors"
          >
            {collapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="overflow-y-auto px-4 py-3.5 space-y-4">
          {/* Layer Selector: Планові цілі vs Цілі на МРУ */}
          <section>
            <div className="text-xs font-medium text-slate-300 mb-2">
              {isUk ? 'Вибір шару мапи' : 'Выбор слоя карты'}
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              <button
                type="button"
                onClick={() => onChangeLayerMode('planned')}
                className={`flex items-start gap-2.5 p-2.5 rounded-lg border text-left transition-colors ${
                  layerMode === 'planned'
                    ? 'bg-amber-500/12 border-amber-500/45 text-slate-100'
                    : 'bg-white/[0.03] border-white/8 text-slate-400 hover:text-slate-200 hover:bg-white/[0.06]'
                }`}
              >
                <Flame
                  className={`w-4 h-4 mt-0.5 shrink-0 ${
                    layerMode === 'planned' ? 'text-amber-400' : 'text-slate-500'
                  }`}
                />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-100">
                    {isUk ? '«Планові цілі» (прогноз)' : '«Плановые цели» (прогноз)'}
                  </div>
                  <div className="text-[11px] text-slate-400 leading-snug mt-0.5">
                    {isUk
                      ? 'Тепловий шар інтенсивності за даними супутникової розвідки та аналітики'
                      : 'Тепловой слой интенсивности по данным космической разведки и аналитики'}
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onChangeLayerMode('mru')}
                className={`flex items-start gap-2.5 p-2.5 rounded-lg border text-left transition-colors ${
                  layerMode === 'mru'
                    ? 'bg-red-500/12 border-red-500/45 text-slate-100'
                    : 'bg-white/[0.03] border-white/8 text-slate-400 hover:text-slate-200 hover:bg-white/[0.06]'
                }`}
              >
                <Crosshair
                  className={`w-4 h-4 mt-0.5 shrink-0 ${
                    layerMode === 'mru' ? 'text-red-400' : 'text-slate-500'
                  }`}
                />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-100">
                    {isUk ? '«Цілі на МРУ» (попередження)' : '«Цели на МРУ» (предупреждение)'}
                  </div>
                  <div className="text-[11px] text-slate-400 leading-snug mt-0.5">
                    {isUk
                      ? 'Оперативний шар окремими маркерами напередодні масованих ударів'
                      : 'Оперативный слой отдельными маркерами накануне массированных ударов'}
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onChangeLayerMode('both')}
                className={`flex items-center justify-between px-3 py-2 rounded-lg border text-xs font-medium transition-colors ${
                  layerMode === 'both'
                    ? 'bg-blue-500/15 border-blue-400/45 text-blue-200'
                    : 'bg-white/[0.03] border-white/8 text-slate-400 hover:text-slate-200 hover:bg-white/[0.06]'
                }`}
              >
                <span className="flex items-center gap-2">
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  {isUk ? 'Комбінований режим (обидва шари)' : 'Комбинированный режим (оба слоя)'}
                </span>
              </button>
            </div>

            {/* Power Transmission Grid (LEP) Overlay Toggle & Status Legend */}
            <div className="mt-2 rounded-lg border border-white/10 bg-white/[0.02] p-2.5">
              <button
                type="button"
                onClick={onTogglePowerGrid}
                className="w-full flex items-center justify-between text-left"
              >
                <span className="flex items-center gap-2 text-xs font-semibold text-slate-100">
                  <Zap
                    className={`w-3.5 h-3.5 shrink-0 ${
                      showPowerGrid ? 'text-amber-400' : 'text-slate-500'
                    }`}
                  />
                  {isUk ? 'Лінії електропередач (330/750 кВ)' : 'Линии электропередачи (330/750 кВ)'}
                </span>
                <span
                  className={`text-[11px] font-medium ${
                    showPowerGrid ? 'text-emerald-400' : 'text-slate-500'
                  }`}
                >
                  {showPowerGrid ? (isUk ? 'Увімк.' : 'Вкл.') : isUk ? 'Вимк.' : 'Выкл.'}
                </span>
              </button>

              {showPowerGrid && (
                <div className="mt-2 pt-2 border-t border-white/8 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-300">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3.5 border-t-2 border-dashed border-red-500 inline-block" />
                    <span className="text-red-300 font-medium">
                      {isUk ? 'Поражені (×)' : 'Поражены (×)'}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3.5 border-t-2 border-dotted border-amber-400 inline-block" />
                    <span>{isUk ? 'Обмежені' : 'Ограничены'}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3.5 border-t-2 border-teal-500 inline-block" />
                    <span>{isUk ? 'У роботі' : 'В работе'}</span>
                  </span>
                </div>
              )}
            </div>
          </section>

          {/* Search input */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onChangeSearch(e.target.value)}
              placeholder={isUk ? 'Пошук міста, області або об’єкта...' : 'Поиск города, области или объекта...'}
              className="w-full pl-8 pr-3 py-2 text-xs bg-white/[0.04] border border-white/10 rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500/60"
            />
          </div>

          {/* Time Filter */}
          <section>
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-300 mb-2">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              <span>{isUk ? 'Період даних (нові та застарілі)' : 'Период данных (новые и устаревшие)'}</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 mb-2">
              {[
                { id: 'all', uk: 'Увесь час', ru: 'Всё время' },
                { id: '7d', uk: 'Останні 7 днів', ru: 'Последние 7 дней' },
                { id: '30d', uk: 'Останні 30 днів', ru: 'Последние 30 дней' },
                { id: 'archived', uk: 'Архів (до 11.2026)', ru: 'Архив (до 11.2026)' },
              ].map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onChangeTimePreset(p.id as TimePreset)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap truncate ${
                    timePreset === p.id
                      ? 'bg-blue-500/20 border-blue-400/50 text-blue-200'
                      : 'bg-white/[0.03] border-white/8 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {isUk ? p.uk : p.ru}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-slate-500 mb-1">
                  {isUk ? 'Від' : 'От'}
                </label>
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => {
                    onChangeDateFrom(e.target.value);
                    onChangeTimePreset('custom');
                  }}
                  className="w-full px-2 py-1.5 text-[11px] font-mono tabular-nums bg-white/[0.04] border border-white/10 rounded-md text-slate-200 focus:outline-none focus:border-blue-500/60"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 mb-1">
                  {isUk ? 'До' : 'До'}
                </label>
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => {
                    onChangeDateTo(e.target.value);
                    onChangeTimePreset('custom');
                  }}
                  className="w-full px-2 py-1.5 text-[11px] font-mono tabular-nums bg-white/[0.04] border border-white/10 rounded-md text-slate-200 focus:outline-none focus:border-blue-500/60"
                />
              </div>
            </div>
          </section>

          {/* Relevance Filter */}
          <section>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-medium text-slate-300">
                {isUk ? 'Ступінь актуальності' : 'Степень актуальности'}
              </span>
              <button
                type="button"
                onClick={onSelectAllRelevances}
                className="text-[11px] text-blue-400 hover:text-blue-300 transition-colors"
              >
                {isUk ? 'Усі' : 'Все'}
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {RELEVANCE_OPTIONS.map((opt) => {
                const active = selectedRelevances.includes(opt.value);
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onToggleRelevance(opt.value)}
                    className={`flex items-center gap-2 px-2.5 py-1.5 rounded-md border text-xs font-medium transition-colors ${
                      active
                        ? 'bg-white/[0.09] border-white/25 text-slate-100'
                        : 'bg-white/[0.02] border-white/8 text-slate-500 hover:text-slate-300'
                    }`}
                  >
                    <span className={`w-2 h-2 rounded-full shrink-0 ${opt.dotColor}`} />
                    <span className="truncate">{isUk ? opt.labelUk : opt.labelRu}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Categories Filter */}
          <section>
            <div className="text-xs font-medium text-slate-300 mb-2">
              {isUk ? 'Типи об’єктів' : 'Типы объектов'}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {CATEGORY_OPTIONS.map((cat) => {
                const active =
                  selectedCategories.length === 0 || selectedCategories.includes(cat.value);
                const explicit = selectedCategories.includes(cat.value);
                return (
                  <button
                    key={cat.value}
                    type="button"
                    onClick={() => onToggleCategory(cat.value)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap ${
                      explicit
                        ? 'bg-blue-500/20 border-blue-400/50 text-blue-200'
                        : active
                          ? 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.08]'
                          : 'bg-white/[0.02] border-white/6 text-slate-500 hover:text-slate-300'
                    }`}
                  >
                    {isUk ? cat.labelUk : cat.labelRu}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Shahed / Jet Shahed Overflight Filter */}
          <section>
            <button
              type="button"
              onClick={onToggleShahedOverflights}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg border text-left transition-colors ${
                onlyShahedOverflights
                  ? 'bg-red-500/15 border-red-500/45 text-red-100'
                  : 'bg-white/[0.03] border-white/10 text-slate-300 hover:bg-white/[0.06]'
              }`}
            >
              <span className="w-5 h-5 rounded-full bg-red-600 text-white text-[11px] font-extrabold flex items-center justify-center border border-white/80 shrink-0">
                !
              </span>
              <div className="min-w-0">
                <div className="text-xs font-semibold leading-tight">
                  {isUk
                    ? 'Лише цілі з прольотом «Шахедів»'
                    : 'Только цели с пролётом «Шахедов»'}
                </div>
                <div className="text-[11px] text-slate-400 leading-snug mt-0.5">
                  {isUk
                    ? 'Звичайні та реактивні БпЛА над об’єктом'
                    : 'Обычные и реактивные БпЛА над объектом'}
                </div>
              </div>
            </button>
          </section>

          {/* Toggleable inline target list */}
          <section className="pt-2 border-t border-white/10">
            <button
              type="button"
              onClick={() => setShowList((v) => !v)}
              className="w-full flex items-center justify-between py-1.5 text-xs font-medium text-slate-200 hover:text-white transition-colors"
            >
              <span className="flex items-center gap-2">
                <ListFilter className="w-3.5 h-3.5 text-blue-400" />
                {isUk ? 'Перелік відфільтрованих цілей' : 'Список отфильтрованных целей'}
              </span>
              <span className="font-mono tabular-nums text-slate-400">
                {filteredTargets.length}
              </span>
            </button>

            {showList && (
              <div className="mt-2 max-h-52 overflow-y-auto divide-y divide-white/8 border border-white/10 rounded-lg bg-black/25">
                {filteredTargets.length === 0 ? (
                  <div className="p-3 text-xs text-slate-500 text-center">
                    {isUk
                      ? 'За обраними фільтрами цілей не знайдено.'
                      : 'По выбранным фильтрам целей не найдено.'}
                  </div>
                ) : (
                  filteredTargets.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onSelectTarget(t)}
                      className={`w-full text-left px-3 py-2 hover:bg-white/[0.06] transition-colors ${
                        t.id === selectedTargetId ? 'bg-blue-500/15' : ''
                      }`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        {t.shahedOverflight && (
                          <span
                            title={
                              t.jetShahed
                                ? isUk
                                  ? 'Реактивні Шахеди'
                                  : 'Реактивные Шахеды'
                                : isUk
                                  ? 'Проліт Шахедів'
                                  : 'Пролёт Шахедов'
                            }
                            className={`w-4 h-4 rounded-full text-white text-[10px] font-extrabold inline-flex items-center justify-center shrink-0 ${
                              t.jetShahed ? 'bg-red-800 ring-1 ring-red-400' : 'bg-red-600'
                            }`}
                          >
                            !
                          </span>
                        )}
                        <div className="text-xs font-medium text-slate-100 truncate">{t.title}</div>
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mt-0.5">
                        <span>{t.settlement}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {new Date(t.updatedAt).toLocaleDateString('uk-UA')}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            t.relevance === 'critical'
                              ? 'text-red-400'
                              : t.relevance === 'high'
                                ? 'text-amber-400'
                                : t.relevance === 'medium'
                                  ? 'text-cyan-400'
                                  : 'text-slate-500'
                          }
                        >
                          {t.relevanceScore}%
                        </span>
                      </div>
                    </button>
                  ))
                )}
              </div>
            )}
          </section>
        </div>
      )}
    </aside>
  );
};
