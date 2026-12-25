import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { en } from '../../i18n/en';

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
}

/**
 * Native <dialog>: focus is trapped, Esc closes, and focus returns to the opener.
 * Solid background (no blur) so it never stacks blur over the glass cards beneath.
 */
export function Modal({ open, onClose, title, description, children, footer }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="modal-title"
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      className="m-auto w-[min(92vw,32rem)] max-h-[90dvh] glass-strong rounded-2xl p-0 text-ink backdrop:bg-indigo-950/30 backdrop:backdrop-blur-sm"
    >
      {open && (
        <div className="flex max-h-[90dvh] flex-col">
          <header className="flex items-start gap-3 border-b border-line px-5 py-4">
            <div>
              <h2 id="modal-title" className="text-lg font-semibold">{title}</h2>
              {description && <p className="mt-0.5 text-sm text-ink-muted">{description}</p>}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={en.common.close}
              className="ml-auto inline-flex size-9 items-center justify-center rounded-xl hover:bg-slate-100"
            >
              <X aria-hidden className="size-5" />
            </button>
          </header>
          <div className="overflow-y-auto px-5 py-4">{children}</div>
          {footer && <footer className="flex justify-end gap-2 border-t border-line px-5 py-3">{footer}</footer>}
        </div>
      )}
    </dialog>
  );
}
