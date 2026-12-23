import type { DoorDef, HidingSpotDef, RoomZoneDef, WorldItemDef } from './types';

/**
 * Original interconnected campus layout for THE LAST BELL: Campus Nightmare.
 * Scale: 1 unit = 1 meter. Ground floor y = 0. Underground basement y = -3.8.
 * Central courtyard sits open to the night rain & thunderstorms, flanked by
 * academic, electrical engineering, administration, clinic, canteen, library,
 * security, restrooms, staircases, storage, and basement generator wings.
 */
export const CAMPUS_ZONES: RoomZoneDef[] = [
  // Central outdoor courtyard (wet reflective asphalt + rain + lightning): x[-11..11], z[-11..11]
  {
    id: 'courtyard',
    name: 'Outdoor Courtyard',
    x: 0,
    z: 0,
    w: 22,
    d: 22,
    floorY: 0,
    ceilingY: 12,
    wallColor: '#1f2329',
    floorType: 'asphalt',
    lightColor: '#7ea2cc',
    lightIntensity: 0.45,
    outdoor: true,
  },
  // South Wing (z[-21..-11]): seamlessly tiled left-to-right across [-31..31] with zero overlap
  {
    id: 'restrooms',
    name: 'Haunted Restrooms',
    x: -27,
    z: -16,
    w: 8,
    d: 10,
    floorY: 0,
    ceilingY: 3.6,
    wallColor: '#313d3b',
    floorType: 'tile',
    lightColor: '#7eb2a8',
    lightIntensity: 0.42,
    flicker: true,
  },
  {
    id: 'admin',
    name: 'Administration Building',
    x: -15.5,
    z: -16,
    w: 15,
    d: 10,
    floorY: 0,
    ceilingY: 4.0,
    wallColor: '#3c3a37',
    floorType: 'wood',
    lightColor: '#d9c3a3',
    lightIntensity: 0.55,
  },
  {
    id: 'entrance',
    name: 'Main University Entrance',
    x: 0.5,
    z: -16,
    w: 17,
    d: 10,
    floorY: 0,
    ceilingY: 4.4,
    wallColor: '#3a3d42',
    floorType: 'tile',
    lightColor: '#b9d4c9',
    lightIntensity: 0.65,
    flicker: true,
  },
  {
    id: 'security',
    name: 'Security Office',
    x: 20,
    z: -16,
    w: 22,
    d: 10,
    floorY: 0,
    ceilingY: 3.8,
    wallColor: '#2e343a',
    floorType: 'tile',
    lightColor: '#8eb4cf',
    lightIntensity: 0.65,
    flicker: true,
  },
  // West Wing (x[-31..-11], z[-11..11]): cleanly partitioned without coplanar overlaps
  {
    id: 'hall_west',
    name: 'West Academic Corridor',
    x: -14,
    z: 0,
    w: 6,
    d: 22,
    floorY: 0,
    ceilingY: 3.8,
    wallColor: '#35393d',
    floorType: 'tile',
    lightColor: '#a6c2ba',
    lightIntensity: 0.52,
    flicker: true,
  },
  {
    id: 'eng_classroom',
    name: 'Engineering Classroom',
    x: -24,
    z: -6,
    w: 14,
    d: 10,
    floorY: 0,
    ceilingY: 3.8,
    wallColor: '#3e413e',
    floorType: 'tile',
    lightColor: '#b4c9be',
    lightIntensity: 0.58,
  },
  {
    id: 'ee_lab',
    name: 'Electrical Engineering Laboratory',
    x: -24,
    z: 5,
    w: 14,
    d: 12,
    floorY: 0,
    ceilingY: 4.0,
    wallColor: '#333b42',
    floorType: 'concrete',
    lightColor: '#98c7d1',
    lightIntensity: 0.68,
    flicker: true,
  },
  // East Wing (x[11..31], z[-11..23]): seamlessly tiled with zero voids or overlaps
  {
    id: 'hall_east',
    name: 'East Academic Corridor',
    x: 14,
    z: 0,
    w: 6,
    d: 22,
    floorY: 0,
    ceilingY: 3.8,
    wallColor: '#36383d',
    floorType: 'tile',
    lightColor: '#a8beb8',
    lightIntensity: 0.52,
    flicker: true,
  },
  {
    id: 'computer_lab',
    name: 'Computer Laboratory',
    x: 24,
    z: -5.75,
    w: 14,
    d: 10.5,
    floorY: 0,
    ceilingY: 3.8,
    wallColor: '#2d333b',
    floorType: 'tile',
    lightColor: '#8db9d6',
    lightIntensity: 0.62,
  },
  {
    id: 'faculty',
    name: 'Faculty Office',
    x: 24,
    z: 4.75,
    w: 14,
    d: 10.5,
    floorY: 0,
    ceilingY: 3.7,
    wallColor: '#3d3935',
    floorType: 'wood',
    lightColor: '#cfb99a',
    lightIntensity: 0.54,
  },
  {
    id: 'clinic',
    name: 'University Clinic',
    x: 24,
    z: 16.5,
    w: 14,
    d: 13,
    floorY: 0,
    ceilingY: 3.6,
    wallColor: '#424847',
    floorType: 'tile',
    lightColor: '#bad6d1',
    lightIntensity: 0.65,
  },
  // North Wing (z[11..23]): seamlessly tiled left-to-right across [-31..17]
  {
    id: 'storage',
    name: 'Storage Room',
    x: -25.75,
    z: 17,
    w: 10.5,
    d: 12,
    floorY: 0,
    ceilingY: 3.5,
    wallColor: '#33312e',
    floorType: 'concrete',
    lightColor: '#b39c76',
    lightIntensity: 0.44,
  },
  {
    id: 'hidden_passage',
    name: 'Hidden Service Passage',
    x: -18.75,
    z: 17,
    w: 3.5,
    d: 12,
    floorY: 0,
    ceilingY: 3.2,
    wallColor: '#282725',
    floorType: 'concrete',
    lightColor: '#8f6b54',
    lightIntensity: 0.25,
  },
  {
    id: 'library',
    name: 'University Library',
    x: -9.25,
    z: 17,
    w: 15.5,
    d: 12,
    floorY: 0,
    ceilingY: 4.5,
    wallColor: '#3d352e',
    floorType: 'wood',
    lightColor: '#cfb388',
    lightIntensity: 0.52,
  },
  {
    id: 'canteen',
    name: 'Campus Canteen',
    x: 7.75,
    z: 17,
    w: 18.5,
    d: 12,
    floorY: 0,
    ceilingY: 4.0,
    wallColor: '#3c3a39',
    floorType: 'tile',
    lightColor: '#c9bfa8',
    lightIntensity: 0.58,
    flicker: true,
  },
  {
    id: 'emergency_exit',
    name: 'North Emergency Exit',
    x: 0,
    z: 27,
    w: 10,
    d: 8,
    floorY: 0,
    ceilingY: 4.0,
    wallColor: '#2d2f33',
    floorType: 'concrete',
    lightColor: '#cf5246',
    lightIntensity: 0.68,
  },
  // Underground Basement & Generator Room (no overlapping ground-floor ceiling slabs)
  {
    id: 'basement_stairs',
    name: 'Basement Stairwell',
    x: -14,
    z: 13.5,
    w: 4.2,
    d: 6,
    floorY: -1.9,
    ceilingY: -0.35,
    wallColor: '#2c2e30',
    floorType: 'concrete',
    lightColor: '#c79c63',
    lightIntensity: 0.45,
  },
  {
    id: 'generator_room',
    name: 'Generator Room (Basement)',
    x: 0,
    z: 0,
    w: 14,
    d: 12,
    floorY: -3.8,
    ceilingY: -0.35,
    wallColor: '#282d32',
    floorType: 'metal',
    lightColor: '#d9a452',
    lightIntensity: 0.65,
    flicker: true,
  },
];

