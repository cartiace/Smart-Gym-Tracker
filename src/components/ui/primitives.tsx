import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, AlertTriangle, CheckCircle2, Info, ChevronDown } from 'lucide-react';
import { cn } from '../../lib/utils';

// ---------------- BUTTON ----------------

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg' | 'icon';
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size = 'md', type = 'button', ...props }, ref) => {
    const base =
      'inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-all duration-150 select-none cursor-pointer disabled:opacity-45 disabled:pointer-events-none active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]';

    const variants = {
      primary:
        'bg-[var(--accent)] text-[var(--accent-text)] hover:bg-[var(--accent-hover)] shadow-[0_0_24px_rgba(200,241,53,0.14)]',
      secondary:
        'bg-[var(--surface-2)] text-[var(--text)] border border-[var(--border)] hover:bg-[var(--surface-hover)] hover:border-[var(--border-strong)]',
      outline:
        'bg-transparent text-[var(--text)] border border-[var(--border-strong)] hover:bg-[var(--surface-2)]',
      ghost: 'bg-transparent text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-2)]',
      danger: 'bg-[rgba(239,68,68,0.14)] text-[#f87171] border border-[rgba(239,68,68,0.28)] hover:bg-[rgba(239,68,68,0.24)]',
    };

    const sizes = {
      sm: 'h-9 px-3 text-xs',
      md: 'h-11 px-4 text-sm',
      lg: 'h-13 px-6 text-base rounded-2xl',
      icon: 'h-10 w-10 p-0',
    };

    return (
      <button
        ref={ref}
        type={type}
        className={cn(base, variants[variant], sizes[size], className)}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';

// ---------------- CARD ----------------

export const Card: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ className, ...props }) => (
  <div
    className={cn(
      'rounded-2xl bg-[var(--surface)] border border-[var(--border)] transition-colors',
      className
    )}
    {...props}
  />
);

// ---------------- BADGE ----------------

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: 'default' | 'accent' | 'success' | 'warning' | 'danger' | 'info' | 'muted';
}

export const Badge: React.FC<BadgeProps> = ({ className, variant = 'default', ...props }) => {
  const variants = {
    default: 'bg-[var(--surface-2)] text-[var(--text)] border border-[var(--border)]',
    accent: 'bg-[var(--accent-soft)] text-[var(--accent)] border border-[rgba(200,241,53,0.28)]',
    success: 'bg-[rgba(34,197,94,0.14)] text-[#4ade80] border border-[rgba(34,197,94,0.28)]',
    warning: 'bg-[rgba(245,158,11,0.14)] text-[#fbbf24] border border-[rgba(245,158,11,0.28)]',
    danger: 'bg-[rgba(239,68,68,0.14)] text-[#f87171] border border-[rgba(239,68,68,0.28)]',
    info: 'bg-[rgba(56,189,248,0.14)] text-[#38bdf8] border border-[rgba(56,189,248,0.28)]',
    muted: 'bg-transparent text-[var(--text-dim)] border border-[var(--border)]',
  };

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-wide whitespace-nowrap shrink-0',
        variants[variant],
        className
      )}
      {...props}
    />
  );
};

