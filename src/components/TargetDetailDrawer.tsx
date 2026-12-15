import React from 'react';
import { X, MapPin, Clock, GitCommitHorizontal, ShieldAlert } from 'lucide-react';
import { TargetPoint, RelevanceLevel } from '../types/targets';

interface TargetDetailDrawerProps {
  target: TargetPoint | null;
  onClose: () => void;
  lang: 'uk' | 'ru';
}

const CATEGORY_LABELS: Record<string, { uk: string; ru: string }> = {
  energy: { uk: 'Енергетична інфраструктура', ru: 'Энергетическая инфраструктура' },
  heating: { uk: 'Котельні та теплопостачання', ru: 'Котельные и теплоснабжение' },
  bridges: { uk: 'Мостовий перехід', ru: 'Мостовой переход' },
  railway: { uk: 'Залізнична інфраструктура', ru: 'Железнодорожная инфраструктура' },
  fuel_gas: { uk: 'Паливно-газовий сектор', ru: 'Топливно-газовый сектор' },
  logistics: { uk: 'Порти та логістика', ru: 'Порты и логистика' },
  military_industrial: { uk: 'Оборонно-промисловий об’єкт', ru: 'Оборонно-промышленный объект' },
  industry: { uk: 'Промислове підприємство / виробництво', ru: 'Промышленное предприятие / производство' },
  aviation: { uk: 'Авіаційна інфраструктура', ru: 'Авиационная инфраструктура' },
  hydro: { uk: 'Гідроенергетичний вузол', ru: 'Гидроэнергетический узел' },
};

const RELEVANCE_META: Record<RelevanceLevel, { uk: string; ru: string; textClass: string }> = {
  critical: { uk: 'Критична', ru: 'Критическая', textClass: 'text-red-400' },
  high: { uk: 'Висока', ru: 'Высокая', textClass: 'text-amber-400' },
  medium: { uk: 'Середня', ru: 'Средняя', textClass: 'text-cyan-400' },
  outdated: { uk: 'Застаріла', ru: 'Устаревшая', textClass: 'text-slate-400' },
};

export const TargetDetailDrawer: React.FC<TargetDetailDrawerProps> = ({
  target,
  onClose,
  lang,
}) => {
  if (!target) return null;

  const isUk = lang === 'uk';
  const relMeta = RELEVANCE_META[target.relevance] || RELEVANCE_META.medium;
  const catLabel = CATEGORY_LABELS[target.category]
    ? isUk
      ? CATEGORY_LABELS[target.category].uk
      : CATEGORY_LABELS[target.category].ru
    : target.category;

  return (
    <aside className="absolute top-4 right-16 z-[470] w-[calc(100vw-5.5rem)] sm:w-[380px] max-h-[calc(100vh-100px)] flex flex-col bg-[#121418]/96 border border-white/14 rounded-xl shadow-2xl backdrop-blur-md overflow-hidden">
      <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-white/10">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-medium mb-1">
            <span className={relMeta.textClass}>{isUk ? relMeta.uk : relMeta.ru}</span>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <span className="font-mono tabular-nums text-slate-300">
              {target.relevanceScore}/100
            </span>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <span className="text-slate-400">{catLabel}</span>
          </div>
          <h2 className="text-base font-semibold text-slate-100 leading-snug">{target.title}</h2>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Закрити картку цілі"
          className="p-1.5 text-slate-400 hover:text-white rounded-md hover:bg-white/10 transition-colors shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="overflow-y-auto px-5 py-4 space-y-4">
        {/* Location & Coordinates */}
        <div className="space-y-1.5 text-xs text-slate-300">
          <div className="flex items-center gap-2">
            <MapPin className="w-3.5 h-3.5 text-blue-400 shrink-0" />
            <span>
              {target.settlement}, {target.region}
            </span>
          </div>
          <div className="flex items-center gap-2 font-mono tabular-nums text-slate-400">
            <span className="pl-5">
              {target.lat.toFixed(4)}° N, {target.lng.toFixed(4)}° E
            </span>
          </div>
        </div>

        {/* Dates & Commit SHA */}
        <div className="grid grid-cols-2 gap-3 py-3 border-y border-white/10 text-xs">
          <div>
            <div className="text-[11px] text-slate-500 flex items-center gap-1.5 mb-0.5">
              <Clock className="w-3 h-3" />
              {isUk ? 'Перша фіксація' : 'Первая фиксация'}
            </div>
            <div className="font-mono tabular-nums text-slate-200">
              {new Date(target.detectedAt).toLocaleDateString('uk-UA')}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500 flex items-center gap-1.5 mb-0.5">
              <GitCommitHorizontal className="w-3 h-3" />
              {isUk ? 'Оновлено / Ревізія' : 'Обновлено / Ревизия'}
            </div>
            <div className="font-mono tabular-nums text-slate-200">
              {new Date(target.updatedAt).toLocaleDateString('uk-UA')} · {target.commitSha}
            </div>
          </div>
        </div>

        {/* Shahed / Jet Shahed Overflight Alert */}
        {target.shahedOverflight && (
          <div className="rounded-lg border border-red-500/35 bg-red-500/10 p-3 flex items-start gap-2.5">
            <span
              className={`w-5 h-5 rounded-full text-white text-xs font-extrabold flex items-center justify-center border border-white/80 shrink-0 mt-0.5 ${
                target.jetShahed ? 'bg-red-800' : 'bg-red-600'
              }`}
            >
              !
            </span>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-red-200">
                {target.jetShahed
                  ? isUk
                    ? 'Фіксувався проліт реактивних «Шахедів» над об’єктом'
                    : 'Фиксировался пролёт реактивных «Шахедов» над объектом'
                  : isUk
                    ? 'Фіксувався проліт БпЛА «Шахед» над об’єктом'
                    : 'Фиксировался пролёт БпЛА «Шахед» над объектом'}
              </div>
              {target.overflightNote && (
                <p className="text-[11px] text-slate-300 leading-relaxed mt-1">
                  {target.overflightNote}
                </p>
              )}
            </div>
          </div>
        )}

        {/* Assessment */}
        <div>
          <div className="text-xs font-medium text-slate-300 mb-1.5">
            {isUk ? 'Аналітична оцінка планування' : 'Аналитическая оценка планирования'}
          </div>
          <p className="text-xs text-slate-300 leading-relaxed">{target.assessment}</p>
        </div>

        {/* Threat vectors */}
        {target.threatTypes.length > 0 && (
          <div>
            <div className="text-xs font-medium text-slate-300 mb-1.5 flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
              {isUk ? 'Прогнозовані засоби ураження' : 'Прогнозируемые средства поражения'}
            </div>
            <div className="text-xs text-slate-400 leading-relaxed">
              {target.threatTypes.join(' · ')}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
