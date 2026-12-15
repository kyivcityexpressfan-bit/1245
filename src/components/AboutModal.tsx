import React from 'react';
import { X, Flame, Crosshair, ShieldCheck } from 'lucide-react';

interface AboutModalProps {
  open: boolean;
  onClose: () => void;
  lang: 'uk' | 'ru';
}

export const AboutModal: React.FC<AboutModalProps> = ({ open, onClose, lang }) => {
  if (!open) return null;
  const isUk = lang === 'uk';

  return (
    <div className="fixed inset-0 z-[600] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-xl bg-[#121418] border border-white/14 rounded-xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <h2 className="text-base font-semibold text-slate-100">
            {isUk ? 'Методологія мапи «цілі»' : 'Методология карты «цілі»'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрити"
            className="p-1.5 text-slate-400 hover:text-white rounded-md hover:bg-white/10 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 text-xs text-slate-300 leading-relaxed">
          <div className="flex items-start gap-3">
            <Flame className="w-4 h-4 text-amber-400 mt-0.5 shrink-0" />
            <div>
              <div className="font-semibold text-slate-100 mb-1">
                {isUk ? '«Планові цілі» (прогноз)' : '«Плановые цели» (прогноз)'}
              </div>
              <p className="text-slate-400">
                {isUk
                  ? 'Тепловий шар інтенсивності, сформований на основі аналізу відкритих даних та алгоритмів ведення противником космічної розвідки. Яскравість зон показує концентрацію потенційних об’єктів інтересу.'
                  : 'Тепловой слой интенсивности, сформированный на основе анализа открытых данных и алгоритмов ведения противником космической разведки. Яркость пятен показывает концентрацию потенциальных объектов интереса.'}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <Crosshair className="w-4 h-4 text-red-400 mt-0.5 shrink-0" />
            <div>
              <div className="font-semibold text-slate-100 mb-1">
                {isUk ? '«Цілі на МРУ» (попередження)' : '«Цели на МРУ» (предупреждение)'}
              </div>
              <p className="text-slate-400">
                {isUk
                  ? 'Оперативний шар, який активується напередодні масованих ракетних або комбінованих ударів. Небезпечні зони позначаються окремими маркерами із зазначенням ступеня актуальності.'
                  : 'Оперативный слой, активируемый накануне массированных ракетных или комбинированных ударов. Опасные зоны обозначаются отдельными маркерами с указанием степени актуальности.'}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <ShieldCheck className="w-4 h-4 text-blue-400 mt-0.5 shrink-0" />
            <div>
              <div className="font-semibold text-slate-100 mb-1">
                {isUk
                  ? 'ШІ-фільтрація та анонімність даних'
                  : 'ИИ-фильтрация и анонимность данных'}
              </div>
              <p className="text-slate-400">
                {isUk
                  ? 'Система автоматично відсіює поточні повідомлення про шахеди та ракети в польоті, залишаючи лише інформацію про плановані цілі (як нові, так і архівні). Відомості про першоджерела ніде не публікуються.'
                  : 'Система автоматически отсеивает текущие сообщения о шахедах и ракетах в полете, оставляя только информацию о планируемых целях (как новых, так и устаревших). Сведения о первоисточниках нигде не публикуются.'}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