// ---------------- INPUT / TEXTAREA / SELECT ----------------

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        'h-11 w-full rounded-xl bg-[var(--surface-2)] border border-[var(--border)] px-3.5 text-sm text-[var(--text)] placeholder:text-[var(--text-dim)] transition-colors focus:border-[var(--accent)] focus:outline-none',
        className
      )}
      {...props}
    />
  )
);
Input.displayName = 'Input';

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => (
    <textarea
      ref={ref}
      className={cn(
        'min-h-[88px] w-full rounded-xl bg-[var(--surface-2)] border border-[var(--border)] px-3.5 py-2.5 text-sm text-[var(--text)] placeholder:text-[var(--text-dim)] transition-colors focus:border-[var(--accent)] focus:outline-none resize-y',
        className
      )}
      {...props}
    />
  )
);
Textarea.displayName = 'Textarea';

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, children, ...props }, ref) => (
    <div className="relative w-full">
      <select
        ref={ref}
        className={cn(
          'appearance-none h-11 w-full rounded-xl bg-[var(--surface-2)] border border-[var(--border)] pl-3.5 pr-9 py-2 text-sm leading-snug text-[var(--text)] transition-colors focus:border-[var(--accent)] focus:outline-none cursor-pointer',
          className
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDown className="pointer-events-none h-4 w-4 text-[var(--text-muted)] absolute right-3 top-1/2 -translate-y-1/2" />
    </div>
  )
);
Select.displayName = 'Select';

// ---------------- SWITCH ----------------

export const Switch: React.FC<{
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  ariaLabel?: string;
}> = ({ checked, onCheckedChange, disabled, ariaLabel }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={ariaLabel}
    disabled={disabled}
    onClick={() => onCheckedChange(!checked)}
    className={cn(
      'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer disabled:opacity-45',
      checked
        ? 'bg-[var(--accent)] border-transparent'
        : 'bg-[var(--surface-2)] border-[var(--border-strong)]'
    )}
  >
    <span
      className={cn(
        'inline-block h-4.5 w-4.5 rounded-full transition-transform',
        checked ? 'translate-x-5.5 bg-[var(--accent-text)]' : 'translate-x-0.5 bg-[var(--text-muted)]'
      )}
    />
  </button>
);

// ---------------- LABEL ----------------

export const Label: React.FC<React.LabelHTMLAttributes<HTMLLabelElement>> = ({ className, ...props }) => (
  <label
    className={cn('block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1.5', className)}
    {...props}
  />
);

// ---------------- MODAL / DIALOG ----------------

export const Modal: React.FC<{
  open: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  children: React.ReactNode;
  maxWidthClass?: string;
}> = ({ open, onClose, title, description, children, maxWidthClass = 'max-w-lg' }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        className={cn(
          'relative w-full max-h-[92dvh] sm:max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[var(--surface)] border border-[var(--border-strong)] shadow-2xl overflow-hidden opacity-100',
          maxWidthClass
        )}
        onClick={(e) => e.stopPropagation()}
      >
        {(title || description) && (
          <div className="flex items-start justify-between gap-4 px-5 pt-5 pb-3.5 border-b border-[var(--border)] bg-[var(--surface)] shrink-0">
            <div>
              {title && <h2 className="font-display text-lg font-bold text-[var(--text)]">{title}</h2>}
              {description && <p className="text-xs text-[var(--text-muted)] mt-0.5">{description}</p>}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close dialog"
              className="h-9 w-9 rounded-xl flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-2)] transition-colors cursor-pointer shrink-0"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        )}
        <div className="overflow-y-auto px-5 py-4 flex-1 min-h-0 bg-[var(--surface)]">{children}</div>
      </div>
    </div>,
    document.body
  );
};

// ---------------- CONFIRM DIALOG ----------------

export const ConfirmDialog: React.FC<{
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  confirmLabel?: string;
  destructive?: boolean;
}> = ({ open, onClose, onConfirm, title, message, confirmLabel = 'Confirm', destructive = false }) => (
  <Modal open={open} onClose={onClose} title={title} maxWidthClass="max-w-sm">
    <div className="space-y-5">
      <div className="flex items-start gap-3">
        {destructive && <AlertTriangle className="h-5 w-5 text-[#f87171] shrink-0 mt-0.5" />}
        <p className="text-sm text-[var(--text-muted)] leading-relaxed">{message}</p>
      </div>
      <div className="flex gap-2.5 justify-end">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button
          variant={destructive ? 'danger' : 'primary'}
          onClick={() => {
            onConfirm();
            onClose();
          }}
        >
          {confirmLabel}
        </Button>
      </div>
    </div>
  </Modal>
);

// ---------------- EMPTY STATE ----------------

export const EmptyState: React.FC<{
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ icon, title, description, action }) => (
  <Card className="p-8 text-center flex flex-col items-center justify-center border-dashed">
    <div className="h-12 w-12 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center mb-4">
      {icon}
    </div>
    <h3 className="font-display text-base font-bold text-[var(--text)]">{title}</h3>
    <p className="text-sm text-[var(--text-muted)] mt-1.5 max-w-sm leading-relaxed">{description}</p>
    {action && <div className="mt-5">{action}</div>}
  </Card>
);

// ---------------- TOAST CONTAINER ----------------

export const ToastContainer: React.FC<{
  toasts: Array<{ id: string; title: string; description?: string; variant?: 'default' | 'success' | 'error' }>;
  onDismiss: (id: string) => void;
}> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;
  return (
    <div className="fixed top-[max(1rem,calc(env(safe-area-inset-top)+0.5rem))] inset-x-4 sm:left-auto sm:right-4 z-[60] flex flex-col gap-2 sm:w-full max-w-sm mx-auto sm:mx-0 pointer-events-none">
      {toasts.map((t) => {
        const icon =
          t.variant === 'success' ? (
            <CheckCircle2 className="h-4.5 w-4.5 text-[var(--accent)] shrink-0 mt-0.5" />
          ) : t.variant === 'error' ? (
            <AlertTriangle className="h-4.5 w-4.5 text-[#f87171] shrink-0 mt-0.5" />
          ) : (
            <Info className="h-4.5 w-4.5 text-[var(--info)] shrink-0 mt-0.5" />
          );
        return (
          <div
            key={t.id}
            className="pointer-events-auto flex items-start gap-3 rounded-2xl bg-[var(--surface)] border border-[var(--border-strong)] px-4 py-3 shadow-2xl"
          >
            {icon}
            <div className="flex-1 min-w-0">
              <div className="text-sm font-semibold text-[var(--text)]">{t.title}</div>
              {t.description && <div className="text-xs text-[var(--text-muted)] mt-0.5">{t.description}</div>}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              aria-label="Dismiss notification"
              className="text-[var(--text-dim)] hover:text-[var(--text)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
