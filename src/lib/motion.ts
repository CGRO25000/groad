// Défilement animé seulement si la personne n'a pas demandé de réduire les animations.
export const scrollBehavior = (): ScrollBehavior => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');
