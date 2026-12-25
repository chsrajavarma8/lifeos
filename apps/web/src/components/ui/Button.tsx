import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { Loader2 } from 'lucide-react';
import { cx } from './cx';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'sm' | 'md';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
}

const variants: Record<Variant, string> = {
  // Pastel fill with ink text: AA contrast (#1E293B on #A78BFA is 5.6:1).
  primary: 'bg-productivity text-ink hover:bg-[#9b7cf7] border border-white/50 shadow-[0_6px_16px_-6px_rgb(109_40_217/0.55)]',
  secondary: 'bg-white/65 text-ink border border-white/80 hover:bg-white/90 shadow-sm backdrop-blur-md',
  ghost: 'bg-transparent text-ink hover:bg-white/60 border border-transparent',
  danger: 'bg-danger text-white hover:bg-[#991b1b] border border-danger',
};
const sizes: Record<Size, string> = {
  sm: 'h-10 px-3 text-sm gap-1.5', // 40px: the smallest tap target
  md: 'h-11 px-4 text-sm gap-2',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', loading = false, disabled, className, children, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cx(
        'inline-flex items-center justify-center rounded-xl font-semibold transition-colors',
        'disabled:cursor-not-allowed disabled:opacity-60',
        variants[variant],
        sizes[size],
        className,
      )}
      {...rest}
    >
      {loading && <Loader2 aria-hidden className="size-4 animate-spin" />}
      {children}
    </button>
  );
});
