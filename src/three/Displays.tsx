"use client";

import { Text } from "@react-three/drei";
import type { ReactNode } from "react";
import { WORLD, rectCenter } from "@/domain/world";
import { CONTENT_PIPELINE, RECRUITING_PIPELINE } from "@/domain/pipelines";
import { FONT_REGULAR, FONT_SEMIBOLD } from "./fonts";
import { geometries, materials } from "./materials";

const { layout } = WORLD;

/**
 * Large wall-mounted display. Content is real: it is derived from the world
 * definition today and from live database state once the backend lands.
 */
function WallDisplay({
  x,
  z,
  width,
  height,
  title,
  accent,
  children,
}: {
  x: number;
  z: number;
  width: number;
  height: number;
  title: string;
  accent: string;
  children: ReactNode;
}) {
  return (
    <group position={[x, 2.15, z]}>
      <mesh geometry={geometries.box} material={materials.monitorBody} scale={[width + 0.16, height + 0.16, 0.08]} />
      <mesh geometry={geometries.plane} material={materials.screen} position={[0, 0, 0.045]} scale={[width, height, 1]} />
      <group position={[-width / 2 + 0.35, height / 2 - 0.35, 0.05]}>
        <Text font={FONT_SEMIBOLD} fontSize={0.22} letterSpacing={0.2} color={accent} anchorX="left" anchorY="top">
          {title}
        </Text>
        <mesh geometry={geometries.box} position={[(width - 0.7) / 2, -0.38, 0]} scale={[width - 0.7, 0.008, 0.001]}>
          <meshBasicMaterial color={accent} transparent opacity={0.5} />
        </mesh>
        <group position={[0, -0.55, 0]}>{children}</group>
      </group>
    </group>
  );
}

function ExecutiveDisplay() {
  const exec = layout.departments.find((d) => d.id === "executive")!;
  const c = rectCenter(exec.rect);
  const operational = layout.departments.filter((d) => d.status === "operational");
  const planned = layout.departments.filter((d) => d.status === "planned");
  const stations = layout.departments.reduce((n, d) => n + d.workstations.filter((w) => w.kind === "desk").length, 0);
  return (
    <WallDisplay x={c.x} z={exec.rect.minZ + 0.2} width={13} height={3.2} title="HEADQUARTERS STATUS" accent={exec.accent}>
      {[
        ["Businesses", String(layout.businesses.length)],
        ["Operational departments", String(operational.length)],
        ["Planned departments", String(planned.length)],
        ["Workstations", String(stations)],
        ["AI agents assigned", "0"],
      ].map(([k, v], i) => (
        <group key={k} position={[0, -i * 0.42, 0]}>
          <Text font={FONT_REGULAR} fontSize={0.2} color="#b9b4aa" anchorX="left" anchorY="top">
            {k}
          </Text>
          <Text font={FONT_SEMIBOLD} position={[4.6, 0, 0]} fontSize={0.22} color="#f4efe4" anchorX="right" anchorY="top">
            {v}
          </Text>
        </group>
      ))}
      <group position={[6, 0, 0]}>
        {operational.map((d, i) => (
          <group key={d.id} position={[0, -i * 0.42, 0]}>
            <mesh position={[0.06, -0.1, 0]} geometry={geometries.box} scale={[0.1, 0.1, 0.001]}>
              <meshBasicMaterial color={d.accent} />
            </mesh>
            <Text font={FONT_REGULAR} position={[0.28, 0, 0]} fontSize={0.2} color="#e8e2d6" anchorX="left" anchorY="top">
              {`${d.name}  ·  ${d.workstations.length} stations`}
            </Text>
          </group>
        ))}
        <Text font={FONT_REGULAR} position={[0, -1.6, 0]} fontSize={0.15} color="#8d8a84" anchorX="left" anchorY="top" maxWidth={5.8}>
          The AI workforce and live task activity connect in Phase 3. Figures here are read from the system, never invented.
        </Text>
      </group>
    </WallDisplay>
  );
}

function PipelineDisplay({ deptId, title, stages, note }: { deptId: string; title: string; stages: readonly string[]; note: string }) {
  const dept = layout.departments.find((d) => d.id === deptId)!;
  const c = rectCenter(dept.rect);
  const width = 15;
  const colW = (width - 0.7) / stages.length;
  return (
    <WallDisplay x={c.x} z={dept.rect.minZ + 0.2} width={width} height={3} title={title} accent={dept.accent}>
      {stages.map((s, i) => (
        <group key={s} position={[i * colW, 0, 0]}>
          <mesh position={[colW / 2 - 0.05, -0.9, 0]} geometry={geometries.box} scale={[colW - 0.12, 1.5, 0.001]}>
            <meshBasicMaterial color="#141a24" />
          </mesh>
          <Text font={FONT_SEMIBOLD} position={[0.04, 0, 0.002]} fontSize={0.14} color="#e9e4da" anchorX="left" anchorY="top" maxWidth={colW - 0.16}>
            {`${i + 1}. ${s}`}
          </Text>
          <Text font={FONT_REGULAR} position={[0.04, -0.9, 0.002]} fontSize={0.12} color="#6f6c66" anchorX="left" anchorY="middle">
            no tasks
          </Text>
        </group>
      ))}
      <Text font={FONT_REGULAR} position={[0, -1.85, 0]} fontSize={0.14} color="#8d8a84" anchorX="left" anchorY="top">
        {note}
      </Text>
    </WallDisplay>
  );
}

export function DepartmentDisplays() {
  return (
    <>
      <ExecutiveDisplay />
      <PipelineDisplay
        deptId="content-studio"
        title="PRODUCTION BOARD"
        stages={CONTENT_PIPELINE}
        note="Tasks will move through these stages once the task engine is connected (Phase 3–4)."
      />
      <PipelineDisplay
        deptId="recruiting"
        title="RECRUITMENT PIPELINE"
        stages={RECRUITING_PIPELINE}
        note="Candidate records will appear here once the recruiting database is connected (Phase 4)."
      />
    </>
  );
}