export const CAMPUS_DOORS: DoorDef[] = [
  {
    id: 'door_entrance_court',
    label: 'Courtyard Glass Doors',
    x: 0,
    y: 0,
    z: -11,
    width: 3.0,
    height: 2.6,
    rotationY: 0,
    locked: false,
  },
  {
    id: 'door_admin',
    label: 'Administration Office Door',
    x: -8,
    y: 0,
    z: -16,
    width: 1.8,
    height: 2.4,
    rotationY: Math.PI / 2,
    locked: false,
  },
  {
    id: 'door_security',
    label: 'Security Office Door',
    x: 9,
    y: 0,
    z: -16,
    width: 1.8,
    height: 2.4,
    rotationY: Math.PI / 2,
    locked: true,
    requiresPower: true,
  },
  {
    id: 'door_eng_class',
    label: 'Engineering Classroom Door',
    x: -17,
    y: 0,
    z: -6,
    width: 1.8,
    height: 2.4,
    rotationY: Math.PI / 2,
    locked: false,
  },
  {
    id: 'door_ee_lab',
    label: 'Electrical Lab Door',
    x: -17,
    y: 0,
    z: 6,
    width: 2.0,
    height: 2.4,
    rotationY: Math.PI / 2,
    locked: false,
  },
  {
    id: 'door_comp_lab',
    label: 'Computer Lab Door',
    x: 17,
    y: 0,
    z: -6,
    width: 1.8,
    height: 2.4,
    rotationY: Math.PI / 2,
    locked: false,
  },
  {
    id: 'door_faculty',
    label: 'Faculty Office Door',
    x: 17,
    y: 0,
    z: 5,
    width: 1.8,
    height: 2.4,
    rotationY: Math.PI / 2,
    locked: false,
  },
  {
    id: 'door_clinic',
    label: 'University Clinic Door',
    x: 18,
    y: 0,
    z: 15,
    width: 1.8,
    height: 2.4,
    rotationY: Math.PI / 2,
    locked: false,
  },
  {
    id: 'door_restrooms',
    label: 'Restroom Door',
    x: -19,
    y: 0,
    z: -16,
    width: 1.6,
    height: 2.3,
    rotationY: Math.PI / 2,
    locked: false,
  },
  {
    id: 'door_storage',
    label: 'Storage Door',
    x: -19,
    y: 0,
    z: 17,
    width: 1.8,
    height: 2.3,
    rotationY: Math.PI / 2,
    locked: false,
  },
  {
    id: 'door_emergency_exit',
    label: 'Emergency Exit Gate',
    x: 0,
    y: 0,
    z: 23,
    width: 3.2,
    height: 2.8,
    rotationY: 0,
    locked: true,
    requiresItem: 'exit_key',
    requiresPower: true,
    isExit: true,
  },
];

