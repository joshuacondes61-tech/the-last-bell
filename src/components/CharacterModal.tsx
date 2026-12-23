import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Trash2, Upload, X } from 'lucide-react';
import { CharacterPreviewEngine } from '../game/CharacterPreview';
import type {
  AccessoryType,
  BackpackStyle,
  CharacterAppearance,
  HairStyle,
  OutfitType,
} from '../game/types';

interface CharacterModalProps {
  appearance: CharacterAppearance;
  displayName: string;
  section: string;
  faceDataUrl: string | null;
  selfieConsentGranted: boolean;
  shareFaceWithTeam: boolean;
  onSave: (data: {
    displayName: string;
    section: string;
    appearance: CharacterAppearance;
    faceDataUrl: string | null;
    selfieConsentGranted: boolean;
    shareFaceWithTeam: boolean;
  }) => void;
  onClose: () => void;
}

const SKIN_TONES = ['#f2d2be', '#e5b899', '#d6a485', '#b98260', '#8d5b3e', '#5a3a27'];
const HAIR_COLORS = ['#191614', '#38271c', '#614126', '#8a6845', '#52525b', '#7f1d1d'];
const OUTFIT_COLORS = ['#e5e7eb', '#1e293b', '#475569', '#7f1d1d', '#1f3a34', '#3b2f26'];

