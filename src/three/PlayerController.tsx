"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { WORLD, departmentAt, isBlocked, moveWithCollision, pickInteractable } from "@/domain/world";
import { input } from "@/lib/input";
import { EYE_HEIGHT, PLAYER_RADIUS, birdView, player } from "@/state/player";
import { useSettings } from "@/state/settings-store";
import { useWorld, type CameraMode } from "@/state/world-store";
import { sceneRefs } from "./scene-refs";

const GRAVITY = 22;
const JUMP_SPEED = 6.5;
const SPRINT_MULT = 1.9;
const LOOK_SPEED = 0.0022;
const BIRD_MIN = 14;
const BIRD_MAX = 90;
const TP_MIN = 1.6;
const TP_MAX = 12;
const SHOULDER = 1.5;

const tmpTarget = new THREE.Vector3();
const tmpCam = new THREE.Vector3();
const tmpDir = new THREE.Vector3();
const raycaster = new THREE.Raycaster();

function angleDamp(current: number, target: number, lambda: number, dt: number) {
  let d = target - current;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return current + d * (1 - Math.exp(-lambda * dt));
}

function forward3(yaw: number, pitch: number, out: THREE.Vector3) {
  return out.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
}

/**
 * Owns movement, collision, camera modes and interaction targeting.
 * Reads input every frame, writes the result into `player`, and pushes only
 * meaningful changes (department entered, target changed) into the store.
 */
