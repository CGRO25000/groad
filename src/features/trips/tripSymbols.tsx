import { Anchor, Bike, Camera, Car, Compass, Flag, Heart, Mountain, Route as RouteIcon, Sun, Tent, TreePine, type LucideIcon } from 'lucide-react';
import type { Trip, TripIcon } from './types';

export const TRIP_ICON_COMPONENTS: Record<TripIcon, LucideIcon> = {
  route: RouteIcon,
  mountain: Mountain,
  tent: Tent,
  compass: Compass,
  sun: Sun,
  camera: Camera,
  heart: Heart,
  flag: Flag,
  tree: TreePine,
  anchor: Anchor,
  bike: Bike,
  car: Car,
};

export const TRIP_ICON_LABEL: Record<TripIcon, string> = {
  route: 'Route',
  mountain: 'Montagne',
  tent: 'Camp',
  compass: 'Boussole',
  sun: 'Soleil',
  camera: 'Photo',
  heart: 'Coup de cœur',
  flag: 'Drapeau',
  tree: 'Forêt',
  anchor: 'Ancre',
  bike: 'Vélo',
  car: 'Voiture',
};

// Pastille ronde du voyage : sa couleur et son pictogramme, ou ceux de l'application par défaut.
export function TripBadge({ trip, className = 'size-10' }: { trip: Pick<Trip, 'color' | 'icon'>; className?: string }) {
  const Icon = TRIP_ICON_COMPONENTS[trip.icon ?? 'route'];
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center rounded-full ${trip.color ? 'text-white' : 'bg-accent text-accent-fg'} ${className}`}
      style={trip.color ? { background: trip.color } : undefined}
    >
      <Icon className="size-1/2" />
    </span>
  );
}
