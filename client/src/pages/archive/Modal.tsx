import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { t, dir } from '../../i18n';

type Props = { title: string; onClose: () => void; children: ReactNode; wide?: boolean };

// Phones: full screen with the title bar kept at the top. Larger screens: a centred sheet.
const Modal = ({ title, onClose, children, wide }: Props) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    // The page behind does not scroll while the dialog is open.
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[60] flex items-stretch sm:items-center justify-center bg-[#2a1d18]/45 sm:backdrop-blur-[2px] sm:p-6" dir={dir}>
      {/* The dialog keeps its size; only the body scrolls, so the title bar never has content above it. */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`sheet w-full h-full sm:h-auto sm:max-h-[calc(100dvh-3rem)] flex flex-col overflow-hidden !rounded-none sm:!rounded-[14px] !border-0 sm:!border ${wide ? 'sm:max-w-5xl' : 'sm:max-w-2xl'}`}
      >
        <div className="shrink-0 bg-sheet flex items-center justify-between gap-3 px-4 sm:px-6 pt-[calc(0.75rem+env(safe-area-inset-top))] sm:pt-5 pb-3 sm:pb-4 border-b border-rule">
          <h3 className="register-title text-lg sm:text-xl min-w-0">{title}</h3>
          <button onClick={onClose} className="w-11 h-11 shrink-0 inline-flex items-center justify-center rounded-lg text-text-muted hover:text-ink hover:bg-iph-gold-cream transition-colors" aria-label={t('إغلاق', 'Close')}>
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:pb-6">{children}</div>
      </div>
    </div>
  );
};

export default Modal;
