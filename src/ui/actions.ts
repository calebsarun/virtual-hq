"use client";

import { WORLD, approachPoint, findWorkstation, sideNormal } from "@/domain/world";
import { useWorld } from "@/state/world-store";
import { isPersonTarget, npcPos, personKeyOf, personTarget } from "@/state/workforce";
import { birdView } from "@/state/player";
import { useFiber } from "@/state/fiber-store";

/** Converts a floor direction into the yaw that faces it (0 = north). */
export function yawFacing(dx: number, dz: number) {
  return Math.atan2(-dx, -dz);
}

export function releasePointer() {
  if (typeof document !== "undefined" && document.pointerLockElement) document.exitPointerLock();
}

/** Opens the right interface for a workstation, console or command console. */
export function openInteractable(id: string) {
  if (isPersonTarget(id)) {
    releasePointer();
    const s = useWorld.getState();
    s.bumpInteract();
    s.openPanel({ type: "person", key: personKeyOf(id) });
    return;
  }
  const found = findWorkstation(WORLD.layout, id);
  if (!found) return;
  const s = useWorld.getState();
  releasePointer();
  s.bumpInteract();
  if (found.ws.dataRef?.startsWith("fiber:")) s.openPanel({ type: "fiber", ref: found.ws.dataRef, wsId: id });
  else if (found.ws.kind === "command-console") s.openPanel({ type: "command-center" });
  else if (found.ws.kind === "department-console") s.openPanel({ type: "department", id: found.dept.id });
  else s.openPanel({ type: "workstation", id });
}

/** Walks the character to a workstation and has it face the desk. */
export function travelToWorkstation(id: string, opts: { interact?: boolean } = {}) {
  const found = findWorkstation(WORLD.layout, id);
  if (!found) return;
  const a = approachPoint(found.dept, found.ws);
  const s = useWorld.getState();
  s.closePanel();
  s.navigateTo(a.x, a.z, { yaw: a.yaw, interactId: opts.interact ? id : undefined });
}

/**
 * Clicking an object in the world: if the character is already standing at it, use it;
 * otherwise walk over first and use it on arrival.
 */
export function walkToInteract(id: string) {
  const s = useWorld.getState();
  if (s.targetId === id) {
    openInteractable(id);
    return;
  }
  travelToWorkstation(id, { interact: true });
}

/** Walks the character just inside a department's main door, facing into the room. */
export function travelToDepartment(id: string) {
  const dept = WORLD.layout.departments.find((d) => d.id === id);
  const door = WORLD.doors.find((d) => d.departmentId === id);
  if (!dept || !door) return;
  const n = sideNormal(door.side);
  const s = useWorld.getState();
  s.closePanel();
  s.navigateTo(door.cx - n.x * 2.2, door.cz - n.z * 2.2, { yaw: yawFacing(-n.x, -n.z) });
}

export function travelToSpawn() {
  const { spawn } = WORLD.layout;
  const s = useWorld.getState();
  s.closePanel();
  s.navigateTo(spawn.x, spawn.z, { yaw: spawn.yaw });
}

/** Walks up to a person's character (wherever their ambient movement has them) and opens their profile. */
export function walkToPerson(key: string) {
  const p = npcPos.get(key) ?? useFiber.getState().rosterByKey.get(key)?.home;
  if (!p) return;
  const s = useWorld.getState();
  if (s.targetId === personTarget(key)) {
    openInteractable(personTarget(key));
    return;
  }
  s.closePanel();
  if (s.cameraMode === "bird") s.setCameraMode("third");
  // Stand a little in front of them (towards the main aisle), facing them.
  const dz = p.z < -3 ? 1.3 : -1.3;
  s.navigateTo(p.x, p.z + dz, { yaw: yawFacing(0, -dz), interactId: personTarget(key) });
}

/** "Locate": flies the map camera to the person's character and marks it with a beacon. */
export function locatePerson(key: string) {
  const p = npcPos.get(key) ?? useFiber.getState().rosterByKey.get(key)?.home;
  if (!p) return;
  releasePointer();
  const s = useWorld.getState();
  s.closePanel();
  s.setCameraMode("bird"); // (centres on the building first; we then move to the person)
  birdView.x = p.x;
  birdView.z = p.z;
  birdView.height = 24;
  useFiber.getState().locate(key);
}
