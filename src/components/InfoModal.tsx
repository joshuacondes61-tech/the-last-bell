import { X } from 'lucide-react';

interface InfoModalProps {
  mode: 'howto' | 'credits';
  onClose: () => void;
}

export function InfoModal({ mode, onClose }: InfoModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto bg-[#111318] border border-white/10 p-6 shadow-2xl space-y-5">
        <div className="flex items-start justify-between border-b border-white/10 pb-3">
          <div>
            <p className="text-xs text-stone-400">
              {mode === 'howto' ? 'Survival Guide' : 'Production Credits'}
            </p>
            <h2 className="font-display text-2xl text-stone-100">
              {mode === 'howto' ? 'How to Survive the Night' : 'THE LAST BELL: Campus Nightmare'}
            </h2>
          </div>
          <button onClick={onClose} aria-label="Close" className="p-2 text-stone-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        {mode === 'howto' ? (
          <div className="space-y-4 text-sm text-stone-300 leading-relaxed">
            <div>
              <h3 className="text-stone-100 font-medium mb-1">Escape Sequence</h3>
              <p>
                Find 3 campus access cards (Engineering Classroom, Computer Lab, Administration) and 2 high-voltage fuses (Electrical Lab, Storage Room). Calibrate the 220V circuit panel inside the EE Lab, restart the backup generator, engage both wing breakers, unlock the Security Office for the Exit Key, then escape through the North Emergency Exit Gate.
              </p>
            </div>
            <div>
              <h3 className="text-stone-100 font-medium mb-1">Desktop Controls</h3>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs font-mono-tabular text-stone-400">
                <span>WASD · Move</span>
                <span>Mouse · Look (click viewport)</span>
                <span>Shift · Sprint</span>
                <span>Ctrl / C · Crouch</span>
                <span>Space · Jump</span>
                <span>E · Interact / Hide</span>
                <span>F · Flashlight</span>
                <span>V · 1st / 3rd Person</span>
                <span>Tab · Inventory</span>
                <span>M · Campus Map</span>
                <span>Esc · Pause / exit feed</span>
                <span>Lift · Select G–24F</span>
                <span>R · Deploy / recall drone</span>
                <span>Drone: Space / Ctrl · Up / down</span>
                <span>Drone: WASD / drag look · Fly</span>
                <span>G · Motion scanner</span>
                <span>Q / E · CCTV feeds</span>
              </div>
            </div>
            <div>
              <h3 className="text-stone-100 font-medium mb-1">Exploration & Reconnaissance</h3>
              <p>Explore 24 levels by elevator or west stairs. After restoring power, inspect live cameras at the Security Office console. Collect the drone in Computer Lab and scanner in EE Lab. Fly outdoors for unrestricted range and altitude. Boost also speeds up climbs. Only Survival and co-op use drone charge.</p>
              <p className="mt-2">Practice starts at the south gate. Interact with the guard (G), request an RFID pass and tap it on entry and exit. Talk to Mika (S) and Prof. Santos (I) to get directions and borrow a drone. The emergency exit has its own key.</p>
            </div><div>
              <h3 className="text-stone-100 font-medium mb-1">Surviving the hunters</h3>
              <p>
                Two hunters patrol the ground floor. Each upper hall has a sentry. Back away as it raises its arms, then move while it retreats. Practice and Free Explore have no monsters. Kill your beam and press <span className="font-mono-tabular text-stone-100">E</span> beside lockers or reading desks to hide.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-4 text-sm text-stone-300 leading-relaxed">
            <div className="bg-[#090b0f] border border-white/10 p-4">
              <div className="text-xs text-stone-400">Lead Developer & Creator</div>
              <div className="font-display text-2xl text-stone-100 mt-1">JOSHUA B CONDES</div>
              <div className="text-xs text-stone-400 mt-1">Built for BSEE 1B</div>
            </div>
            <div className="text-xs text-stone-400 space-y-2">
              <p>
                Engine: Babylon.js (WebGPU with automatic WebGL 2 fallback), procedural PBR textures, Web Audio API procedural positional horror soundscape, Node.js WebSocket authoritative multiplayer, Firebase Authentication & Firestore, and WebRTC proximity voice chat.
              </p>
              <p>
                Transparency note: Character models and campus props are original procedural articulated 3D rigs generated in-engine. External GLTF photorealistic character scans, MediaPipe landmark meshes, and dedicated TURN relay credentials (WEBRTC_TURN_URL) can be plugged in via environment variables.
              </p>
            </div>
          </div>
        )}

        <div className="flex justify-end pt-2 border-t border-white/10">
          <button onClick={onClose} className="px-5 py-2 text-sm bg-red-700 hover:bg-red-600 text-white">
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
