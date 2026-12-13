"use client";

import { WORLD, approachPoint, findWorkstation, sideNormal } from "@/domain/world";
import { useWorld } from "@/state/world-store";

/** Converts a floor direction into the yaw that faces it (0 = north). */
export function yawFacing(dx: number, dz: number) {
  return Math.atan2(-dx, -dz);
}

export function releasePointer() {
  if (typeof document !== "undefined" && document.pointerLockElement) document.exitPointerLock();
}

/** Opens the right interface for a workstation, console or command console. */
export function openInteractable(id: string) {
  const found = findWorkstation(WORLD.layout, id);
  if (!found) return;
  const s = useWorld.getState();
  releasePointer();
  s.bumpInteract();
  if (found.ws.kind === "command-console") s.openPanel({ type: "command-center" });
  else if (found.ws.kind === "department-console") s.openPanel({ type: "department", id: found.dept.id });
  else s.openPanel({ type: "workstation", id });
}

/** Moves the player to stand at a workstation, facing it. */
export function travelToWorkstation(id: string) {
  const found = findWorkstation(WORLD.layout, id);
  if (!found) return;
  const a = approachPoint(found.dept, found.ws);
  const s = useWorld.getState();
  s.requestTeleport(a.x, a.z, a.yaw);
  s.closePanel();
  if (s.cameraMode === "bird") s.setCameraMode("third");
}

/** Moves the player just inside a department's main door, facing into the room. */
export function travelToDepartment(id: string) {
  const dept = WORLD.layout.departments.find((d) => d.id === id);
  const door = WORLD.doors.find((d) => d.departmentId === id);
  if (!dept || !door) return;
  const n = sideNormal(door.side);
  const s = useWorld.getState();
  s.requestTeleport(door.cx - n.x * 2.2, door.cz - n.z * 2.2, yawFacing(-n.x, -n.z));
  s.closePanel();
  if (s.cameraMode === "bird") s.setCameraMode("third");
}

export function travelToSpawn() {
  const { spawn } = WORLD.layout;
  const s = useWorld.getState();
  s.requestTeleport(spawn.x, spawn.z, spawn.yaw);
  s.closePanel();
}
