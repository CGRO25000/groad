import type { ButtonHTMLAttributes, ReactNode } from 'react';

interface Props extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label' | 'title'> {
  label: string;
  active?: boolean;
  children: ReactNode;
}

// Bouton flottant rond ; la taille suit --btn (agrandie en mode gants).
export function IconButton({ label, active, className = '', children, ...rest }: Props) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      className={[
        'grid size-(--btn) shrink-0 place-items-center rounded-full shadow-lg ring-1 ring-line backdrop-blur-md',
        'transition-[transform,background-color,opacity] duration-150 active:scale-95',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
        'disabled:opacity-50 [&_svg]:size-[calc(var(--btn)*0.46)]',
        active ? 'bg-accent text-accent-fg' : 'bg-surface/80 text-fg hover:bg-surface-2',
        className,
      ].join(' ')}
      {...rest}
    >
      {children}
    </button>
  );
}
