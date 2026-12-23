import { Mesh } from '@babylonjs/core';

/** Merge only explicitly registered immutable opaque architecture, in spatial chunks.
 * Colliders are independent analytical boxes, not these visual meshes. */
export function batchStaticArchitecture(meshes: Mesh[]): Mesh[] {
  const chunks = new Map<string, Mesh[]>();
  const result: Mesh[] = [];
  for (const mesh of meshes) {
    const material = mesh.material;
    if (!material || material.alpha < 1 || material.needAlphaBlending() || mesh.parent || mesh.getChildren().length > 0 || mesh.hasInstances || mesh.hasThinInstances) {
      result.push(mesh); continue;
    }
    const p = mesh.position;
    const key = [material.uniqueId, Math.floor(p.x / 12), Math.floor(p.y / 4.6), Math.floor(p.z / 12), mesh.receiveShadows].join(':');
    const list = chunks.get(key) ?? [];
    list.push(mesh);
    chunks.set(key, list);
  }
  for (const group of chunks.values()) {
    if (group.length === 1) { result.push(group[0]); continue; }
    const material = group[0].material;
    const receives = group[0].receiveShadows;
    const merged = Mesh.MergeMeshes(group, true, true);
    if (!merged) { result.push(...group); continue; }
    merged.material = material;
    merged.receiveShadows = receives;
    merged.freezeWorldMatrix();
    result.push(merged);
  }
  return result;
}
