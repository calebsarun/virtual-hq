/**
 * World definition types.
 *
 * The 3D headquarters is generated entirely from this data. Rooms, doors and
 * workstations are never hard-coded into scene components, so departments can
 * later be loaded from the database (Phase 2) and edited by the administrator
 * (Phase 6) without changing rendering code.
 *
 * Coordinate system: metres. +X is east, +Z is south, +Y is up. The floor is y = 0.
 */

export type Side = "north" | "south" | "east" | "west";

/** Axis-aligned rectangle on the floor plane. */
export interface Rect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface Door {
  side: Side;
  /** Offset of the door centre from the centre of that wall, in metres. */
  offset: number;
  width: number;
}

export type DepartmentStatus = "operational" | "planned";

export type WorkstationKind =
  | "desk" // standard single workstation
  | "command-console" // the executive main console
  | "department-console" // entry console for a department
  | "data-console"; // a station that shows one live business data view (see `dataRef`)

export interface WorkstationDef {
  id: string;
  label: string;
  /** What the person (later: the AI agent) at this station is responsible for. */
  role: string;
  kind: WorkstationKind;
  /** Position relative to the room centre. */
  x: number;
  z: number;
  /** Rotation around Y in radians. 0 = the user faces -Z (north) when using it. */
  rotation: number;
  /**
   * Which live data this station shows, e.g. "fiber:sales", "fiber:stage:applied",
   * "fiber:recruiter:0" (the top recruiter), "fiber:payouts".
   */
  dataRef?: string;
}

export interface DepartmentDef {
  id: string;
  name: string;
  shortName: string;
  status: DepartmentStatus;
  /** Business this department belongs to (multi-business support starts here). */
  businessId: string;
  description: string;
  /** Accent colour used for floor inlays, labels and map markers. */
  accent: string;
  rect: Rect;
  doors: Door[];
  workstations: WorkstationDef[];
  /** Building this department is in. */
  buildingId: string;
  /** false = an open zone marked on the floor (e.g. a warehouse area) with no walls. Default true. */
  walls?: boolean;
}

export type BuildingStyle = "office" | "warehouse";

/** A building on the campus. Each business can have its own building. */
export interface BuildingDef {
  id: string;
  name: string;
  businessId: string;
  style: BuildingStyle;
  /** Footprint (outer walls). */
  bounds: Rect;
  /** Height of the outer walls. */
  wallHeight: number;
  /** Entrances in the outer walls. */
  doors: Door[];
}

export interface BusinessDef {
  id: string;
  name: string;
}

export interface WorldLayout {
  id: string;
  name: string;
  /** The whole campus (ground area). Every building lies inside it. */
  bounds: Rect;
  /** Height of interior room walls. */
  wallHeight: number;
  buildings: BuildingDef[];
  spawn: { x: number; z: number; yaw: number };
  businesses: BusinessDef[];
  departments: DepartmentDef[];
}

export type WallMaterial = "glass" | "solid" | "exterior";

export interface WallSegment {
  id: string;
  /** Box centre and size (y centre is height / 2). */
  cx: number;
  cz: number;
  sx: number;
  sz: number;
  height: number;
  material: WallMaterial;
  departmentId?: string;
  buildingId?: string;
}

export interface DoorPlacement {
  id: string;
  /** Department the door leads into, or the building id for an entrance. */
  departmentId: string;
  /** Set for building entrances. */
  buildingId?: string;
  cx: number;
  cz: number;
  width: number;
  /** "x" if the door spans along the X axis (north/south wall), else "z". */
  axis: "x" | "z";
  /** Wall side of the room the door is on; the corridor is on the outside of it. */
  side: Side;
}

/** A 2D axis-aligned collider on the floor plane. */
export interface Collider extends Rect {
  id: string;
}