export const HIDING_SPOTS: HidingSpotDef[] = [
  { id: 'locker_eng_1', kind: 'locker', label: 'Steel Locker', x: -29.8, y: 0, z: -9.5, rotationY: Math.PI / 2, zone: 'Engineering Classroom' },
  { id: 'locker_ee_1', kind: 'locker', label: 'Lab Storage Locker', x: -29.8, y: 0, z: 9.5, rotationY: Math.PI / 2, zone: 'Electrical Engineering Laboratory' },
  { id: 'locker_admin_1', kind: 'locker', label: 'Filing Locker', x: -22.5, y: 0, z: -13.5, rotationY: 0, zone: 'Administration Building' },
  { id: 'locker_comp_1', kind: 'locker', label: 'Equipment Locker', x: 29.8, y: 0, z: -9.5, rotationY: -Math.PI / 2, zone: 'Computer Laboratory' },
  { id: 'locker_clinic_1', kind: 'locker', label: 'Medical Cabinet', x: 28.8, y: 0, z: 18.2, rotationY: -Math.PI / 2, zone: 'University Clinic' },
  { id: 'desk_lib_1', kind: 'desk', label: 'Library Reading Desk', x: -12.5, y: 0, z: 19.2, rotationY: 0, zone: 'University Library' },
  { id: 'desk_fac_1', kind: 'desk', label: 'Faculty Desk', x: 26.5, y: 0, z: 6.5, rotationY: Math.PI, zone: 'Faculty Office' },
  { id: 'locker_canteen_1', kind: 'locker', label: 'Kitchen Pantry Locker', x: 15.2, y: 0, z: 21.0, rotationY: Math.PI, zone: 'Campus Canteen' },
];

