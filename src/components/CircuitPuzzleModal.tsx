import { useState } from 'react';
import { X, Zap } from 'lucide-react';

interface CircuitPuzzleModalProps {
  onSolve: () => void;
  onClose: () => void;
}

const BREAKER_NODES = [
  { id: 'r1', label: 'Bus A — Lighting', volts: 60 },
  { id: 'r2', label: 'Bus B — Engineering Wing', volts: 80 },
  { id: 'r3', label: 'Bus C — Computer Lab', volts: 40 },
  { id: 'r4', label: 'Bus D — North Corridor', volts: 30 },
  { id: 'r5', label: 'Bus E — Library Feed', volts: 50 },
  { id: 'r6', label: 'Bus F — Emergency Relay', volts: 100 },
];

const TARGET_VOLTS = 220;

export function CircuitPuzzleModal({ onSolve, onClose }: CircuitPuzzleModalProps) {
  const [active, setActive] = useState<Record<string, boolean>>({
    r1: true,
    r2: false,
    r3: false,
    r4: true,
    r5: false,
    r6: false,
  });

  const total = BREAKER_NODES.reduce((sum, n) => (active[n.id] ? sum + n.volts : sum), 0);
  const balanced = total === TARGET_VOLTS;

  const toggle = (id: string) => {
    setActive((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg max-h-[calc(100dvh-2rem)] overflow-y-auto touch-pan-y bg-[#111318] border border-white/10 shadow-2xl p-6">
        <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
          <div>
            <p className="text-xs text-stone-400 tracking-wide">Electrical Engineering Laboratory</p>
            <h2 className="font-display text-2xl text-stone-100 mt-1">Main Breaker Calibration</h2>
          </div>
          <button
            onClick={onClose}
            aria-label="Close circuit panel"
            className="p-2 text-stone-400 hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-sm text-stone-300 mt-4 leading-relaxed">
          Toggle the feeder switches below until the campus main bus reads exactly{' '}
          <span className="font-mono-tabular text-stone-100 font-semibold">{TARGET_VOLTS}V</span>.
        </p>

        <div className="mt-5 flex items-baseline justify-between bg-[#0a0c10] border border-white/10 px-4 py-3">
          <span className="text-xs text-stone-400">Active Load Reading</span>
          <span
            className={`font-mono-tabular text-2xl font-semibold ${
              balanced ? 'text-emerald-400' : total > TARGET_VOLTS ? 'text-red-400' : 'text-amber-300'
            }`}
          >
            {total}V / {TARGET_VOLTS}V
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
          {BREAKER_NODES.map((node) => {
            const isOn = active[node.id];
            return (
              <button
                key={node.id}
                onClick={() => toggle(node.id)}
                className={`flex items-center justify-between px-4 py-3 border text-left transition-colors ${
                  isOn
                    ? 'bg-red-950/35 border-red-500/60 text-stone-100'
                    : 'bg-[#0b0d12] border-white/10 text-stone-400 hover:border-white/25'
                }`}
              >
                <div>
                  <div className="text-sm font-medium">{node.label}</div>
                  <div className="text-xs font-mono-tabular text-stone-400 mt-0.5">
                    {isOn ? 'Closed' : 'Open'} · +{node.volts}V
                  </div>
                </div>
                <Zap className={`w-4 h-4 shrink-0 ${isOn ? 'text-amber-300' : 'text-stone-600'}`} />
              </button>
            );
          })}
        </div>

        <div className="mt-6 flex items-center justify-end gap-3 pt-4 border-t border-white/10">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm text-stone-300 hover:text-white transition-colors"
          >
            Cancel
          </button>
          <button
            disabled={!balanced}
            onClick={onSolve}
            className={`px-5 py-2 text-sm font-medium transition-colors ${
              balanced
                ? 'bg-red-700 hover:bg-red-600 text-white'
                : 'bg-white/10 text-stone-500 cursor-not-allowed'
            }`}
          >
            Commit Relay Balance
          </button>
        </div>
      </div>
    </div>
  );
}
