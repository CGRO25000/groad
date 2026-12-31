// Profils BRouter générés à la demande pour les véhicules à moteur : le curseur « terrain » règle le surcoût
// des routes goudronnées et des pistes, le niveau de difficulté celui des passages dégradés. Les accès (motor_vehicle,
// access, barrières…) restent respectés.

import type { Difficulty } from '@/features/analysis/types';
import { AVOID_FACTOR, type Avoid } from './avoid';

export type MotorKind = 'car' | 'moto' | 'quad';

// Multiplicateurs de coût : plus ils sont élevés, plus le calcul évite le passage. « moyen » reprend les valeurs historiques.
const ROUGHNESS: Record<Difficulty, { path: number; grade5: number; grade4: number; veryBad: number; bad: number; soft: number }> = {
  easy: { path: 3, grade5: 4, grade4: 2.5, veryBad: 4, bad: 1.6, soft: 3 },
  medium: { path: 1.3, grade5: 1.3, grade4: 1.15, veryBad: 2, bad: 1.2, soft: 1.5 },
  hard: { path: 1, grade5: 1, grade4: 1, veryBad: 1.2, bad: 1, soft: 1 },
};

const ACCESS_YES = 'yes|permissive|designated|destination';

const MOTOR_CLASSES = [
  'motorway',
  'motorway_link',
  'trunk',
  'trunk_link',
  'primary',
  'primary_link',
  'secondary',
  'secondary_link',
  'tertiary',
  'tertiary_link',
  'unclassified',
  'residential',
  'living_street',
  'service',
  'track',
].join('|');

const UNPAVED = 'unpaved|gravel|fine_gravel|compacted|dirt|ground|earth|grass|sand|mud|pebblestone|clay|grass_paver';
const PAVED = 'paved|asphalt|concrete|paving_stones|cobblestone|sett|wood|metal';

const round = (v: number) => Math.round(v * 100) / 100;

// Facteur de classe d'une moto qui cherche les virages : 1 pour les routes de montagne et de campagne, plus cher pour les grands axes.
const CURVY_FACTOR = `assign curvyfactor =
  switch highway=motorway|motorway_link 12
  switch highway=trunk|trunk_link 6
  switch highway=primary|primary_link 3
  switch highway=secondary|secondary_link 1.3
  switch highway=tertiary|tertiary_link 1
  switch highway=unclassified 1.1
  switch highway=residential|living_street 2.2
  switch highway=service 3
  1.8

`;

// terrainPercent : 0 = routes goudronnées privilégiées, 100 = pistes et chemins privilégiés, 50 = indifférent.
export function motorProfile(kind: MotorKind, terrainPercent: number, difficulty: Difficulty = 'medium', avoid?: Avoid): string {
  const t = Math.min(100, Math.max(0, terrainPercent)) / 100;
  const roadMul = round(1 + 4 * t);
  const terrainMul = round(1 + 4 * (1 - t));
  const tag = kind === 'moto' ? 'motorcycle' : kind === 'quad' ? 'atv' : 'motorcar';
  const r = ROUGHNESS[difficulty];
  // Virages (moto) : les grands axes rectilignes coûtent cher, les petites routes (secondaires, communales) sont les moins chères, et un virage ne pèse presque plus.
  const curvy = kind === 'moto' && avoid?.curvy === true;
  // Péages et autoroutes : un surcoût sur ces voies ; rien n'est ajouté au profil quand rien n'est évité.
  const avoidLines = [avoid?.tolls ? `  switch toll=yes ${AVOID_FACTOR}` : null, avoid?.motorways ? `  switch ismotorway ${AVOID_FACTOR}` : null].filter(Boolean);
  const avoidDecl = avoidLines.length === 0 ? '' : `${avoid?.motorways ? 'assign ismotorway = or highway=motorway|motorway_link motorroad=yes\n\n' : ''}assign avoidfactor =\n${avoidLines.join('\n')}\n  1\n\n`;
  const terrainCost = `switch isterrain\n    ( multiply ${terrainMul} gradefactor )\n    ( multiply ${roadMul} ${curvy ? 'curvyfactor' : 'classfactor'} )`;
  const cost = avoidLines.length === 0 ? `  ${terrainCost}` : `  multiply avoidfactor\n  ( ${terrainCost} )`;

  return `---context:global

assign downhillcost 0
assign downhillcutoff 0
assign uphillcost 0
assign uphillcutoff 0

assign validForBikes = 0
assign validForCars = 1
assign add_beeline = false
assign turnInstructionMode = 2

---context:way

assign turncost = if junction=roundabout then 0 else ${curvy ? 20 : 90}

assign initialclassifier = if route=ferry then 1 else 0
assign initialcost = switch route=ferry 20000 0

assign motorclass = highway=${MOTOR_CLASSES}

assign basicaccess =
  switch motor_vehicle=
    ( switch vehicle=
        ( switch access=
            motorclass
            ( and motorclass access=${ACCESS_YES} ) )
        ( and motorclass vehicle=${ACCESS_YES} ) )
    ( and motorclass motor_vehicle=${ACCESS_YES} )

assign vehicleaccess =
  switch ${tag}=
    basicaccess
    ${tag}=${ACCESS_YES}

assign explicitpath =
  and highway=path|bridleway
    ( switch ${tag}=
        motor_vehicle=yes|designated|permissive
        ${tag}=yes|designated|permissive )

assign allowed = or vehicleaccess explicitpath

assign accesspenalty = switch allowed 0 10000

assign onewaypenalty =
  switch ( switch reversedirection=yes
             ( switch oneway=
                 junction=roundabout
                 oneway=yes|true|1 )
             oneway=-1 )
    10000
    0

assign islinktype = highway=motorway_link|trunk_link|primary_link|secondary_link|tertiary_link

assign unpavedsurface = surface=${UNPAVED}
assign pavedsurface = surface=${PAVED}

assign isterrain =
  switch highway=path|bridleway
    1
    ( switch highway=track
        ( switch pavedsurface
            0
            ( switch tracktype=grade1 ( switch unpavedsurface 1 0 ) 1 ) )
        unpavedsurface )

assign classfactor =
  switch highway=motorway|motorway_link|trunk|trunk_link 1
  switch highway=primary|primary_link 1.05
  switch highway=secondary|secondary_link 1.1
  switch highway=tertiary|tertiary_link 1.15
  switch highway=unclassified 1.2
  switch highway=residential|living_street 1.4
  1.8

assign gradefactor =
  switch highway=path|bridleway ${r.path}
  switch tracktype=grade5 ${r.grade5}
  switch tracktype=grade4 ${r.grade4}
  switch smoothness=very_bad|horrible|very_horrible|impassable ${r.veryBad}
  switch smoothness=bad ${r.bad}
  switch surface=sand|mud ${r.soft}
  1

${curvy ? CURVY_FACTOR : ''}${avoidDecl}assign costfactor =
  add max onewaypenalty accesspenalty
  add switch islinktype 0.05 0
  switch and highway= not route=ferry 10000
  switch route=ferry 10000
${cost}

---context:node

assign nodeaccess =
  switch motor_vehicle=
    ( switch vehicle=
        ( switch access=
            ( not barrier=gate|bollard|lift_gate|cycle_barrier|block|chain|swing_gate )
            access=${ACCESS_YES} )
        vehicle=${ACCESS_YES} )
    motor_vehicle=${ACCESS_YES}

assign vehicleaccess =
  switch ${tag}=
    nodeaccess
    ${tag}=${ACCESS_YES}

assign initialcost = switch vehicleaccess 0 1000000
`;
}