export const WORLD_ITEMS: WorldItemDef[] = [
  {
    id: 'item_card_eng',
    type: 'keycard_eng',
    name: 'Engineering Access Card',
    description: 'BSEE 1B wing clearance card required for the campus breaker relay.',
    x: -25.2,
    y: 0.9,
    z: -6.0,
    zone: 'Engineering Classroom',
  },
  {
    id: 'item_card_lab',
    type: 'keycard_lab',
    name: 'Computer Lab Access Card',
    description: 'Encrypted magnetic badge needed to reset the main circuit.',
    x: 24.5,
    y: 0.9,
    z: -6.5,
    zone: 'Computer Laboratory',
  },
  {
    id: 'item_card_admin',
    type: 'keycard_admin',
    name: 'Administration Access Card',
    description: 'Dean’s override card unlocking backup power sequencing.',
    x: -17.0,
    y: 0.9,
    z: -16.8,
    zone: 'Administration Building',
  },
  {
    id: 'item_fuse_1',
    type: 'fuse',
    name: 'High-Voltage Fuse (A)',
    description: 'Replacement ceramic fuse for the campus generator.',
    x: -24.5,
    y: 0.9,
    z: 6.2,
    zone: 'Electrical Engineering Laboratory',
  },
  {
    id: 'item_fuse_2',
    type: 'fuse',
    name: 'High-Voltage Fuse (B)',
    description: 'Replacement ceramic fuse stored with maintenance tools.',
    x: -24.5,
    y: 0.9,
    z: 17.5,
    zone: 'Storage Room',
  },
  {
    id: 'item_exit_key',
    type: 'exit_key',
    name: 'Emergency Exit Key',
    description: 'Heavy brass master key for the North Emergency Exit Gate.',
    x: 17.0,
    y: 0.9,
    z: -17.2,
    zone: 'Security Office',
  },
  {
    id: 'item_bat_1',
    type: 'battery',
    name: '9V Flashlight Battery',
    description: 'Restores 55% flashlight charge.',
    x: 0.8,
    y: 0.9,
    z: -14.2,
    zone: 'Main University Entrance',
  },
  {
    id: 'item_bat_2',
    type: 'battery',
    name: 'Lithium Cell Pack',
    description: 'Restores 55% flashlight charge.',
    x: 8.5,
    y: 0.9,
    z: 16.5,
    zone: 'Campus Canteen',
  },
  {
    id: 'item_bat_3',
    type: 'battery',
    name: 'Lab Battery Pack',
    description: 'Restores 55% flashlight charge.',
    x: -21.8,
    y: 0.9,
    z: 3.5,
    zone: 'Electrical Engineering Laboratory',
  },
  {
    id: 'item_med_1',
    type: 'medkit',
    name: 'First Aid Kit',
    description: 'Restores 50 health and steadies sanity.',
    x: 24.0,
    y: 0.9,
    z: 14.8,
    zone: 'University Clinic',
  },
  {
    id: 'item_med_2',
    type: 'medkit',
    name: 'Emergency Bandage',
    description: 'Restores 50 health and steadies sanity.',
    x: -9.5,
    y: 0.9,
    z: 16.8,
    zone: 'University Library',
  },
  {
    id: 'item_note_1',
    type: 'note',
    name: 'Janitor Log #04',
    description: 'A torn log sheet left near the entrance.',
    x: -3.2,
    y: 0.9,
    z: -15.5,
    zone: 'Main University Entrance',
    noteText:
      '11:54 PM — The bell rang twice even though the relay has been disconnected since Friday. If the breakers trip, grab the three access cards from Engineering, Computer Lab, and Administration, plus two fuses from EE Lab and Storage. Restart the basement generator, then open Security for the exit key.',
  },
  {
    id: 'item_note_2',
    type: 'note',
    name: 'BSEE 1B Lab Memo',
    description: 'Handwritten warning taped beside the bench.',
    x: -20.5,
    y: 0.9,
    z: -4.2,
    zone: 'Engineering Classroom',
    noteText:
      'It listens for sprinting feet and beams cutting through the dark. Crouch inside lockers or beneath desks when you hear the heavy bell scrape down the corridor.',
  },
  {
    id: 'item_note_3',
    type: 'note',
    name: 'Nurse Incident Sheet',
    description: 'Clipped note smelling of rain and antiseptic.',
    x: 22.0,
    y: 0.9,
    z: 16.2,
    zone: 'University Clinic',
    noteText:
      'Stay close to your classmates if you can. The Warden never lingers long near steady light, and the main gate stays dead until the electrical panel in the EE Lab reads balanced voltage.',
  },
  {
    id: 'item_bat_2f',
    type: 'battery',
    name: 'Terrace Emergency Cell',
    description: 'Restores 55% flashlight charge.',
    x: 0.4,
    y: 5.5,
    z: -13.2,
    zone: '2nd Floor Courtyard Terrace',
  },
  {
    id: 'item_note_2f',
    type: 'note',
    name: 'Elevator Maintenance Memo',
    description: 'Water-stained card pinned beside the upper shaft.',
    x: 2.2,
    y: 5.5,
    z: -16.8,
    zone: '2nd Floor Courtyard Terrace',
    noteText:
      'Service lift runs on an isolated emergency battery bank between Ground Lobby (G) and the 2nd Floor Terrace (2F). If the shaft doors jam during a power dip, take the West Courtyard Staircase back down—and never linger at the railing when lightning hits.',
  },
];

