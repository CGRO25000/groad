import type { ReactNode } from 'react';

// Cadre commun des sections d'un panneau : un liseré les sépare et le titre porte un repère de couleur.
export const SECTION_CARD = 'rounded-3xl p-4 ring-1 ring-line';

export function SectionTitle({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <h3 className={`flex items-center gap-2 text-sm font-semibold ${className}`}>
      <span aria-hidden="true" className="h-4 w-1 shrink-0 rounded-full bg-accent" />
      {children}
    </h3>
  );
}
