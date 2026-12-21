import { useState } from 'react';
import { initials } from './accounts';

const TINTS = ['#ff8a1f', '#3b82f6', '#22a06b', '#e056a8', '#a78bfa', '#e5a50a'];

function tintOf(name: string): string {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return TINTS[h % TINTS.length];
}

interface Props {
  name: string;
  picture?: string;
  size?: number;
}

// Photo du compte (Google) ou initiales ; les initiales prennent le relais hors connexion.
export function Avatar({ name, picture, size = 44 }: Props) {
  const [broken, setBroken] = useState(false);
  const style = { width: size, height: size, fontSize: size * 0.4 };
  if (picture && !broken) {
    return <img src={picture} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)} style={style} className="shrink-0 rounded-full object-cover" />;
  }
  return (
    <span aria-hidden="true" style={{ ...style, backgroundColor: tintOf(name) }} className="grid shrink-0 place-items-center rounded-full font-bold text-[#1a1100]">
      {initials(name)}
    </span>
  );
}
