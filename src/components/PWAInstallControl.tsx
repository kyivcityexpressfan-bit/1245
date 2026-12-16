import React, { useState } from 'react';
import { Download, Smartphone, X, ExternalLink, PackageOpen, Share } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallControlProps {
  lang: 'uk' | 'ru';
  compact?: boolean;
}

export const PWAInstallControl: React.FC<PWAInstallControlProps> = ({ lang, compact = false }) => {
  const { isInstallable, isInstalled, isIOS, isInIframe, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const isUk = lang === 'uk';

  const handleClick = async () => {
    if (isInstallable) {
      const ok = await install();
      if (!ok) setShowGuide(true);
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={
          compact
            ? 'flex items-center gap-1.5 whitespace-nowrap shrink-0 text-emerald-300 hover:text-emerald-200 transition-colors'
            : 'flex items-center gap-1.5 text-[13px] font-medium text-emerald-300 hover:text-emerald-200 transition-colors whitespace-nowrap shrink-0 pb-0.5 border-b border-transparent'
        }
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>{isUk ? 'Завантажити додаток' : 'Скачать приложение'}</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-[700] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-md bg-[#121418] border border-white/14 rounded-xl shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
              <div className="flex items-center gap-2.5">
                <Smartphone className="w-4 h-4 text-emerald-400" />
                <h2 className="text-sm font-semibold text-slate-100">
                  {isUk ? 'Встановити або завантажити «цілі»' : 'Установить или скачать «цілі»'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Закрити"
                className="p-1 text-slate-400 hover:text-white rounded-md hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs text-slate-300 leading-relaxed">
              {isInstallable ? (
                <button
                  type="button"
                  onClick={async () => {
                    const accepted = await install();
                    if (accepted) setShowGuide(false);
                  }}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold transition-colors"
                >
                  <Download className="w-4 h-4" />
                  {isUk ? 'Встановити додаток зараз' : 'Установить приложение сейчас'}
                </button>
              ) : isIOS ? (
                <div className="p-3.5 rounded-lg bg-white/[0.04] border border-white/10 space-y-2">
                  <div className="font-semibold text-slate-100 flex items-center gap-1.5">
                    <Share className="w-3.5 h-3.5 text-blue-400" />
                    {isUk ? 'Встановлення на iPhone / iPad (Safari):' : 'Установка на iPhone / iPad (Safari):'}
                  </div>
                  <p className="text-slate-300">
                    {isUk
                      ? '1. Натисніть кнопку «Поділитися» у нижній панелі Safari.'
                      : '1. Нажмите кнопку «Поделиться» в нижней панели Safari.'}
                    <br />
                    {isUk
                      ? '2. Оберіть «На початковий екран» (Add to Home Screen) та підтвердьте.'
                      : '2. Выберите «На экран „Домой“» (Add to Home Screen) и подтвердите.'}
                  </p>
                </div>
              ) : (
                <div className="p-3.5 rounded-lg bg-white/[0.04] border border-white/10 space-y-2.5">
                  <div className="font-semibold text-slate-100">
                    {isUk
                      ? 'Встановлення на телефон (Android) або ПК (Windows / macOS):'
                      : 'Установка на телефон (Android) или ПК (Windows / macOS):'}
                  </div>
                  {isInIframe && (
                    <p className="text-amber-200/90">
                      {isUk
                        ? 'Браузер блокує системне встановлення всередині фрейму перегляду. Відкрийте додаток у новій вкладці, після чого з’явиться кнопка встановлення.'
                        : 'Браузер ограничивает системную установку внутри окна предпросмотра. Откройте приложение в отдельной вкладке, чтобы установить его как программу.'}
                    </p>
                  )}
                  <p className="text-slate-300">
                    {isUk
                      ? 'У Chrome / Edge натисніть значок встановлення в адресному рядку або меню (⋮) → «Встановити додаток цілі».'
                      : 'В Chrome / Edge нажмите значок установки в адресной строке или меню (⋮) → «Установить приложение цілі».'}
                  </p>
                  {isInIframe && (
                    <a
                      href={typeof window !== 'undefined' ? window.location.href : '/'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      {isUk ? 'Відкрити в окремій вкладці' : 'Открыть в отдельной вкладке'}
                    </a>
                  )}
                </div>
              )}

              <div className="pt-3 border-t border-white/10 space-y-2">
                <div className="font-semibold text-slate-200">
                  {isUk
                    ? 'Або завантажити файли додатку на пристрій:'
                    : 'Или скачать файлы приложения на устройство:'}
                </div>
                <a
                  href="/api/engine/download-project.zip"
                  download="tsili-app.zip"
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] border border-white/12 text-slate-100 font-medium transition-colors"
                >
                  <PackageOpen className="w-4 h-4 text-emerald-400" />
                  {isUk ? 'Скачати архів додатку (.zip)' : 'Скачать архив приложения (.zip)'}
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
