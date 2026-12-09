import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export interface MountModelOptions {
  position?: [number, number, number];
  rotationY?: number;
  targetHeight?: number;
  scale?: number;
  tintColor?: string;
  emissiveColor?: string;
  emissiveIntensity?: number;
  castShadow?: boolean;
  receiveShadow?: boolean;
  hideFallback?: THREE.Object3D;
  clickTargets?: THREE.Object3D[];
  isDisposed?: () => boolean;
}

const loader = new GLTFLoader();
const modelCache = new Map<string, Promise<THREE.Group | null>>();

function normalizeModelName(modelName: string): string {
  return modelName.endsWith('.glb') ? modelName : `${modelName}.glb`;
}

function loadCachedTemplate(modelName: string): Promise<THREE.Group | null> {
  const filename = normalizeModelName(modelName);
  let pending = modelCache.get(filename);
  if (!pending) {
    pending = loader
      .loadAsync(`/models/${filename}`)
      .then((gltf) => gltf.scene)
      .catch(() => null);
    modelCache.set(filename, pending);
  }
  return pending;
}

function cloneMaterialWithOverrides(
  mat: THREE.Material,
  tint: THREE.Color | null,
  emissive: THREE.Color | null,
  emissiveIntensity: number,
): THREE.Material {
  const cloned = mat.clone();
  if (cloned instanceof THREE.MeshStandardMaterial || cloned instanceof THREE.MeshPhysicalMaterial) {
    if (tint) {
      cloned.color.lerp(tint, 0.35);
    }
    if (emissive) {
      cloned.emissive.copy(emissive);
      cloned.emissiveIntensity = emissiveIntensity;
    }
  } else if (tint && 'color' in cloned && cloned.color instanceof THREE.Color) {
    cloned.color.lerp(tint, 0.35);
  }
  return cloned;
}

/**
 * Asynchronously loads a CC0 `.glb` model from `/models/`, grounds and centers
 * its bounding box at local origin, applies optional scale/tint/shadows, and mounts
 * it under `parent`. Leaves procedural fallback intact if loading fails.
 */
export function mountModel(
  parent: THREE.Object3D,
  modelName: string,
  opts: MountModelOptions = {},
): void {
  void loadCachedTemplate(modelName).then((template) => {
    if (!template || opts.isDisposed?.()) return;

    const instance = template.clone(true);
    instance.updateMatrixWorld(true);

    const rawBox = new THREE.Box3().setFromObject(instance);
    const rawSize = new THREE.Vector3();
    const rawCenter = new THREE.Vector3();
    rawBox.getSize(rawSize);
    rawBox.getCenter(rawCenter);

    // Center X/Z at 0 and ground min.y at 0 before uniform scaling
    instance.position.x -= rawCenter.x;
    instance.position.z -= rawCenter.z;
    instance.position.y -= rawBox.min.y;

    const pivot = new THREE.Group();
    pivot.add(instance);

    let finalScale = opts.scale ?? 1;
    if (typeof opts.targetHeight === 'number' && rawSize.y > 0.001) {
      finalScale = opts.targetHeight / rawSize.y;
    }
    pivot.scale.setScalar(finalScale);

    if (opts.position) {
      pivot.position.set(opts.position[0], opts.position[1], opts.position[2]);
    }
    if (typeof opts.rotationY === 'number') {
      pivot.rotation.y = opts.rotationY;
    }

    const tint = opts.tintColor ? new THREE.Color(opts.tintColor) : null;
    const emissive = opts.emissiveColor ? new THREE.Color(opts.emissiveColor) : null;
    const emissiveIntensity = opts.emissiveIntensity ?? 0.25;
    const castShadow = opts.castShadow ?? false;
    const receiveShadow = opts.receiveShadow ?? true;

    pivot.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      obj.userData.isCachedGlb = true;
      obj.castShadow = castShadow;
      obj.receiveShadow = receiveShadow;

      if (tint || emissive) {
        if (Array.isArray(obj.material)) {
          obj.material = obj.material.map((m) =>
            cloneMaterialWithOverrides(m, tint, emissive, emissiveIntensity),
          );
        } else if (obj.material) {
          obj.material = cloneMaterialWithOverrides(obj.material, tint, emissive, emissiveIntensity);
        }
        obj.userData.hasClonedMat = true;
      }

      if (opts.clickTargets) {
        opts.clickTargets.push(obj);
      }
    });

    parent.add(pivot);

    if (opts.hideFallback) {
      opts.hideFallback.visible = false;
    }
  });
}
