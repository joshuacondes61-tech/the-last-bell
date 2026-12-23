import { useRef, useState, type PointerEvent } from 'react';
import { Backpack, Flashlight, Hand, Mic, MicOff } from 'lucide-react';
import type { MobileInputState } from '../game/GameEngine';

interface MobileControlsProps {
  onInput: (partial: Partial<MobileInputState>) => void;
  onInteract: () => void;
  onFlashlight: () => void;
  onToggleInventory: () => void;
  onToggleMic: () => void;
  flashlightOn: boolean;
  micMuted: boolean;
  crouching: boolean;
}

/**
 * Dedicated landscape-oriented smartphone touch interface.
 * Virtual thumbstick on bottom-left, look drag surface across right half,
 * and ergonomic action buttons clustered for thumb reach.
 */
export function MobileControls({
  onInput,
  onInteract,
  onFlashlight,
  onToggleInventory,
  onToggleMic,
  flashlightOn,
  micMuted,
  crouching,
}: MobileControlsProps) {
  const stickOrigin = useRef<{ x: number; y: number; id: number } | null>(null);
  const lookLast = useRef<{ x: number; y: number; id: number } | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const [sprinting, setSprinting] = useState(false);

  const onStickStart = (e: PointerEvent<HTMLDivElement>) => {
    if (stickOrigin.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    stickOrigin.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
  };

  const onStickMove = (e: PointerEvent<HTMLDivElement>) => {
    const origin = stickOrigin.current;
    if (!origin || origin.id !== e.pointerId) return;
    const t = e;
    const maxR = Math.max(25, e.currentTarget.clientWidth * 0.32);
    const dx = t.clientX - origin.x;
    const dy = t.clientY - origin.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxR);
    const angle = Math.atan2(dy, dx);
    const kx = Math.cos(angle) * clamped;
    const ky = Math.sin(angle) * clamped;
    setKnob({ x: kx, y: ky });
    onInput({ moveX: kx / maxR, moveZ: -ky / maxR });
  };

  const onStickEnd = (e: PointerEvent<HTMLDivElement>) => {
    if (stickOrigin.current?.id !== e.pointerId) return;
    stickOrigin.current = null;
    setKnob({ x: 0, y: 0 });
    onInput({ moveX: 0, moveZ: 0 });
  };

  const onLookStart = (e: PointerEvent<HTMLDivElement>) => {
    if (lookLast.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    lookLast.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
  };

  const onLookMove = (e: PointerEvent<HTMLDivElement>) => {
    const prev = lookLast.current;
    if (!prev || prev.id !== e.pointerId) return;
    const t = e;
    onInput({ lookDeltaX: t.clientX - prev.x, lookDeltaY: t.clientY - prev.y });
    lookLast.current = { x: t.clientX, y: t.clientY, id: e.pointerId };
  };

  const onLookEnd = (e: PointerEvent<HTMLDivElement>) => {
    if (lookLast.current?.id !== e.pointerId) return;
    lookLast.current = null;
  };

  return (
    <div className="fixed inset-0 z-30 pointer-events-none touch-controls mobile-player-controls">
      {/* Right-half touch camera drag surface */}
      <div
        className="mobile-look absolute right-0 top-14 bottom-32 left-1/2 pointer-events-auto touch-none"
        onPointerDown={onLookStart}
        onPointerMove={onLookMove}
        onPointerUp={onLookEnd}
        onPointerCancel={onLookEnd}
        onLostPointerCapture={onLookEnd}
      />

      {/* Left virtual movement thumbstick */}
      <div
        className="mobile-stick absolute left-6 bottom-6 w-28 h-28 rounded-full bg-black/35 border border-white/20 flex items-center justify-center pointer-events-auto touch-none"
        onPointerDown={onStickStart}
        onPointerMove={onStickMove}
        onPointerUp={onStickEnd}
        onPointerCancel={onStickEnd}
        onLostPointerCapture={onStickEnd}
      >
        <div
          className="w-12 h-12 rounded-full bg-white/25 border border-white/40"
          style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}
        />
      </div>

      {/* Right thumb action cluster */}
      <div className="mobile-actions absolute right-5 bottom-5 flex items-end gap-2.5 pointer-events-auto touch-none">
        <button
          onClick={() => onToggleMic()}
          className="w-12 h-12 rounded-full bg-black/55 border border-white/20 flex items-center justify-center text-stone-100"
          aria-label="Toggle microphone"
        >
          {micMuted ? <MicOff className="w-5 h-5 text-red-400" /> : <Mic className="w-5 h-5 text-emerald-400" />}
        </button>

        <button
          onClick={() => onToggleInventory()}
          className="w-12 h-12 rounded-full bg-black/55 border border-white/20 flex items-center justify-center text-stone-100"
          aria-label="Inventory"
        >
          <Backpack className="w-5 h-5" />
        </button>

        <div className="flex flex-col gap-2">
          <div className="flex gap-2">
            <button
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                setSprinting(true);
                onInput({ sprint: true });
              }}
              onPointerUp={() => { setSprinting(false); onInput({ sprint: false }); }}
              onPointerCancel={() => { setSprinting(false); onInput({ sprint: false }); }}
              onLostPointerCapture={() => { setSprinting(false); onInput({ sprint: false }); }}
              className={`px-3 h-11 rounded-full border text-xs font-medium ${
                sprinting ? 'bg-red-700 border-red-400 text-white' : 'bg-black/55 border-white/20 text-stone-200'
              }`}
            >
              Run
            </button>
            <button
              onClick={() => onInput({ crouch: !crouching })}
              className={`px-3 h-11 rounded-full border text-xs font-medium ${
                crouching ? 'bg-amber-700 border-amber-400 text-white' : 'bg-black/55 border-white/20 text-stone-200'
              }`}
            >
              Crouch
            </button>
            <button
              onClick={() => onInput({ jumpQueued: true })}
              className="px-3 h-11 rounded-full bg-black/55 border border-white/20 text-xs font-medium text-stone-200"
            >
              Jump
            </button>
          </div>
          <div className="flex gap-2 justify-end">
            <button
              onClick={() => onFlashlight()}
              className={`w-14 h-14 rounded-full border flex items-center justify-center ${
                flashlightOn ? 'bg-amber-500/30 border-amber-300 text-amber-200' : 'bg-black/60 border-white/25 text-stone-300'
              }`}
              aria-label="Toggle flashlight"
            >
              <Flashlight className="w-6 h-6" />
            </button>
            <button
              onClick={() => onInteract()}
              className="w-16 h-16 rounded-full bg-red-800/85 border border-red-400/70 flex items-center justify-center text-white"
              aria-label="Interact"
            >
              <Hand className="w-7 h-7" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