export function PlayerController() {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const lookAt = useRef(new THREE.Vector3(0, 1.5, -5));
  const lastMode = useRef<CameraMode>(useWorld.getState().cameraMode);
  const transition = useRef(1); // 0 → 1 after a camera mode change
  const lastTeleport = useRef(0);
  const tpDistance = useRef(useSettings.getState().cameraDistance);
  const jumpHeld = useRef(false);

  // Keep third-person distance in sync with the settings slider.
  useEffect(() => useSettings.subscribe((s) => (tpDistance.current = s.cameraDistance)), []);

  // When entering bird's-eye, show the whole building.
  useEffect(
    () =>
      useWorld.subscribe((s, prev) => {
        if (s.cameraMode === "bird" && prev.cameraMode !== "bird") {
          // Open on the whole headquarters.
          const b = WORLD.layout.bounds;
          birdView.x = (b.minX + b.maxX) / 2;
          birdView.z = (b.minZ + b.maxZ) / 2;
          birdView.height = 60;
        }
      }),
    [],
  );

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const settings = useSettings.getState();
    const world = useWorld.getState();
    const mode = world.cameraMode;
    const uiOpen = world.panel !== null;

    if (mode !== lastMode.current) {
      lastMode.current = mode;
      transition.current = 0;
    }
    transition.current = Math.min(1, transition.current + dt / 0.8);

    // Teleport requests (travel buttons, click-to-travel).
    const tp = world.teleport;
    if (tp && tp.seq !== lastTeleport.current) {
      lastTeleport.current = tp.seq;
      player.x = tp.x;
      player.z = tp.z;
      player.y = 0;
      player.vy = 0;
      player.yaw = tp.yaw;
      player.bodyYaw = tp.yaw;
      player.pitch = -0.25;
      transition.current = 0;
    }

    // ---- Look ----------------------------------------------------------
    const { dx, dy } = input.takeMouse();
    const wheel = input.takeWheel();
    const sens = LOOK_SPEED * settings.mouseSensitivity;
    if (mode !== "bird") {
      player.yaw -= dx * sens;
      const pitchDelta = dy * sens * (settings.invertY ? 1 : -1);
      const [minP, maxP] = mode === "first" ? [-1.45, 1.45] : [-1.1, 0.35];
      player.pitch = THREE.MathUtils.clamp(player.pitch + pitchDelta, minP, maxP);
    }
    if (mode === "third" && wheel !== 0) {
      tpDistance.current = THREE.MathUtils.clamp(tpDistance.current * (1 + wheel * 0.001), TP_MIN, TP_MAX);
    }

    // ---- Movement ------------------------------------------------------
    const { f, r } = uiOpen ? { f: 0, r: 0 } : input.moveAxes();
    if (mode === "bird") {
      // WASD pans the map; the character stays where it is.
      const panSpeed = birdView.height * 0.9;
      birdView.x += r * panSpeed * dt;
      birdView.z -= f * panSpeed * dt;
      const b = WORLD.layout.bounds;
      birdView.x = THREE.MathUtils.clamp(birdView.x, b.minX, b.maxX);
      birdView.z = THREE.MathUtils.clamp(birdView.z, b.minZ, b.maxZ);
      if (wheel !== 0) birdView.height = THREE.MathUtils.clamp(birdView.height * (1 + wheel * 0.001), BIRD_MIN, BIRD_MAX);
      player.speed = 0;
    } else {
      player.sprinting = !uiOpen && (input.isDown("ShiftLeft") || input.isDown("ShiftRight"));
      const speed = settings.moveSpeed * (player.sprinting ? SPRINT_MULT : 1);
      const len = Math.hypot(f, r) || 1;
      const fx = -Math.sin(player.yaw);
      const fz = -Math.cos(player.yaw);
      const rx = Math.cos(player.yaw);
      const rz = -Math.sin(player.yaw);
      const mx = ((fx * f + rx * r) / len) * speed;
      const mz = ((fz * f + rz * r) / len) * speed;
      const before = { x: player.x, z: player.z };
      const next = moveWithCollision(before, { x: mx * dt, z: mz * dt }, PLAYER_RADIUS, WORLD.colliders);
      player.x = next.x;
      player.z = next.z;
      player.speed = Math.hypot(next.x - before.x, next.z - before.z) / Math.max(dt, 1e-4);

      if (f !== 0 || r !== 0) {
        if (mode === "third") player.bodyYaw = angleDamp(player.bodyYaw, Math.atan2(-mx, -mz), 12, dt);
      }
      if (mode === "first") player.bodyYaw = player.yaw;

      // Jumping
      const jump = !uiOpen && input.isDown("Space");
      if (jump && !jumpHeld.current && player.grounded) {
        player.vy = JUMP_SPEED;
        player.grounded = false;
      }
      jumpHeld.current = jump;
    }
    if (!player.grounded || player.vy !== 0) {
      player.vy -= GRAVITY * dt;
      player.y += player.vy * dt;
      if (player.y <= 0) {
        player.y = 0;
        player.vy = 0;
        player.grounded = true;
      }
    }

    // ---- Camera --------------------------------------------------------
    if (camera.fov !== settings.fov) {
      camera.fov = settings.fov;
      camera.updateProjectionMatrix();
    }

    const desiredLook = tmpTarget;
    const desiredCam = tmpCam;
    if (mode === "first") {
      desiredCam.set(player.x, player.y + EYE_HEIGHT, player.z);
      desiredLook.copy(desiredCam).add(forward3(player.yaw, player.pitch, tmpDir));
    } else if (mode === "third") {
      desiredLook.set(player.x, player.y + SHOULDER, player.z);
      forward3(player.yaw, player.pitch, tmpDir);
      let dist = tpDistance.current;
      // Pull the camera in when a wall is between it and the character.
      raycaster.set(desiredLook, tmpDir.clone().negate());
      raycaster.far = dist;
      const hit = raycaster.intersectObjects(sceneRefs.walls, false)[0];
      if (hit) dist = Math.max(0.6, hit.distance - 0.25);
      // Keep the camera in the same space as the character, so it never looks
      // through an open doorway from inside another room.
      const zone = departmentAt(WORLD.layout, player.x, player.z)?.id ?? null;
      for (let d = 0.3; d < dist; d += 0.15) {
        const px = desiredLook.x - tmpDir.x * d;
        const pz = desiredLook.z - tmpDir.z * d;
        if ((departmentAt(WORLD.layout, px, pz)?.id ?? null) !== zone) {
          dist = Math.max(0.6, d - 0.3);
          break;
        }
      }
      desiredCam.copy(desiredLook).addScaledVector(tmpDir, -dist);
    } else {
      desiredLook.set(birdView.x, 0, birdView.z);
      desiredCam.set(birdView.x, birdView.height, birdView.z + birdView.height * 0.38);
    }

    // Smoothing: always ease during a mode transition; afterwards use the user's setting.
    const transitioning = transition.current < 1;
    const smoothing = transitioning ? 0.86 : mode === "first" ? 0 : settings.cameraSmoothing;
    const alpha = smoothing <= 0 ? 1 : 1 - Math.pow(smoothing, dt * 60);
    camera.position.lerp(desiredCam, alpha);
    lookAt.current.lerp(desiredLook, alpha);
    camera.lookAt(lookAt.current);

    // ---- World state → store (only on change) --------------------------
    const dept = departmentAt(WORLD.layout, player.x, player.z);
    const deptId = dept?.id ?? null;
    if (deptId !== world.currentDepartmentId) {
      world.setCurrentDepartment(deptId);
      world.showToast(dept ? `Entering ${dept.name}` : "Main corridor");
    }

    let targetId: string | null = null;
    if (mode !== "bird" && !uiOpen) {
      const facing =
        mode === "first" ? { x: -Math.sin(player.yaw), z: -Math.cos(player.yaw) } : { x: -Math.sin(player.bodyYaw), z: -Math.cos(player.bodyYaw) };
      targetId = pickInteractable(WORLD.interactables, player, facing)?.id ?? null;
    }
    if (targetId !== world.targetId) world.setTarget(targetId);
  });

  return null;
}

/** Click-to-travel target validation for bird's-eye mode. */
export function canStandAt(x: number, z: number) {
  const b = WORLD.layout.bounds;
  if (x <= b.minX || x >= b.maxX || z <= b.minZ || z >= b.maxZ) return false;
  return !isBlocked({ x, z }, PLAYER_RADIUS, WORLD.colliders);
}
