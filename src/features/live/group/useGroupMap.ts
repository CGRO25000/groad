import { Marker, type Map as MapLibreMap } from 'maplibre-gl';
import { useEffect } from 'react';
import { memberName, MEMBER_COLORS, useGroupStore } from './groupStore';

// Les membres du groupe sur la carte : un repère coloré avec le nom, à la dernière position reçue.
export function useGroupMap(map: MapLibreMap | null, ready: boolean) {
  const members = useGroupStore((s) => s.members);
  const snapshots = useGroupStore((s) => s.snapshots);

  useEffect(() => {
    if (!map || !ready) return;
    const markers: Marker[] = [];
    members.forEach((member, index) => {
      const snapshot = snapshots[member.id];
      const position = snapshot?.position;
      if (!snapshot || snapshot.ended || !position) return;
      const name = memberName(member, snapshot, index);
      const el = document.createElement('div');
      el.setAttribute('role', 'img');
      el.setAttribute('aria-label', name);
      el.style.cssText = 'display:flex;flex-direction:column;align-items:center;pointer-events:none';
      const dot = document.createElement('span');
      dot.style.cssText = `width:18px;height:18px;border-radius:9999px;background:${MEMBER_COLORS[index % MEMBER_COLORS.length]};border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.5)`;
      const label = document.createElement('span');
      label.textContent = name;
      label.style.cssText = 'margin-top:2px;padding:1px 6px;border-radius:9999px;background:rgba(20,22,26,.85);color:#fff;font:600 11px system-ui,sans-serif;white-space:nowrap;max-width:120px;overflow:hidden;text-overflow:ellipsis';
      el.append(dot, label);
      markers.push(new Marker({ element: el, anchor: 'top' }).setLngLat([position.lng, position.lat]).addTo(map));
    });
    return () => markers.forEach((m) => m.remove());
  }, [map, ready, members, snapshots]);
}
