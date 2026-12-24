import { X } from 'lucide-react';
import type { GameSettings, GraphicsPreset } from '../game/types';

interface SettingsModalProps {
  settings: GameSettings;
  rendererType: string;
  onChange: (next: GameSettings) => void;
  onClose: () => void;
}

const PRESETS: Array<{ id: GraphicsPreset; label: string; desc: string }> = [
  { id: 'low', label: 'Performance', desc: 'Recommended on phones: lower render resolution, lightweight building materials, no rain or shadows. Adaptive quality reduces load further if needed.' },
  { id: 'medium', label: 'Medium', desc: 'Balanced sharpness & effects for mid-range phones and laptops' },
  { id: 'high', label: 'High', desc: 'Full resolution, chromatic aberration, bump maps & richer rain' },
  { id: 'ultra', label: 'Ultra', desc: 'Supersampled clarity, highest light & particle budget' },
];

export function SettingsModal({ settings, rendererType, onChange, onClose }: SettingsModalProps) {
  const update = <K extends keyof GameSettings>(key: K, val: GameSettings[K]) => {
    onChange({ ...settings, [key]: val });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 sm:p-6">
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col bg-[#111318] border border-white/10 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div>
            <p className="text-xs text-stone-400">Active Engine · {rendererType}</p>
            <h2 className="font-display text-2xl text-stone-100">Game Settings</h2>
          </div>
          <button onClick={onClose} aria-label="Close settings" className="p-2 text-stone-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6 overflow-y-auto flex-1">
          <section className="space-y-3">
            <div className="flex justify-between items-center">
              <h3 className="text-sm font-medium text-white">Touch controls</h3>
              <button className="text-xs text-teal-300 px-2 py-1" onClick={()=>onChange({...settings,stickSize:100,buttonSize:100})}>Reset sizes</button>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {(['stickSize','buttonSize'] as const).map(key=><label key={key} className="text-sm text-stone-200">
                <span className="flex justify-between">{key==='stickSize'?'Joystick':'Action buttons'}<output className="font-mono text-teal-300">{settings[key]}%</output></span>
                <input className="w-full h-8 accent-teal-400" type="range" min={75} max={140} step={5} value={settings[key]} onChange={e=>update(key,Number(e.target.value))}/>
              </label>)}
            </div>
            <div aria-hidden="true" className="flex h-28 items-center justify-between px-6 rounded-lg bg-black/40 border border-white/10">
              <span className="rounded-full border border-white/25 flex justify-center items-center bg-white/5" style={{width:72*settings.stickSize/100,height:72*settings.stickSize/100}}>
                <span className="w-2/5 h-2/5 rounded-full bg-white/30"/>
              </span>
              <div className="flex gap-2 items-center" style={{transform:'scale('+settings.buttonSize/100+')',transformOrigin:'right'}}>
                <span className="rounded-full border border-white/25 grid place-items-center w-10 h-10 text-xs">Run</span>
                <span className="rounded-full border border-red-400 bg-red-800 grid place-items-center w-12 h-12 text-xs">Use</span>
              </div>
            </div>
            <p className="text-xs text-stone-400">Applies to walking and drone flight.</p>
          </section>
          <div>
            <span className="text-xs text-stone-400 block mb-2">Graphics Preset</span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {PRESETS.map((p) => (
                <button
                  key={p.id}
                  onClick={() => update('graphics', p.id)}
                  className={`px-3 py-2.5 text-left border transition-colors ${
                    settings.graphics === p.id
                      ? 'bg-red-950/40 border-red-500 text-stone-100'
                      : 'bg-[#0a0c10] border-white/10 text-stone-400 hover:border-white/25'
                  }`}
                >
                  <div className="text-sm font-medium">{p.label}</div>
                </button>
              ))}
            </div>
            <p className="text-xs text-stone-500 mt-2">
              {PRESETS.find((p) => p.id === settings.graphics)?.desc}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <label className="block">
              <div className="flex justify-between text-xs text-stone-300 mb-1.5">
                <span>Field of View</span>
                <span className="font-mono-tabular">{settings.fov}°</span>
              </div>
              <input
                type="range"
                min={58}
                max={95}
                value={settings.fov}
                onChange={(e) => update('fov', Number(e.target.value))}
                className="w-full accent-red-600"
              />
            </label>

            <label className="block">
              <div className="flex justify-between text-xs text-stone-300 mb-1.5">
                <span>Mouse Sensitivity</span>
                <span className="font-mono-tabular">{settings.mouseSensitivity.toFixed(1)}x</span>
              </div>
              <input
                type="range"
                min={0.4}
                max={2.4}
                step={0.1}
                value={settings.mouseSensitivity}
                onChange={(e) => update('mouseSensitivity', Number(e.target.value))}
                className="w-full accent-red-600"
              />
            </label>

            <label className="block">
              <div className="flex justify-between text-xs text-stone-300 mb-1.5">
                <span>Touch Sensitivity</span>
                <span className="font-mono-tabular">{settings.touchSensitivity.toFixed(1)}x</span>
              </div>
              <input
                type="range"
                min={0.4}
                max={2.4}
                step={0.1}
                value={settings.touchSensitivity}
                onChange={(e) => update('touchSensitivity', Number(e.target.value))}
                className="w-full accent-red-600"
              />
            </label>

            <label className="block">
              <div className="flex justify-between text-xs text-stone-300 mb-1.5">
                <span>Master Volume</span>
                <span className="font-mono-tabular">{Math.round(settings.masterVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.masterVolume}
                onChange={(e) => update('masterVolume', Number(e.target.value))}
                className="w-full accent-red-600"
              />
            </label>

            <label className="block">
              <div className="flex justify-between text-xs text-stone-300 mb-1.5">
                <span>Rain & Ambience</span>
                <span className="font-mono-tabular">{Math.round(settings.ambientVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.ambientVolume}
                onChange={(e) => update('ambientVolume', Number(e.target.value))}
                className="w-full accent-red-600"
              />
            </label>

            <label className="block">
              <div className="flex justify-between text-xs text-stone-300 mb-1.5">
                <span>Proximity Voice Volume</span>
                <span className="font-mono-tabular">{Math.round(settings.voiceVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.voiceVolume}
                onChange={(e) => update('voiceVolume', Number(e.target.value))}
                className="w-full accent-red-600"
              />
            </label>
          </div>

          <div className="border-t border-white/10 pt-4">
            <span className="text-xs text-stone-400 block mb-3">Accessibility & Comfort</span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm text-stone-200">
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input type="checkbox" checked={settings.cameraBob} onChange={(e) => update('cameraBob', e.target.checked)} className="accent-red-600" />
                Camera Bobbing
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input type="checkbox" checked={settings.retroScreen} onChange={(e)=>update('retroScreen',e.target.checked)} className="accent-red-600"/>
                VHS / CRT · Scanlines &amp; static
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input type="checkbox" checked={settings.reducedMotion} onChange={(e) => update('reducedMotion', e.target.checked)} className="accent-red-600" />
                Reduced Motion
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input type="checkbox" checked={settings.reducedFlashing} onChange={(e) => update('reducedFlashing', e.target.checked)} className="accent-red-600" />
                Reduced Flashing (Lightning & Flicker)
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input type="checkbox" checked={settings.reducedJumpscare} onChange={(e) => update('reducedJumpscare', e.target.checked)} className="accent-red-600" />
                Reduced Jumpscare Audio
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input type="checkbox" checked={settings.pushToTalk} onChange={(e) => update('pushToTalk', e.target.checked)} className="accent-red-600" />
                Push-to-Talk (hold T on keyboard)
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input type="checkbox" checked={settings.vibration} onChange={(e) => update('vibration', e.target.checked)} className="accent-red-600" />
                Mobile Vibration Feedback
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input type="checkbox" checked={settings.adaptiveQuality} onChange={(e) => update('adaptiveQuality', e.target.checked)} className="accent-red-600" />
                Adaptive Resolution (Auto FPS)
              </label>
            </div>
          </div>
        </div>

        <div className="px-6 py-4 border-t border-white/10 flex justify-end bg-[#0d0f14]">
          <button
            onClick={onClose}
            className="px-5 py-2 text-sm font-medium bg-red-700 hover:bg-red-600 text-white"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