// Single-source-of-truth geometry for the working Service Elevator (Ground y=0 <-> 2F y=4.6)
export const ELEVATOR_CONFIG = {
  centerX: 6.0,
  centerZ: -18.8,
  width: 2.6,
  depth: 2.4,
  height: 2.9,
  groundY: 0,
  upperY: 4.6,
  doorZ: -17.6, // faces North (+Z) into Entrance Lobby & 2F Terrace
  doorWidth: 1.7,
  doorHeight: 2.35,
  groundCallPos: { x: 4.25, y: 1.25, z: -17.55 },
  upperCallPos: { x: 4.25, y: 5.85, z: -17.55 },
};

// Single-source-of-truth geometry for the walkable West Courtyard Staircase (Ground y=0 <-> 2F y=4.6)
export const STAIRCASE_CONFIG = {
  centerX: -8.6,
  width: 2.2,
  startZ: 2.0, // bottom step at y = 0
  endZ: -8.6, // top step meets landing at y = 4.6
  groundY: 0,
  upperY: 4.6,
  steps: 20,
  landingMinX: -10.8,
  landingMaxX: -6.8,
  landingMinZ: -11.0,
  landingMaxZ: -8.6,
};

// Walkable 2nd Floor Courtyard Terrace bounds (open overlooking the stormy courtyard)
export const UPPER_TERRACE_BOUNDS = {
  minX: -10.8,
  maxX: 10.8,
  minZ: -20.8,
  maxZ: -11.0,
  floorY: 4.6,
};

// Key interactable stations (generator, circuit puzzle panel, breaker switches)
export const STATION_POSITIONS = {
  circuitPanel: { x: -24.0, y: 1.2, z: 11.4, label: 'Electrical Circuit Panel' },
  generator: { x: -12.0, y: 1.0, z: 10.2, label: 'Backup Generator Control' },
  breakerNorth: { x: 7.5, y: 1.2, z: 21.8, label: 'North Wing Breaker Switch' },
  breakerEast: { x: 24.0, y: 1.2, z: 9.2, label: 'East Wing Breaker Switch' },
  emergencyExit: { x: 0, y: 1.2, z: 24.4, label: 'North Emergency Exit Gate' },
  wardenSpawn: { x: -8, y: 0, z: 17 },
  playerSpawn: { x: 0, y: 0, z: -17.5 },
};

