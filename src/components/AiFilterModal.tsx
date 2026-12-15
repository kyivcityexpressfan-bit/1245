import React, { useState } from 'react';
import { X, Sparkles, CheckCircle2, Ban, Loader2 } from 'lucide-react';
import { AiFilterResult, TargetRegistryState } from '../types/targets';

interface AiFilterModalProps {
  open: boolean;
  onClose: () => void;
  onRegistryUpdated: (state: TargetRegistryState) => void;
  lang: 'uk' | 'ru';
}

const SAMPLE_MESSAGES = `Увага! 4 БпЛА «Шахед» курсом на Білу Церкву, очікуйте за 20 хвилин.
Зафіксовано активну космічну дорозвідку вузлової підстанції 330 кВ у районі м. Шепетівка та об’єктів видачі потужності в межах підготовки до майбутніх ударів.
Зліт МіГ-31К з аеродрому Саваслейка, ракетна небезпека по всій Україні!
Агресор накопичує дані щодо газокомпресорної станції поблизу Диканьки (Полтавська область) як пріоритетної планової цілі на зимовий період.`;

export const AiFilterModal: React.FC<AiFilterModalProps> = ({
  open,
  onClose,
  onRegistryUpdated,
  lang,
}) => {
  const [rawText, setRawText] = useState(SAMPLE_MESSAGES);
  const [autoCommit, setAutoCommit] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<{
    results: Array<{
      isPlannedTarget: boolean;
      isActiveProjectileNoise: boolean;
      rejectionReason?: string;
      targets: AiFilterResult['extractedTargets'];
    }>;
    acceptedCount: number;
    rejectedCount: number;
    added: number;
    updated: number;
  } | null>(null);

  if (!open) return null;

  const isUk = lang === 'uk';

  const handleRunFilter = async () => {
    const messages = rawText
      .split(/\n+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 5);

    if (messages.length === 0) {
      setError(isUk ? 'Введіть хоча б одне повідомлення.' : 'Введите хотя бы одно сообщение.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/ai/filter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages, autoCommit }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Помилка ШІ-фільтрації');
      }
      setAnalysis(data);
      if (data.registry) {
        onRegistryUpdated(data.registry);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Помилка запиту до ШІ');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[600] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-3xl max-h-[88vh] flex flex-col bg-[#121418] border border-white/14 rounded-xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-4 h-4 text-blue-400" />
            <h2 className="text-base font-semibold text-slate-100">
              {isUk ? 'ШІ-фільтр планових цілей' : 'ИИ-фильтр плановых целей'}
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

        <div className="overflow-y-auto p-6 space-y-5">
          <p className="text-xs text-slate-400 leading-relaxed">
            {isUk
              ? 'Нейромережа відокремлює інформацію про планові об’єкти для ударів від оперативного шуму (шахеди в польоті, зльоти авіації, поточні пуски ракет). Усі згадки про першоджерела автоматично видаляються.'
              : 'Нейросеть отделяет информацию о планируемых объектах для ударов от оперативного шума (шахеды в полете, взлеты авиации, текущие пуски ракет). Все упоминания первоисточников автоматически удаляются.'}
          </p>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-medium text-slate-300">
                {isUk
                  ? 'Повідомлення для аналізу (кожне з нового рядка)'
                  : 'Сообщения для анализа (каждое с новой строки)'}
              </label>
              <button
                type="button"
                onClick={() => setRawText(SAMPLE_MESSAGES)}
                className="text-xs text-blue-400 hover:text-blue-300 transition-colors"
              >
                {isUk ? 'Завантажити тестовий набір' : 'Загрузить тестовый набор'}
              </button>
            </div>
            <textarea
              rows={5}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              className="w-full p-3 text-xs bg-white/[0.04] border border-white/12 rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500/60 leading-relaxed"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4">
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={autoCommit}
                onChange={(e) => setAutoCommit(e.target.checked)}
                className="rounded border-white/20 bg-white/5 text-blue-500 focus:ring-blue-500"
              />
              <span>
                {isUk
                  ? 'Одразу додати підтверджені цілі на мапу та зафіксувати у GitHub-реєстрі'
                  : 'Сразу добавить подтверждённые цели на карту и зафиксировать в GitHub-реестре'}
              </span>
            </label>

            <button
              type="button"
              disabled={loading}
              onClick={handleRunFilter}
              className="flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white transition-colors whitespace-nowrap"
            >
              {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {loading
                ? isUk
                  ? 'Аналіз повідомлень...'
                  : 'Анализ сообщений...'
                : isUk
                  ? 'Запустити ШІ-фільтр'
                  : 'Запустить ИИ-фильтр'}
            </button>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/35 text-xs text-red-300">
              {error}
            </div>
          )}

          {analysis && (
            <div className="space-y-3 pt-4 border-t border-white/10">
              <div className="flex items-center gap-3 text-xs text-slate-300">
                <span>
                  {isUk ? 'Прийнято планових цілей:' : 'Принято плановых целей:'}{' '}
                  <strong className="font-mono tabular-nums text-emerald-400">
                    {analysis.acceptedCount}
                  </strong>
                </span>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span>
                  {isUk ? 'Відхилено (шум/польоти):' : 'Отклонено (шум/полеты):'}{' '}
                  <strong className="font-mono tabular-nums text-slate-400">
                    {analysis.rejectedCount}
                  </strong>
                </span>
                {(analysis.added > 0 || analysis.updated > 0) && (
                  <>
                    <span aria-hidden="true" className="text-slate-600">
                      ·
                    </span>
                    <span className="text-blue-300 font-mono tabular-nums">
                      +{analysis.added} нових / {analysis.updated} оновлено
                    </span>
                  </>
                )}
              </div>

              <div className="space-y-2">
                {analysis.results.map((item, idx) => (
                  <div
                    key={idx}
                    className="p-3.5 rounded-lg border border-white/10 bg-white/[0.02] space-y-2"
                  >
                    <div className="flex items-center gap-2 text-xs font-medium">
                      {item.isPlannedTarget ? (
                        <>
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                          <span className="text-emerald-300">
                            {isUk ? 'Прийнято: планова ціль' : 'Принято: плановая цель'}
                          </span>
                        </>
                      ) : (
                        <>
                          <Ban className="w-4 h-4 text-slate-400 shrink-0" />
                          <span className="text-slate-400">
                            {isUk ? 'Відхилено:' : 'Отклонено:'}{' '}
                            {item.rejectionReason ||
                              (isUk
                                ? 'Поточний рух засобів ураження (не планова ціль)'
                                : 'Текущее движение средств поражения (не плановая цель)')}
                          </span>
                        </>
                      )}
                    </div>

                    {item.isPlannedTarget &&
                      item.targets.map((t, tIdx) => (
                        <div key={tIdx} className="pl-6 text-xs space-y-1">
                          <div className="font-semibold text-slate-100">{t.title}</div>
                          <div className="text-slate-400 font-mono tabular-nums">
                            {t.settlement}, {t.region} · {t.lat.toFixed(3)}, {t.lng.toFixed(3)} ·{' '}
                            {t.relevance} ({t.relevanceScore}/100)
                          </div>
                          <p className="text-slate-300 leading-relaxed">{t.assessment}</p>
                        </div>
                      ))}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
