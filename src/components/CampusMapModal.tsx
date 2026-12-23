import { X } from 'lucide-react';
import {
  CAMPUS_ZONES,
  ELEVATOR_CONFIG,
  STAIRCASE_CONFIG,
  STATION_POSITIONS,
  UPPER_TERRACE_BOUNDS,
} from '../game/campusLayout';

interface CampusMapModalProps {
  playerPos: { x: number; z: number; yaw: number };
  powerRestored: boolean;
  exitUnlocked: boolean;
  onClose: () => void;
}

const SHORT_NAMES: Record<string, string> = {
  courtyard: 'Courtyard',
  entrance: 'Entrance',
  admin: 'Admin',
  security: 'Security',
  restrooms: 'Restrooms',
  hall_west: 'W. Hall',
  hall_east: 'E. Hall',
  eng_classroom: 'Eng. Room',
  ee_lab: 'EE Lab',
  computer_lab: 'Comp. Lab',
  faculty: 'Faculty',
  clinic: 'Clinic',
  library: 'Library',
  canteen: 'Canteen',
  storage: 'Storage',
  hidden_passage: 'Passage',
  emergency_exit: 'EXIT',
};

export function CampusMapModal({
  playerPos,
  powerRestored,
  exitUnlocked,
  onClose,
}: CampusMapModalProps) {
  // Convert world coordinates (-33..33 x, -23..33 z) to SVG (0..660, 0..560)
  const toSvgX = (x: number) => (x + 33) * 10;
  const toSvgY = (z: number) => (33 - z) * 10;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 sm:p-4">
      <div className="w-full max-w-3xl max-h-[92vh] flex flex-col bg-[#0e1015] border border-white/15 p-4 sm:p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-stone-400">Ground &amp; 2F Terrace Schematic</p>
            <h2 className="font-display text-lg sm:text-xl text-stone-100">Campus Blueprint</h2>
          </div>
          <button
            onClick={onClose}
            aria-label="Close map"
            className="p-2 text-stone-400 hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-3 bg-[#07080b] border border-white/10 overflow-hidden flex-1 min-h-0">
          <svg viewBox="0 0 660 560" className="w-full h-auto max-h-[60vh]">
            {CAMPUS_ZONES.filter((z) => z.floorY >= 0).map((zone) => {
              const x = toSvgX(zone.x - zone.w / 2);
              const y = toSvgY(zone.z + zone.d / 2);
              const w = zone.w * 10;
              const h = zone.d * 10;
              const label = SHORT_NAMES[zone.id] ?? zone.name;
              const isNarrow = w < 52;
              return (
                <g key={zone.id}>
                  <rect
                    x={x}
                    y={y}
                    width={w}
                    height={h}
                    fill={zone.outdoor ? '#131d2b' : zone.id === 'emergency_exit' ? '#241416' : '#181c24'}
                    stroke="rgba(255,255,255,0.2)"
                    strokeWidth="1.25"
                  />
                  <text
                    x={x + w / 2}
                    y={y + h / 2}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fill="#d6d3d1"
                    fontSize={isNarrow ? '8.5' : '10'}
                    fontFamily="DM Sans, sans-serif"
                    transform={isNarrow ? `rotate(-90 ${x + w / 2} ${y + h / 2})` : undefined}
                  >
                    {label}
                  </text>
                </g>
              );
            })}

            {/* 2nd Floor Terrace subtle dashed outline */}
            <rect
              x={toSvgX(UPPER_TERRACE_BOUNDS.minX)}
              y={toSvgY(UPPER_TERRACE_BOUNDS.maxZ)}
              width={(UPPER_TERRACE_BOUNDS.maxX - UPPER_TERRACE_BOUNDS.minX) * 10}
              height={(UPPER_TERRACE_BOUNDS.maxZ - UPPER_TERRACE_BOUNDS.minZ) * 10}
              fill="none"
              stroke="rgba(251,191,36,0.32)"
              strokeWidth="1.5"
              strokeDasharray="5 4"
            />

            {/* West Courtyard Staircase */}
            <rect
              x={toSvgX(STAIRCASE_CONFIG.centerX - STAIRCASE_CONFIG.width / 2)}
              y={toSvgY(STAIRCASE_CONFIG.startZ)}
              width={STAIRCASE_CONFIG.width * 10}
              height={(STAIRCASE_CONFIG.startZ - STAIRCASE_CONFIG.endZ) * 10}
              fill="rgba(148,163,184,0.22)"
              stroke="#94a3b8"
              strokeWidth="1.2"
            />
            <text
              x={toSvgX(STAIRCASE_CONFIG.centerX)}
              y={toSvgY((STAIRCASE_CONFIG.startZ + STAIRCASE_CONFIG.endZ) / 2)}
              textAnchor="middle"
              dominantBaseline="middle"
              fill="#e2e8f0"
              fontSize="8"
              fontFamily="DM Sans, sans-serif"
              transform={`rotate(-90 ${toSvgX(STAIRCASE_CONFIG.centerX)} ${toSvgY((STAIRCASE_CONFIG.startZ + STAIRCASE_CONFIG.endZ) / 2)})`}
            >
              STAIRS
            </text>

            {/* Service Elevator (G <-> 2F) */}
            <rect
              x={toSvgX(ELEVATOR_CONFIG.centerX - ELEVATOR_CONFIG.width / 2)}
              y={toSvgY(ELEVATOR_CONFIG.centerZ + ELEVATOR_CONFIG.depth / 2)}
              width={ELEVATOR_CONFIG.width * 10}
              height={ELEVATOR_CONFIG.depth * 10}
              fill="#1e293b"
              stroke="#38bdf8"
              strokeWidth="1.6"
            />
            <text
              x={toSvgX(ELEVATOR_CONFIG.centerX)}
              y={toSvgY(ELEVATOR_CONFIG.centerZ)}
              textAnchor="middle"
              dominantBaseline="middle"
              fill="#bae6fd"
              fontSize="7.5"
              fontWeight="600"
              fontFamily="JetBrains Mono, monospace"
            >
              ELV
            </text>

            {/* Key stations */}
            <circle
              cx={toSvgX(STATION_POSITIONS.circuitPanel.x)}
              cy={toSvgY(STATION_POSITIONS.circuitPanel.z)}
              r="6"
              fill="#38bdf8"
              stroke="#082f49"
              strokeWidth="1.5"
            />
            <circle
              cx={toSvgX(STATION_POSITIONS.generator.x)}
              cy={toSvgY(STATION_POSITIONS.generator.z)}
              r="6"
              fill={powerRestored ? '#22c55e' : '#f59e0b'}
              stroke="#052e16"
              strokeWidth="1.5"
            />
            <circle
              cx={toSvgX(STATION_POSITIONS.emergencyExit.x)}
              cy={toSvgY(STATION_POSITIONS.emergencyExit.z)}
              r="7"
              fill={exitUnlocked ? '#22c55e' : '#dc2626'}
              stroke="#450a0a"
              strokeWidth="1.5"
            />

            {/* Player marker */}
            <g
              transform={`translate(${toSvgX(playerPos.x)}, ${toSvgY(playerPos.z)}) rotate(${(playerPos.yaw * 180) / Math.PI})`}
            >
              <polygon points="0,-11 6,7 0,3 -6,7" fill="#f8fafc" stroke="#b91c1c" strokeWidth="1.5" />
            </g>
          </svg>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] sm:text-xs text-stone-400">
          <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 bg-white inline-block" /> You</span>
          <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-sky-400 inline-block" /> Circuit Panel</span>
          <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-amber-400 inline-block" /> Generator</span>
          <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-red-500 inline-block" /> Exit</span>
          <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 border border-sky-400 inline-block" /> Elevator (G ↔ 2F)</span>
          <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 border border-amber-400/60 border-dashed inline-block" /> 2F Terrace</span>
        </div>
      </div>
    </div>
  );
}
