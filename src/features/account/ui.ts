export const FIELD =
  'min-h-12 w-full rounded-2xl bg-surface-2 px-4 text-base outline-none ring-1 ring-line placeholder:text-muted focus-visible:ring-2 focus-visible:ring-accent aria-invalid:ring-2 aria-invalid:ring-danger';

export const PRIMARY =
  'flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-accent px-5 text-base font-semibold text-accent-fg transition-transform active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-60';

export const SECONDARY =
  'flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-surface-2 px-5 text-base font-medium text-fg ring-1 ring-line transition-transform active:scale-[0.98] hover:bg-line/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-60';

// Même style, à largeur du contenu (bouton Retour à côté d'un bouton principal).
export const SECONDARY_AUTO = SECONDARY.replace(' w-full', '');

export const DANGER =
  'flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-danger px-5 text-base font-semibold text-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger disabled:opacity-60';
