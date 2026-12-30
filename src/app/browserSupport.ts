// La mise en page demande un navigateur récent (Chrome 111 ou équivalent). Sur un vieux Chrome ou « Android System WebView », l'affichage est cassé sans que rien ne l'explique.
export function browserIsOutdated(css: { supports: (property: string, value: string) => boolean } | undefined = typeof CSS === 'undefined' ? undefined : CSS): boolean {
  if (!css) return true;
  return !css.supports('color', 'color-mix(in srgb, red, blue)') || !css.supports('height', '100dvh');
}

export const OUTDATED_MESSAGE = "Votre navigateur est trop ancien pour afficher Groad correctement. Mettez à jour Chrome (ou « Android System WebView » dans le Play Store) pour retrouver le bon affichage.";

// Bandeau posé avant même le démarrage de l'application, avec des styles en ligne : il reste lisible quand le reste de la mise en page ne s'applique pas.
export function showOutdatedNotice(): void {
  if (!browserIsOutdated() || document.getElementById('outdated-browser')) return;
  const bar = document.createElement('div');
  bar.id = 'outdated-browser';
  bar.setAttribute('role', 'alert');
  bar.textContent = OUTDATED_MESSAGE;
  bar.style.cssText = 'position:fixed;left:0;right:0;top:0;z-index:2147483647;padding:12px 16px;background:#fde68a;color:#111827;font:14px/1.4 sans-serif;text-align:center';
  document.body.prepend(bar);
}
