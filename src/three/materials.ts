import * as THREE from "three";

/**
 * Shared materials. Created once and reused by every room so the GPU sees a
 * handful of materials instead of hundreds (fewer shader programs and state changes).
 */
export const PALETTE = {
  background: "#07070a",
  floor: "#1b1b1f",
  corridorFloor: "#111114",
  roomFloor: "#232327",
  graphite: "#2c2d33",
  charcoal: "#26272c",
  metal: "#3a3b41",
  gold: "#d4b26a",
  warmWhite: "#f2e8d5",
  screen: "#0b0d12",
};

export const materials = {
  floor: new THREE.MeshStandardMaterial({ color: PALETTE.floor, roughness: 0.32, metalness: 0.35 }),
  ground: new THREE.MeshStandardMaterial({ color: "#121214", roughness: 0.95, metalness: 0 }),
  concrete: new THREE.MeshStandardMaterial({ color: "#3a3b3f", roughness: 0.55, metalness: 0.1 }),
  roomFloor: new THREE.MeshStandardMaterial({ color: PALETTE.roomFloor, roughness: 0.85, metalness: 0.05 }),
  solidWall: new THREE.MeshStandardMaterial({ color: PALETTE.graphite, roughness: 0.7, metalness: 0.15 }),
  exteriorWall: new THREE.MeshStandardMaterial({ color: "#1c1c20", roughness: 0.9, metalness: 0.05 }),
  glass: new THREE.MeshStandardMaterial({
    color: "#9fb2c0",
    roughness: 0.05,
    metalness: 0.9,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    side: THREE.DoubleSide,
  }),
  frame: new THREE.MeshStandardMaterial({ color: "#2b2c31", roughness: 0.35, metalness: 0.8 }),
  goldTrim: new THREE.MeshStandardMaterial({ color: PALETTE.gold, emissive: PALETTE.gold, emissiveIntensity: 0.9, roughness: 0.4, metalness: 0.6 }),
  lightBar: new THREE.MeshStandardMaterial({ color: "#fff6e6", emissive: "#ffe9c4", emissiveIntensity: 2.2 }),
  deskTop: new THREE.MeshStandardMaterial({ color: "#2a2a2f", roughness: 0.25, metalness: 0.5 }),
  deskLeg: new THREE.MeshStandardMaterial({ color: "#3d3e44", roughness: 0.3, metalness: 0.9 }),
  chair: new THREE.MeshStandardMaterial({ color: "#232328", roughness: 0.8, metalness: 0.1 }),
  monitorBody: new THREE.MeshStandardMaterial({ color: "#0c0c0e", roughness: 0.4, metalness: 0.6 }),
  screen: new THREE.MeshStandardMaterial({ color: PALETTE.screen, emissive: "#1a2433", emissiveIntensity: 0.9, roughness: 0.85, metalness: 0 }),
  console: new THREE.MeshStandardMaterial({ color: "#151519", roughness: 0.3, metalness: 0.7 }),
  plant: new THREE.MeshStandardMaterial({ color: "#2d3a2a", roughness: 0.9 }),
};

export const geometries = {
  box: new THREE.BoxGeometry(1, 1, 1),
  plane: new THREE.PlaneGeometry(1, 1),
};
