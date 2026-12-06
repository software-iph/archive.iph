import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';

type Props = { title: string; onClose: () => void; children: ReactNode; wide?: boolean };

const Modal = ({ title, onClose, children, wide }: Props) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center bg-[#2a1d18]/45 backdrop-blur-[2px] overflow-y-auto py-10 px-4" dir="rtl">
      <div role="dialog" aria-modal="true" aria-label={title} className={`sheet w-full ${wide ? 'max-w-5xl' : 'max-w-2xl'}`}>
        <div className="flex items-center justify-between gap-3 px-6 pt-5 pb-4 border-b border-rule">
          <h3 className="register-title text-xl">{title}</h3>
          <button onClick={onClose} className="w-10 h-10 inline-flex items-center justify-center rounded-lg text-text-muted hover:text-ink hover:bg-iph-gold-cream transition-colors" aria-label="إغلاق">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
};

export default Modal;
