import { ImagePlus, X } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { IDENTITY_COLORS, IDENTITY_SYMBOLS, normalizeGlyph, symbolPath, type Identity } from './identity';
import { readLogo } from './logo';

export function TraceBadge({ identity, size = 28 }: { identity: Identity; size?: number }) {
  const clipId = useId();
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" className="shrink-0">
      <circle cx="12" cy="12" r="12" fill={identity.color} />
      {identity.logo ? (
        <>
          <clipPath id={clipId}>
            <circle cx="12" cy="12" r="12" />
          </clipPath>
          <image href={identity.logo} x="0" y="0" width="24" height="24" preserveAspectRatio="xMidYMid slice" clipPath={`url(#${clipId})`} />
        </>
      ) : identity.glyph ? (
        <text x="12" y="12.8" textAnchor="middle" dominantBaseline="central" fontSize="12" fontWeight="600" fill="#ffffff">
          {identity.glyph}
        </text>
      ) : (
        <g transform="translate(5.4 5.4) scale(0.55)">
          <path d={symbolPath(identity.symbol)} fill="#ffffff" />
        </g>
      )}
    </svg>
  );
}

const RING = 'ring-2 focus-visible:outline-2 focus-visible:outline-accent';

// Identité sans texte ni logo personnels : on repart du symbole prédéfini.
function withoutCustom({ glyph: _glyph, logo: _logo, ...rest }: Identity): Identity {
  return rest;
}

// Choix de la couleur et du symbole d'un parcours : palette et symboles proposés, ou couleur, texte/emoji et image au choix.
export function IdentityPicker({ value, onChange }: { value: Identity; onChange: (identity: Identity) => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const customColor = !(IDENTITY_COLORS as readonly string[]).includes(value.color);
  const preset = !value.glyph && !value.logo;

  const pickLogo = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    try {
      onChange({ ...withoutCustom(value), logo: await readLogo(file) });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Impossible d'utiliser cette image.");
    }
  };

  return (
    <div className="space-y-3 rounded-2xl bg-surface p-3">
      <div role="radiogroup" aria-label="Couleur" className="flex flex-wrap items-center gap-2">
        {IDENTITY_COLORS.map((color) => (
          <button
            key={color}
            type="button"
            role="radio"
            aria-checked={value.color === color}
            aria-label={`Couleur ${color}`}
            onClick={() => onChange({ ...value, color })}
            style={{ background: color }}
            className={`size-11 rounded-full ring-offset-2 ring-offset-surface ${RING} ${value.color === color ? 'ring-fg' : 'ring-transparent'}`}
          />
        ))}
        <label
          className={`relative grid size-11 cursor-pointer place-items-center overflow-hidden rounded-full text-sm font-semibold ring-offset-2 ring-offset-surface focus-within:outline-2 focus-within:outline-accent ${RING} ${
            customColor ? 'ring-fg' : 'bg-surface-2 text-muted ring-line'
          }`}
          style={customColor ? { background: value.color } : undefined}
          title="Couleur personnalisée"
        >
          <span className={customColor ? 'sr-only' : ''}>+</span>
          <input
            type="color"
            aria-label="Couleur personnalisée"
            value={/^#[0-9a-f]{6}$/i.test(value.color) ? value.color : '#3b82f6'}
            onChange={(e) => onChange({ ...value, color: e.target.value })}
            className="absolute inset-0 size-full cursor-pointer opacity-0"
          />
        </label>
      </div>

      <div role="radiogroup" aria-label="Symbole" className="flex flex-wrap gap-2">
        {IDENTITY_SYMBOLS.map((symbol) => {
          const selected = preset && value.symbol === symbol.id;
          return (
            <button
              key={symbol.id}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={symbol.label}
              title={symbol.label}
              onClick={() => onChange({ ...withoutCustom(value), symbol: symbol.id })}
              className={`grid size-11 place-items-center rounded-full ${RING} ${selected ? 'ring-fg' : 'ring-line'}`}
            >
              <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
                <path d={symbol.path} fill={value.color} />
              </svg>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <span className="text-muted">Texte ou emoji</span>
          <input
            type="text"
            value={value.glyph ?? ''}
            placeholder="🚙"
            aria-label="Texte ou emoji du symbole"
            onChange={(e) => {
              const glyph = normalizeGlyph(e.target.value);
              onChange(glyph ? { ...withoutCustom(value), glyph } : withoutCustom(value));
            }}
            className="min-h-11 w-20 rounded-2xl bg-surface-2 px-3 text-center text-base outline-none focus-visible:ring-2 focus-visible:ring-accent"
          />
        </label>
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="flex min-h-11 items-center gap-2 rounded-2xl bg-surface-2 px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent"
        >
          <ImagePlus className="size-4" aria-hidden="true" />
          Mon logo
        </button>
        {value.logo && (
          <button
            type="button"
            onClick={() => onChange(withoutCustom(value))}
            className="flex min-h-11 items-center gap-1 rounded-2xl px-2 text-sm text-muted focus-visible:outline-2 focus-visible:outline-accent"
          >
            <X className="size-4" aria-hidden="true" />
            Retirer
          </button>
        )}
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            void pickLogo(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </div>
      {error && (
        <p className="text-sm text-danger" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
