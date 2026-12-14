"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import {
  WORLD,
  buildingAt,
  placeName,
  departmentAt,
  findPath,
  spaceAt,
  isBlocked,
  moveWithCollision,
  nearestWalkable,
  pathLength,
  pickInteractable,
} from "@/domain/world";
import { input } from "@/lib/input";
import { navGrid, route } from "@/state/nav";
import { pickPerson, personTarget } from "@/state/workforce";
import { EYE_HEIGHT, PLAYER_RADIUS, birdView, player } from "@/state/player";
import { useSettings } from "@/state/settings-store";
import { useWorld, type CameraMode } from "@/state/world-store";
import { openInteractable } from "@/ui/actions";
import { sceneRefs } from "./scene-refs";

const GRAVITY = 22;
const JUMP_SPEED = 6.5;
const SPRINT_MULT = 1.9;
const LOOK_SPEED = 0.0022;
const BIRD_MIN = 14;
const BIRD_MAX = 130;
const TP_MIN = 1.6;
const TP_MAX = 12;
const SHOULDER = 1.55;
const SHOULDER_OFFSET = 0.42; // over-the-shoulder: camera sits slightly to the right
const ACCEL = 9; // how quickly the character reaches walking speed
const DECEL = 11; // how quickly it stops
const AUTO_RUN_DISTANCE = 14; // click-to-move routes longer than this are jogged

const tmpTarget = new THREE.Vector3();
const tmpCam = new THREE.Vector3();
const tmpDir = new THREE.Vector3();
const tmpBack = new THREE.Vector3();
const raycaster = new THREE.Raycaster();

function wrapAngle(a: number) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function angleDamp(
  current: number,
  target: number,
  lambda: number,
  dt: number,
) {
  return current + wrapAngle(target - current) * (1 - Math.exp(-lambda * dt));
}

function forward3(yaw: number, pitch: number, out: THREE.Vector3) {
  return out.set(
    -Math.sin(yaw) * Math.cos(pitch),
    Math.sin(pitch),
    -Math.cos(yaw) * Math.cos(pitch),
  );
}

/**
 * Owns movement, click-to-move navigation, collision, camera modes and interaction
 * targeting. Reads input every frame, writes the result into `player`, and pushes only
 * meaningful changes (department entered, target changed) into the store.
 */