export function CharacterModal({
  appearance: initialApp,
  displayName: initialName,
  section: initialSection,
  faceDataUrl: initialFace,
  selfieConsentGranted: initialConsent,
  shareFaceWithTeam: initialShare,
  onSave,
  onClose,
}: CharacterModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewRef = useRef<CharacterPreviewEngine | null>(null);
  const [name, setName] = useState(initialName);
  const [section, setSection] = useState(initialSection);
  const [app, setApp] = useState<CharacterAppearance>(initialApp);
  const [faceUrl, setFaceUrl] = useState<string | null>(initialFace);
  const [consent, setConsent] = useState(initialConsent);
  const [shareFace, setShareFace] = useState(initialShare);
  const [uploadError, setUploadError] = useState<string | null>(null);

  useEffect(() => {
    if (!canvasRef.current) return;
    const preview = new CharacterPreviewEngine(canvasRef.current, app, faceUrl);
    previewRef.current = preview;
    return () => {
      preview.dispose();
      previewRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    previewRef.current?.update(app, consent ? faceUrl : null);
  }, [app, faceUrl, consent]);

  const handleSelfieUpload = (e: ChangeEvent<HTMLInputElement>) => {
    setUploadError(null);
    if (!consent) {
      setUploadError('Please confirm consent before uploading a facial image.');
      return;
    }
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setUploadError('Please upload a valid PNG, JPEG, or WebP image.');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setUploadError('Image must be under 4 MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        // Crop center square cleanly onto 256x256 canvas for head face mapping
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2;
        const sy = (img.height - side) / 2;
        const c = document.createElement('canvas');
        c.width = 256;
        c.height = 256;
        const ctx = c.getContext('2d')!;
        ctx.drawImage(img, sx, sy, side, side, 0, 0, 256, 256);
        setFaceUrl(c.toDataURL('image/jpeg', 0.82));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleRevokeAndRemove = () => {
    setFaceUrl(null);
    setConsent(false);
    setShareFace(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-6">
      <div className="w-full max-w-4xl max-h-[92vh] flex flex-col bg-[#111318] border border-white/10 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div>
            <p className="text-xs text-stone-400">3D Survivor Rig · BSEE 1B</p>
            <h2 className="font-display text-2xl text-stone-100">Character Customization</h2>
          </div>
          <button onClick={onClose} aria-label="Close" className="p-2 text-stone-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 overflow-y-auto flex-1">
          {/* Live 3D rotating survivor viewport */}
          <div className="md:col-span-5 bg-[#090a0e] border-b md:border-b-0 md:border-r border-white/10 flex flex-col items-center justify-center p-4 min-h-[280px]">
            <canvas ref={canvasRef} className="w-full h-72 md:h-96 block" />
            <p className="text-xs text-stone-500 mt-2">
              Real-time 3D preview · Procedural articulated humanoid rig
            </p>
          </div>

          {/* Controls */}
          <div className="md:col-span-7 p-6 space-y-5 overflow-y-auto">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block">
                <span className="text-xs text-stone-400 block mb-1">Display Name</span>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={32}
                  className="w-full bg-[#090a0e] border border-white/15 px-3 py-2 text-sm text-stone-100 focus:outline-none focus:border-red-500"
                />
              </label>
              <label className="block">
                <span className="text-xs text-stone-400 block mb-1">Class Section</span>
                <input
                  value={section}
                  onChange={(e) => setSection(e.target.value)}
                  maxLength={24}
                  className="w-full bg-[#090a0e] border border-white/15 px-3 py-2 text-sm text-stone-100 focus:outline-none focus:border-red-500"
                />
              </label>
            </div>

            <div>
              <span className="text-xs text-stone-400 block mb-2">Skin Tone</span>
              <div className="flex flex-wrap gap-2">
                {SKIN_TONES.map((hex) => (
                  <button
                    key={hex}
                    onClick={() => setApp((p) => ({ ...p, skinTone: hex }))}
                    aria-label={`Skin tone ${hex}`}
                    className={`w-8 h-8 border-2 ${app.skinTone === hex ? 'border-red-500 scale-105' : 'border-white/20'}`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block">
                <span className="text-xs text-stone-400 block mb-1">Hairstyle</span>
                <select
                  value={app.hairStyle}
                  onChange={(e) => setApp((p) => ({ ...p, hairStyle: e.target.value as HairStyle }))}
                  className="w-full bg-[#090a0e] border border-white/15 px-3 py-2 text-sm text-stone-100"
                >
                  <option value="short">Short Taper</option>
                  <option value="parted">Side Parted</option>
                  <option value="bob">Classic Bob</option>
                  <option value="tied">Tied Back</option>
                  <option value="curly">Curly Volume</option>
                  <option value="buzz">Buzz Cut</option>
                </select>
              </label>
              <div>
                <span className="text-xs text-stone-400 block mb-2">Hair Color</span>
                <div className="flex gap-2">
                  {HAIR_COLORS.map((hex) => (
                    <button
                      key={hex}
                      onClick={() => setApp((p) => ({ ...p, hairColor: hex }))}
                      className={`w-7 h-7 border-2 ${app.hairColor === hex ? 'border-red-500' : 'border-white/20'}`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block">
                <span className="text-xs text-stone-400 block mb-1">Outfit</span>
                <select
                  value={app.outfitType}
                  onChange={(e) => setApp((p) => ({ ...p, outfitType: e.target.value as OutfitType }))}
                  className="w-full bg-[#090a0e] border border-white/15 px-3 py-2 text-sm text-stone-100"
                >
                  <option value="uniform">University Uniform</option>
                  <option value="hoodie">Casual Hoodie</option>
                  <option value="labcoat">Engineering Lab Coat</option>
                  <option value="jacket">Field Jacket</option>
                </select>
              </label>
              <div>
                <span className="text-xs text-stone-400 block mb-2">Outfit Color</span>
                <div className="flex gap-2">
                  {OUTFIT_COLORS.map((hex) => (
                    <button
                      key={hex}
                      onClick={() => setApp((p) => ({ ...p, outfitColor: hex }))}
                      className={`w-7 h-7 border-2 ${app.outfitColor === hex ? 'border-red-500' : 'border-white/20'}`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block">
                <span className="text-xs text-stone-400 block mb-1">Backpack</span>
                <select
                  value={app.backpackStyle}
                  onChange={(e) => setApp((p) => ({ ...p, backpackStyle: e.target.value as BackpackStyle }))}
                  className="w-full bg-[#090a0e] border border-white/15 px-3 py-2 text-sm text-stone-100"
                >
                  <option value="canvas">Canvas Pack</option>
                  <option value="tactical">Tactical Pack</option>
                  <option value="satchel">Messenger Satchel</option>
                  <option value="none">None</option>
                </select>
              </label>
              <label className="block">
                <span className="text-xs text-stone-400 block mb-1">Accessory</span>
                <select
                  value={app.accessory}
                  onChange={(e) => setApp((p) => ({ ...p, accessory: e.target.value as AccessoryType }))}
                  className="w-full bg-[#090a0e] border border-white/15 px-3 py-2 text-sm text-stone-100"
                >
                  <option value="id_lanyard">University ID Lanyard</option>
                  <option value="glasses">Eyeglasses</option>
                  <option value="headphones">Headphones</option>
                  <option value="cap">Field Cap</option>
                  <option value="none">None</option>
                </select>
              </label>
            </div>

            {/* Selfie face mapping with strict privacy & consent controls */}
            <div className="border-t border-white/10 pt-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-stone-100">Optional Selfie Face Texture</span>
                {faceUrl && (
                  <button
                    onClick={handleRevokeAndRemove}
                    className="flex items-center gap-1.5 text-xs text-red-400 hover:text-red-300"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Remove & Revoke
                  </button>
                )}
              </div>
              <label className="flex items-start gap-2.5 text-xs text-stone-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                  className="mt-0.5 accent-red-600"
                />
                <span>
                  I consent to mapping my uploaded photo locally onto my 3D survivor head mesh. Facial images are kept strictly in browser memory/local device storage and are never uploaded to public profiles.
                </span>
              </label>
              <label className="flex items-start gap-2.5 text-xs text-stone-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={shareFace}
                  disabled={!consent}
                  onChange={(e) => setShareFace(e.target.checked)}
                  className="mt-0.5 accent-red-600"
                />
                <span>Allow sharing texture metadata only inside private rooms (off by default).</span>
              </label>

              <div className="flex items-center gap-3">
                <label className="inline-flex items-center gap-2 px-4 py-2 bg-[#1a1d24] hover:bg-[#232730] border border-white/15 text-xs text-stone-100 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  Upload Selfie
                  <input type="file" accept="image/*" onChange={handleSelfieUpload} className="hidden" />
                </label>
                {faceUrl && <span className="text-xs text-emerald-400">Face texture applied</span>}
              </div>
              {uploadError && <p className="text-xs text-red-400">{uploadError}</p>}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-white/10 bg-[#0d0f14]">
          <button onClick={onClose} className="px-4 py-2 text-sm text-stone-300 hover:text-white">
            Cancel
          </button>
          <button
            onClick={() =>
              onSave({
                displayName: name.trim() || 'Student',
                section: section.trim() || 'BSEE 1B',
                appearance: app,
                faceDataUrl: consent ? faceUrl : null,
                selfieConsentGranted: consent,
                shareFaceWithTeam: consent && shareFace,
              })
            }
            className="px-5 py-2 text-sm font-medium bg-red-700 hover:bg-red-600 text-white transition-colors"
          >
            Save Survivor
          </button>
        </div>
      </div>
    </div>
  );
}
