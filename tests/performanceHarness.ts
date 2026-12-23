// Import the game and Babylon inside the same TS-loader module scope.
export { CampusGameEngine } from '../src/game/GameEngine';
export { DEFAULT_SETTINGS } from '../src/game/types';
export { MeshBuilder, NullEngine, PBRMaterial, Scene, Vector3, StandardMaterial, PointLight, HemisphericLight, SpotLight } from '@babylonjs/core';
export { FreeCamera } from '@babylonjs/core';
export { batchStaticArchitecture } from '../src/game/staticBatch';
