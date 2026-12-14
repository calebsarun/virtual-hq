import type * as THREE from "three";

/** Scene objects that systems (camera collision, picking) need direct access to. */
export const sceneRefs = {
  walls: [] as THREE.Object3D[],
  gl: null as THREE.WebGLRenderer | null,
  scene: null as THREE.Scene | null,
};