// Waypoint patrol graph covering campus corridors & rooms for reliable monster pathfinding
export const PATROL_WAYPOINTS: Array<{ x: number; z: number; zone: string }> = [
  { x: 0, z: -14.5, zone: 'Main University Entrance' },
  { x: -14, z: -14.5, zone: 'Administration Building' },
  { x: -14, z: -6, zone: 'West Academic Corridor' },
  { x: -22, z: -6, zone: 'Engineering Classroom' },
  { x: -14, z: 6, zone: 'West Academic Corridor' },
  { x: -22, z: 6, zone: 'Electrical Engineering Laboratory' },
  { x: -14, z: 17, zone: 'University Library' },
  { x: -8, z: 17, zone: 'University Library' },
  { x: 0, z: 17, zone: 'Campus Canteen' },
  { x: 8, z: 17, zone: 'Campus Canteen' },
  { x: 14, z: 15, zone: 'East Academic Corridor' },
  { x: 22, z: 15, zone: 'University Clinic' },
  { x: 14, z: 5, zone: 'East Academic Corridor' },
  { x: 22, z: 5, zone: 'Faculty Office' },
  { x: 14, z: -6, zone: 'East Academic Corridor' },
  { x: 22, z: -6, zone: 'Computer Laboratory' },
  { x: 0, z: 0, zone: 'Outdoor Courtyard' },
  { x: 0, z: 9, zone: 'Outdoor Courtyard' },
  { x: 0, z: -8, zone: 'Outdoor Courtyard' },
];

export function resolveZoneName(x: number, y: number, z: number): string {
  if (y < -2.2) return 'Generator Room (Basement)';
  const inShaft =
    Math.abs(x - ELEVATOR_CONFIG.centerX) <= ELEVATOR_CONFIG.width / 2 + 0.1 &&
    Math.abs(z - ELEVATOR_CONFIG.centerZ) <= ELEVATOR_CONFIG.depth / 2 + 0.1;
  if (inShaft && y > 0.25) return 'Service Elevator (G ↔ 2F)';
  if (y >= 2.2) {
    if (
      x >= STAIRCASE_CONFIG.centerX - STAIRCASE_CONFIG.width / 2 - 0.3 &&
      x <= STAIRCASE_CONFIG.centerX + STAIRCASE_CONFIG.width / 2 + 0.3 &&
      z > STAIRCASE_CONFIG.endZ &&
      z <= STAIRCASE_CONFIG.startZ + 0.4
    ) {
      return 'West Courtyard Staircase';
    }
    return '2nd Floor Courtyard Terrace';
  }
  if (
    y > 0.3 &&
    x >= STAIRCASE_CONFIG.centerX - STAIRCASE_CONFIG.width / 2 - 0.3 &&
    x <= STAIRCASE_CONFIG.centerX + STAIRCASE_CONFIG.width / 2 + 0.3 &&
    z > STAIRCASE_CONFIG.endZ &&
    z <= STAIRCASE_CONFIG.startZ + 0.4
  ) {
    return 'West Courtyard Staircase';
  }
  for (const zone of CAMPUS_ZONES) {
    if (zone.floorY < -0.5) continue;
    const hw = zone.w / 2;
    const hd = zone.d / 2;
    if (x >= zone.x - hw && x <= zone.x + hw && z >= zone.z - hd && z <= zone.z + hd) {
      return zone.name;
    }
  }
  return 'Campus Grounds';
}

export type FloorSurface = 'tile' | 'concrete' | 'wood' | 'asphalt' | 'metal';

export function resolveFloorSurface(x: number, y: number, z: number): FloorSurface {
  const inShaft =
    Math.abs(x - ELEVATOR_CONFIG.centerX) <= ELEVATOR_CONFIG.width / 2 + 0.15 &&
    Math.abs(z - ELEVATOR_CONFIG.centerZ) <= ELEVATOR_CONFIG.depth / 2 + 0.15;
  if (inShaft) return 'metal';
  const onStairs =
    x >= STAIRCASE_CONFIG.centerX - STAIRCASE_CONFIG.width / 2 - 0.25 &&
    x <= STAIRCASE_CONFIG.centerX + STAIRCASE_CONFIG.width / 2 + 0.25 &&
    z >= STAIRCASE_CONFIG.endZ - 0.2 &&
    z <= STAIRCASE_CONFIG.startZ + 0.2 &&
    y > 0.12;
  if (onStairs) return 'concrete';
  if (y >= 3.2) return 'concrete';
  if (y < -2.2) return 'metal';
  for (const zone of CAMPUS_ZONES) {
    if (zone.floorY < -0.5) continue;
    const hw = zone.w / 2;
    const hd = zone.d / 2;
    if (x >= zone.x - hw && x <= zone.x + hw && z >= zone.z - hd && z <= zone.z + hd) {
      return zone.floorType;
    }
  }
  return 'concrete';
}
