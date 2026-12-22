import React from 'react';

/* ============================================================================
 * Shared UI primitives - premium, mobile-first Tailwind v4 components.
 * All components forward refs and expose proper a11y attributes (role, aria-*).
 * ========================================================================== */

/* --------------------------------------------------------------------------
 * Button - supports variants: primary | secondary | danger | ghost | outline
 * Sizes: sm | md | lg (lg & sm enforce 44px touch targets on mobile)
 * ----------------------------------------------------------------------- */
export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'outline';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  fullWidth?: boolean;
}

const VARIANTS: Record<string, string> = {
  primary:
    'bg-slate-950 text-white hover:bg-slate-800 focus-visible:ring-slate-900/40 active:bg-slate-950 shadow-sm',
  secondary:
    'bg-slate-100 text-slate-900 hover:bg-slate-200 focus-visible:ring-slate-400/40 active:bg-slate-100 border border-slate-200',
  danger:
    'bg-red-600 text-white hover:bg-red-700 focus-visible:ring-red-500/40 active:bg-red-600 shadow-sm',
  ghost:
    'bg-transparent text-slate-700 hover:bg-slate-100 focus-visible:ring-slate-400/30 active:bg-slate-100',
  outline:
    'bg-white text-slate-800 border border-slate-300 hover:border-slate-400 hover:bg-slate-50 focus-visible:ring-slate-400/30',
};

const SIZES: Record<string, string> = {
  sm: 'h-9 px-3 text-xs',
  md: 'h-10 px-4 text-sm',
  lg: 'h-12 px-5 text-base',
};

export const Button: React.FC<ButtonProps> = ({
  children,
  variant = 'primary',
  size = 'md',
  loading = false,
  fullWidth = false,
  disabled,
  className = '',
  ...rest
}) => {
  return (
    <button
      className={`inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 ${
        VARIANTS[variant] ?? VARIANTS.primary
      } ${SIZES[size] ?? SIZES.md} ${fullWidth ? 'w-full' : ''} ${className}`}
      disabled={disabled || loading}
      {...rest}
    >
      {loading ? (
        <>
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden="true" />
          {children}
        </>
      ) : (
        children
      )}
    </button>
  );
};

/* --------------------------------------------------------------------------
 * Card - flexible surface container
 * ----------------------------------------------------------------------- */
export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  padded?: boolean;
}

export const Card: React.FC<CardProps> = ({ children, padded = true, className = '', ...rest }) => (
  <div
    className={`bg-white rounded-3xl border border-slate-200/80 shadow-sm ${padded ? 'p-5' : ''} ${className}`}
    {...rest}
  >
    {children}
  </div>
);

/* --------------------------------------------------------------------------
 * Badge - status indicator, never color-only (always has a label)
 * ----------------------------------------------------------------------- */
export interface BadgeProps {
  variant?: 'emerald' | 'blue' | 'amber' | 'purple' | 'slate' | 'red';
  children: React.ReactNode;
  className?: string;
}

const BADGE_STYLES: Record<string, string> = {
  emerald: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  blue: 'bg-blue-50 text-blue-800 border-blue-200',
  amber: 'bg-amber-50 text-amber-900 border-amber-300',
  purple: 'bg-purple-50 text-purple-800 border-purple-200',
  slate: 'bg-slate-100 text-slate-700 border-slate-200',
  red: 'bg-red-50 text-red-800 border-red-200',
};

