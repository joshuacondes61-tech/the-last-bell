import {
  Color3,
  Color4,
  DirectionalLight,
  Engine,
  FreeCamera,
  HemisphericLight,
  Scene,
  Vector3,
} from '@babylonjs/core';
import { buildSurvivorRig, type HumanoidRig } from './characterBuilder';
import type { CharacterAppearance } from './types';

/**
 * Real-time rotating 3D preview viewport for the character customization modal.
 */
export class CharacterPreviewEngine {
  private engine: Engine;
  private scene: Scene;
  private rig: HumanoidRig;
  private angle = Math.PI;
  private disposed = false;

  constructor(
    canvas: HTMLCanvasElement,
    appearance: CharacterAppearance,
    faceDataUrl: string | null,
  ) {
    this.engine = new Engine(canvas, true, { adaptToDeviceRatio: true });
    this.scene = new Scene(this.engine);
    this.scene.clearColor = new Color4(0.055, 0.06, 0.075, 1);

    const camera = new FreeCamera('preview_cam', new Vector3(0, 1.32, 2.7), this.scene);
    camera.setTarget(new Vector3(0, 1.05, 0));

    const hemi = new HemisphericLight('prev_hemi', new Vector3(0, 1, 0), this.scene);
    hemi.intensity = 0.85;
    hemi.diffuse = new Color3(0.82, 0.86, 0.94);

    const key = new DirectionalLight('prev_key', new Vector3(-0.6, -0.8, -0.5), this.scene);
    key.intensity = 1.45;
    key.diffuse = new Color3(1.0, 0.93, 0.86);

    const rim = new DirectionalLight('prev_rim', new Vector3(0.7, -0.2, 0.8), this.scene);
    rim.intensity = 0.95;
    rim.diffuse = new Color3(0.85, 0.35, 0.35);

    this.rig = buildSurvivorRig(this.scene, 'preview', appearance, faceDataUrl);

    this.engine.runRenderLoop(() => {
      if (this.disposed) return;
      const dt = Math.min(0.05, this.engine.getDeltaTime() / 1000);
      this.angle += dt * 0.48;
      this.rig.root.rotation.y = this.angle;
      this.rig.animate(dt, {
        moving: false,
        sprinting: false,
        crouching: false,
        incapacitated: false,
        flashlightOn: false,
      });
      this.scene.render();
    });
  }

  public update(appearance: CharacterAppearance, faceDataUrl: string | null): void {
    this.rig.updateAppearance(appearance, faceDataUrl);
  }

  public dispose(): void {
    this.disposed = true;
    this.rig.dispose();
    this.scene.dispose();
    this.engine.dispose();
  }
}
