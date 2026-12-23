import { X } from 'lucide-react';
import { CAMPUS_ZONES, STATION_POSITIONS } from '../game/campusLayout';

interface CampusMapModalProps {
  playerPos: { x: number; z: number; yaw: number };
  powerRestored: boolean;
  exitUnlocked: boolean;
  onClose: () => void;
}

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-3xl bg-[#0e1015] border border-white/10 p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div>
            <p className="text-xs text-stone-400">Ground Floor Schematic</p>
            <h2 className="font-display text-xl text-stone-100">Campus Blueprint</h2>
          </div>
          <button
            onClick={onClose}
            aria-label="Close map"
            className="p-2 text-stone-400 hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-4 bg-[#07080b] border border-white/10 overflow-hidden">
          <svg viewBox="0 0 660 560" className="w-full h-auto max-h-[60vh]">
            {CAMPUS_ZONES.filter((z) => z.floorY >= 0).map((zone) => {
              const x = toSvgX(zone.x - zone.w / 2);
              const y = toSvgY(zone.z + zone.d / 2);
              const w = zone.w * 10;
              const h = zone.d * 10;
              return (
                <g key={zone.id}>
                  <rect
                    x={x}
                    y={y}
                    width={w}
                    height={h}
                    fill={zone.outdoor ? '#131b26' : '#181c24'}
                    stroke="rgba(255,255,255,0.22)"
                    strokeWidth="1.5"
                  />
                  <text
                    x={x + w / 2}
                    y={y + h / 2}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fill="#cbd5e1"
                    fontSize="9.5"
                    fontFamily="DM Sans, sans-serif"
                  >
                    {zone.name.replace('Electrical Engineering Laboratory', 'EE Lab').replace('Main University Entrance', 'Entrance')}
                  </text>
                </g>
              );
            })}

            {/* Key stations */}
            <circle
              cx={toSvgX(STATION_POSITIONS.circuitPanel.x)}
              cy={toSvgY(STATION_POSITIONS.circuitPanel.z)}
              r="6"
              fill="#38bdf8"
            />
            <circle
              cx={toSvgX(STATION_POSITIONS.generator.x)}
              cy={toSvgY(STATION_POSITIONS.generator.z)}
              r="6"
              fill={powerRestored ? '#22c55e' : '#f59e0b'}
            />
            <circle
              cx={toSvgX(STATION_POSITIONS.emergencyExit.x)}
              cy={toSvgY(STATION_POSITIONS.emergencyExit.z)}
              r="7"
              fill={exitUnlocked ? '#22c55e' : '#dc2626'}
            />

            {/* Player marker */}
            <g
              transform={`translate(${toSvgX(playerPos.x)}, ${toSvgY(playerPos.z)}) rotate(${(playerPos.yaw * 180) / Math.PI})`}
            >
              <polygon points="0,-10 6,7 0,3 -6,7" fill="#f8fafc" stroke="#b91c1c" strokeWidth="1.5" />
            </g>
          </svg>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-5 text-xs text-stone-400">
          <span>White arrow · You</span>
          <span>Blue dot · Circuit Panel</span>
          <span>Amber/Green · Generator</span>
          <span>Red/Green · Emergency Exit</span>
        </div>
      </div>
    </div>
  );
}