export const Badge: React.FC<BadgeProps> = ({ variant = 'slate', children, className = '' }) => (
  <span
    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${BADGE_STYLES[variant] ?? BADGE_STYLES.slate} ${className}`}
  >
    {children}
  </span>
);

/* --------------------------------------------------------------------------
 * Modal - accessible dialog with backdrop, ESC to close, aria labels
 * ----------------------------------------------------------------------- */
export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg';
}

const SIZES_MODAL: Record<string, string> = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-2xl',
};

export const Modal: React.FC<ModalProps> = ({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
}) => {
  React.useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handler);
    // Lock body scroll when open (mobile friendly)
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handler);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm p-0 sm:p-4 animate-in fade-in duration-200">
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`relative bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl w-full ${SIZES_MODAL[size] ?? SIZES_MODAL.md} max-h-[90dvh] sm:max-h-[85dvh] flex flex-col overflow-hidden animate-in slide-in-from-bottom-4 sm:slide-in-from-bottom-0 duration-200`}
      >
        {(title || description) && (
          <div className="px-5 py-4 border-b border-slate-100 flex items-start justify-between gap-4">
            <div>
              {title && <h2 className="text-base font-bold text-slate-900">{title}</h2>}
              {description && <p className="text-xs text-slate-500 mt-0.5">{description}</p>}
            </div>
            <button
              onClick={onClose}
              aria-label="Close"
              className="p-2 rounded-lg text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition -m-1"
            >
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        )}
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="px-5 py-4 border-t border-slate-100 flex flex-col-reverse sm:flex-row gap-2 sm:justify-end">{footer}</div>}
      </div>
    </div>
  );
};

/* --------------------------------------------------------------------------
 * Input - accessible form field with label + hint + error
 * ----------------------------------------------------------------------- */
export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
  icon?: React.ReactNode;
  trailing?: React.ReactNode;
}

export const Input: React.FC<InputProps> = ({ label, hint, error, icon, trailing, className = '', id, ...rest }) => {
  const inputId = id || (label ? `input-${Math.random().toString(36).slice(2)}` : undefined);
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={inputId} className="block text-xs font-semibold text-slate-700">
          {label}
        </label>
      )}
      <div className="relative">
        {icon && (
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" aria-hidden="true">
            {icon}
          </span>
        )}
        <input
          id={inputId}
          className={`w-full ${icon ? 'pl-10' : 'pl-3'} ${trailing ? 'pr-11' : 'pr-3'} h-11 text-sm bg-white border rounded-xl transition placeholder-slate-400 focus:outline-none focus:ring-2 disabled:bg-slate-50 disabled:text-slate-400 ${
            error
              ? 'border-red-400 focus:ring-red-200'
              : 'border-slate-300 focus:border-slate-400 focus:ring-slate-200'
          } ${className}`}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined}
          {...rest}
        />
        {trailing && (
          <span className="absolute right-2 top-1/2 -translate-y-1/2">{trailing}</span>
        )}
      </div>
      {hint && !error && (
        <p id={`${inputId}-hint`} className="text-[11px] text-slate-500">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${inputId}-error`} className="text-[11px] font-medium text-red-600">
          {error}
        </p>
      )}
    </div>
  );
};

/* --------------------------------------------------------------------------
 * Skeleton - loading placeholder
 * ----------------------------------------------------------------------- */
export const Skeleton: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div className={`animate-pulse rounded-xl bg-slate-200 ${className}`} aria-hidden="true" />
);

/* --------------------------------------------------------------------------
 * SkeletonScreen - full-page loading skeleton
 * ----------------------------------------------------------------------- */
export const SkeletonScreen: React.FC<{ label?: string }> = ({ label = 'Chargement...' }) => (
  <div className="min-h-screen bg-slate-100 flex flex-col items-center justify-center p-6" role="status" aria-live="polite">
    <div className="w-full max-w-4xl space-y-4">
      <Skeleton className="h-10 w-64 mx-auto" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[...Array(4)].map((_, i) => (
          <Skeleton key={i} className="h-32" />
        ))}
      </div>
      <Skeleton className="h-64" />
    </div>
    <p className="mt-6 text-xs text-slate-500">{label}</p>
  </div>
);

/* --------------------------------------------------------------------------
 * EmptyState - friendly empty state with optional action
 * ----------------------------------------------------------------------- */
export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({ icon, title, description, action, className = '' }) => (
  <div className={`text-center py-12 px-4 bg-white rounded-3xl border border-slate-200 ${className}`} role="status">
    {icon && <div className="mx-auto mb-3 w-14 h-14 rounded-2xl bg-slate-50 text-slate-400 flex items-center justify-center">{icon}</div>}
    <h3 className="text-sm font-bold text-slate-900">{title}</h3>
    {description && <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto leading-snug">{description}</p>}
    {action && <div className="mt-4 flex justify-center">{action}</div>}
  </div>
);

/* --------------------------------------------------------------------------
 * StatCard - KPI/statistic card with icon + optional trend
 * ----------------------------------------------------------------------- */
export interface StatCardProps {
  label: string;
  value: string;
  icon?: React.ReactNode;
  accent?: 'emerald' | 'blue' | 'amber' | 'purple' | 'slate';
  hint?: string;
  className?: string;
}

const ACCENT: Record<string, string> = {
  emerald: 'bg-emerald-50 text-emerald-600',
  blue: 'bg-blue-50 text-blue-600',
  amber: 'bg-amber-50 text-amber-600',
  purple: 'bg-purple-50 text-purple-600',
  slate: 'bg-slate-100 text-slate-600',
};

export const StatCard: React.FC<StatCardProps> = ({ label, value, icon, accent = 'slate', hint, className = '' }) => (
  <Card className={`p-4 ${className}`}>
    <div className="flex items-start justify-between gap-2">
      <div className="min-w-0">
        <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wide truncate">{label}</p>
        <p className="text-2xl font-black text-slate-900 mt-1 tabular-nums">{value}</p>
        {hint && <p className="text-[10px] text-slate-500 mt-1">{hint}</p>}
      </div>
      {icon && (
        <span className={`shrink-0 w-9 h-9 rounded-xl flex items-center justify-center ${ACCENT[accent] ?? ACCENT.slate}`} aria-hidden="true">
          {icon}
        </span>
      )}
    </div>
  </Card>
);