export function PlayerController() {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const lookAt = useRef(new THREE.Vector3(0, 1.5, -5));
  const lastMode = useRef<CameraMode>(useWorld.getState().cameraMode);
  const transition = useRef(1); // 0 → 1 after a camera mode change
  const lastTeleport = useRef(0);
  const lastNav = useRef(0);
  const arrival = useRef<{ yaw?: number; interactId?: string } | null>(null);
  const faceYaw = useRef<number | null>(null);
  const stuckTime = useRef(0);
  const routeRun = useRef(false);
  const bob = useRef(0);
  const tpDistance = useRef(useSettings.getState().cameraDistance);
  const jumpHeld = useRef(false);

  useEffect(
    () => useSettings.subscribe((s) => (tpDistance.current = s.cameraDistance)),
    [],
  );

  // When entering bird's-eye, show the whole building.
  useEffect(
    () =>
      useWorld.subscribe((s, prev) => {
        if (s.cameraMode === "bird" && prev.cameraMode !== "bird") {
          // Open on the building the character is in (or the whole campus when outside).
          const b =
            buildingAt(WORLD.layout, player.x, player.z)?.bounds ??
            WORLD.layout.bounds;
          birdView.x = (b.minX + b.maxX) / 2;
          birdView.z = (b.minZ + b.maxZ) / 2;
          birdView.height = Math.min(
            110,
            Math.max(45, (b.maxX - b.minX) * 0.75),
          );
        }
      }),
    [],
  );

  // Build the navigation grid up-front so the first click is instant.
  useEffect(() => {
    const id = setTimeout(() => navGrid(), 50);
    return () => clearTimeout(id);
  }, []);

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

    // ---- Teleports (tests and fallbacks) --------------------------------
    const tp = world.teleport;
    if (tp && tp.seq !== lastTeleport.current) {
      lastTeleport.current = tp.seq;
      Object.assign(player, {
        x: tp.x,
        z: tp.z,
        y: 0,
        vy: 0,
        vx: 0,
        vz: 0,
        yaw: tp.yaw,
        yawTarget: tp.yaw,
        bodyYaw: tp.yaw,
        pitch: -0.25,
        pitchTarget: -0.25,
      });
      route.active = false;
      transition.current = 0;
    }

    // ---- Click-to-move: plan a route for a new goal --------------------
    const goal = world.navGoal;
    if (goal && goal.seq !== lastNav.current) {
      lastNav.current = goal.seq;
      const path = findPath(navGrid(), player, goal);
      if (path) {
        route.points = path;
        route.index = 0;
        route.goal = path[path.length - 1];
        route.active = true;
        routeRun.current = pathLength(player, path) > AUTO_RUN_DISTANCE;
        arrival.current = { yaw: goal.yaw, interactId: goal.interactId };
        faceYaw.current = null;
        stuckTime.current = 0;
      } else {
        route.active = false;
        world.showToast("Can't get there");
        world.cancelNav();
      }
    }
    if (!goal && route.active) route.active = false;

    // ---- Look ----------------------------------------------------------
    const { dx, dy } = input.takeMouse();
    const wheel = input.takeWheel();
    const sens = LOOK_SPEED * settings.mouseSensitivity;
    if (mode !== "bird") {
      player.yawTarget -= dx * sens;
      const [minP, maxP] = mode === "first" ? [-1.45, 1.45] : [-1.1, 0.35];
      player.pitchTarget = THREE.MathUtils.clamp(
        player.pitchTarget + dy * sens * (settings.invertY ? 1 : -1),
        minP,
        maxP,
      );
      if (dx !== 0 || dy !== 0) faceYaw.current = null;
    }
    if (mode === "third" && wheel !== 0) {
      tpDistance.current = THREE.MathUtils.clamp(
        tpDistance.current * (1 + wheel * 0.001),
        TP_MIN,
        TP_MAX,
      );
    }

    // ---- Movement intent -----------------------------------------------
    const manual = uiOpen ? { f: 0, r: 0 } : input.moveAxes();
    const hasManual = manual.f !== 0 || manual.r !== 0;
    if (hasManual && route.active && mode !== "bird") {
      route.active = false; // the keyboard always overrides click-to-move
      world.cancelNav();
    }

    let wantX = 0;
    let wantZ = 0;
    let navigating = false;
    if (mode === "bird") {
      // WASD pans the map; a click-to-move route still walks the character.
      const panSpeed = birdView.height * 0.9;
      birdView.x += manual.r * panSpeed * dt;
      birdView.z -= manual.f * panSpeed * dt;
      const b = WORLD.layout.bounds;
      birdView.x = THREE.MathUtils.clamp(birdView.x, b.minX, b.maxX);
      birdView.z = THREE.MathUtils.clamp(birdView.z, b.minZ, b.maxZ);
      if (wheel !== 0)
        birdView.height = THREE.MathUtils.clamp(
          birdView.height * (1 + wheel * 0.001),
          BIRD_MIN,
          BIRD_MAX,
        );
    }

    const shift =
      !uiOpen && (input.isDown("ShiftLeft") || input.isDown("ShiftRight"));
    if (route.active) {
      navigating = true;
      let wp = route.points[route.index];
      let dist = Math.hypot(wp.x - player.x, wp.z - player.z);
      if (route.index < route.points.length - 1 && dist < 0.35) {
        route.index++;
        wp = route.points[route.index];
        dist = Math.hypot(wp.x - player.x, wp.z - player.z);
      }
      const isLast = route.index === route.points.length - 1;
      if (isLast && dist < 0.1) {
        // Arrived.
        route.active = false;
        navigating = false;
        const a = arrival.current;
        world.cancelNav();
        if (a?.yaw !== undefined) faceYaw.current = a.yaw;
        if (a?.interactId) openInteractable(a.interactId);
      } else {
        player.sprinting = shift || routeRun.current;
        let speed = settings.moveSpeed * (player.sprinting ? SPRINT_MULT : 1);
        if (isLast) speed = Math.min(speed, Math.max(0.7, dist * 2.4)); // ease into the stop
        wantX = ((wp.x - player.x) / dist) * speed;
        wantZ = ((wp.z - player.z) / dist) * speed;
      }
    } else if (mode !== "bird" && hasManual) {
      player.sprinting = shift;
      const speed = settings.moveSpeed * (shift ? SPRINT_MULT : 1);
      const len = Math.hypot(manual.f, manual.r) || 1;
      const yaw = player.yawTarget;
      const fx = -Math.sin(yaw);
      const fz = -Math.cos(yaw);
      const rx = Math.cos(yaw);
      const rz = -Math.sin(yaw);
      wantX = ((fx * manual.f + rx * manual.r) / len) * speed;
      wantZ = ((fz * manual.f + rz * manual.r) / len) * speed;
    } else {
      player.sprinting = false;
    }

    // Smooth acceleration / deceleration.
    const accelerating =
      Math.hypot(wantX, wantZ) > Math.hypot(player.vx, player.vz);
    const k = 1 - Math.exp(-(accelerating ? ACCEL : DECEL) * dt);
    player.vx += (wantX - player.vx) * k;
    player.vz += (wantZ - player.vz) * k;
    if (wantX === 0 && wantZ === 0 && Math.hypot(player.vx, player.vz) < 0.03) {
      player.vx = 0;
      player.vz = 0;
    }

    const before = { x: player.x, z: player.z };
    const next = moveWithCollision(
      before,
      { x: player.vx * dt, z: player.vz * dt },
      PLAYER_RADIUS,
      WORLD.colliders,
    );
    player.x = next.x;
    player.z = next.z;
    player.speed =
      Math.hypot(next.x - before.x, next.z - before.z) / Math.max(dt, 1e-4);

    // A route that stops making progress (e.g. blocked) is abandoned.
    if (navigating && route.active) {
      stuckTime.current = player.speed < 0.15 ? stuckTime.current + dt : 0;
      if (stuckTime.current > 1.5) {
        route.active = false;
        world.cancelNav();
      }
    }

    // Facing: the body turns towards where it is going; the view follows during click-to-move.
    const moving = Math.hypot(player.vx, player.vz) > 0.2;
    const moveYaw = Math.atan2(-player.vx, -player.vz);
    if (moving && (mode !== "first" || navigating)) {
      player.bodyYaw = angleDamp(player.bodyYaw, moveYaw, 10, dt);
      if (navigating && mode === "first")
        player.yawTarget = angleDamp(player.yawTarget, moveYaw, 5, dt);
    } else if (faceYaw.current !== null) {
      player.bodyYaw = angleDamp(player.bodyYaw, faceYaw.current, 8, dt);
      if (mode === "first")
        player.yawTarget = angleDamp(player.yawTarget, faceYaw.current, 8, dt);
      if (Math.abs(wrapAngle(player.bodyYaw - faceYaw.current)) < 0.01)
        faceYaw.current = null;
    } else if (mode === "first") {
      player.bodyYaw = player.yaw;
    }

    // Fluid look: rendered yaw/pitch ease towards the mouse targets.
    const lookK = 1 - Math.exp(-28 * dt);
    player.yaw += wrapAngle(player.yawTarget - player.yaw) * lookK;
    player.pitch += (player.pitchTarget - player.pitch) * lookK;

    // Jumping
    const jump = !uiOpen && mode !== "bird" && input.isDown("Space");
    if (jump && !jumpHeld.current && player.grounded) {
      player.vy = JUMP_SPEED;
      player.grounded = false;
    }
    jumpHeld.current = jump;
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
      // Gentle head bob while walking.
      bob.current += dt * player.speed * 2.1;
      const bobAmt = player.grounded ? Math.min(player.speed / 3.5, 1.6) : 0;
      const bobY = Math.sin(bob.current * 2) * 0.028 * bobAmt;
      const bobX = Math.cos(bob.current) * 0.018 * bobAmt;
      desiredCam.set(
        player.x + Math.cos(player.yaw) * bobX,
        player.y + EYE_HEIGHT + bobY,
        player.z - Math.sin(player.yaw) * bobX,
      );
      desiredLook
        .copy(desiredCam)
        .add(forward3(player.yaw, player.pitch, tmpDir));
    } else if (mode === "third") {
      const rx = Math.cos(player.yaw);
      const rz = -Math.sin(player.yaw);
      desiredLook.set(
        player.x + rx * SHOULDER_OFFSET,
        player.y + SHOULDER,
        player.z + rz * SHOULDER_OFFSET,
      );
      forward3(player.yaw, player.pitch, tmpDir);
      let dist = tpDistance.current;
      tmpBack.copy(tmpDir).negate();
      raycaster.set(desiredLook, tmpBack);
      raycaster.far = dist;
      const hit = raycaster.intersectObjects(sceneRefs.walls, false)[0];
      if (hit) dist = Math.max(0.6, hit.distance - 0.25);
      // Keep the camera in the same space as the character so it never looks
      // through an open doorway from inside another room.
      const zone = spaceAt(WORLD.layout, player.x, player.z);
      for (let d = 0.3; d < dist; d += 0.15) {
        const px = desiredLook.x - tmpDir.x * d;
        const pz = desiredLook.z - tmpDir.z * d;
        if (spaceAt(WORLD.layout, px, pz) !== zone) {
          dist = Math.max(0.6, d - 0.3);
          break;
        }
      }
      desiredCam.copy(desiredLook).addScaledVector(tmpDir, -dist);
    } else {
      desiredLook.set(birdView.x, 0, birdView.z);
      desiredCam.set(
        birdView.x,
        birdView.height,
        birdView.z + birdView.height * 0.38,
      );
    }

    const transitioning = transition.current < 1;
    const smoothing = transitioning
      ? 0.86
      : mode === "first"
        ? 0
        : settings.cameraSmoothing;
    const alpha = smoothing <= 0 ? 1 : 1 - Math.pow(smoothing, dt * 60);
    camera.position.lerp(desiredCam, alpha);
    lookAt.current.lerp(desiredLook, alpha);
    camera.lookAt(lookAt.current);

    // ---- World state → store (only on change) --------------------------
    const dept = departmentAt(WORLD.layout, player.x, player.z);
    const deptId = dept?.id ?? null;
    if (deptId !== world.currentDepartmentId)
      world.setCurrentDepartment(deptId);
    const place = placeName(WORLD.layout, player.x, player.z);
    if (place !== world.currentPlace) {
      world.setCurrentPlace(place);
      world.showToast(
        dept || place !== "Main corridor" ? `Entering ${place}` : place,
      );
    }

    let targetId: string | null = null;
    if (mode !== "bird" && !uiOpen) {
      const fy = mode === "first" ? player.yaw : player.bodyYaw;
      const facing = { x: -Math.sin(fy), z: -Math.cos(fy) };
      targetId = pickInteractable(WORLD.interactables, player, facing)?.id ?? null;
      if (!targetId) {
        const k = pickPerson(player, facing);
        if (k) targetId = personTarget(k);
      }
    }
    if (targetId !== world.targetId) world.setTarget(targetId);
  });

  return null;
}

/** Nearest place the character can stand for a clicked floor point, or null. */
export function standPointFor(x: number, z: number) {
  const b = WORLD.layout.bounds;
  if (x <= b.minX || x >= b.maxX || z <= b.minZ || z >= b.maxZ) return null;
  if (!isBlocked({ x, z }, PLAYER_RADIUS, WORLD.colliders)) return { x, z };
  return nearestWalkable(navGrid(), { x, z }, 2);
}
