// Shared client/server mission gates — keep solo and co-op progression identical.
export const ACCESS_CARDS = ['item_card_eng', 'item_card_lab', 'item_card_admin'] as const;
export const GENERATOR_FUSES = ['item_fuse_1', 'item_fuse_2'] as const;

export function canRestorePower(items: ReadonlySet<string>, circuitSolved: boolean): boolean {
  return circuitSolved && [...ACCESS_CARDS, ...GENERATOR_FUSES].every((id) => items.has(id));
}

export function canUnlockExit(items: ReadonlySet<string>, powerRestored: boolean, switches: ReadonlySet<string>): boolean {
  return powerRestored && items.has('item_exit_key') && switches.has('breakerNorth') && switches.has('breakerEast');
}

export function isNearGroundInteraction(player: { x: number; y: number; z: number }, target: { x: number; z: number }, radius: number): boolean {
  return Math.abs(player.y) < 1.8 && Math.hypot(player.x - target.x, player.z - target.z) < radius;
}

export function atEmergencyExit(player: { x: number; y: number; z: number }): boolean {
  return Math.abs(player.x) < 3.5 && Math.abs(player.y) < 1.8 && player.z > 23.4 && player.z < 31;
}

export function isNearFloorInteraction(player:{x:number;y:number;z:number},target:{x:number;y:number;z:number},radius:number,objectHeight=0):boolean {
  return Math.abs(player.y-(target.y-objectHeight))<1.65 && Math.hypot(player.x-target.x,player.z-target.z)<radius;
}
