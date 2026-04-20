"use client";

import {
  Billboard,
  Environment,
  OrbitControls,
  PointMaterial,
  Text,
  useGLTF
} from '@react-three/drei';
import { Canvas, useFrame } from '@react-three/fiber';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import type { MutableRefObject } from 'react';
import * as THREE from 'three';
import type { Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, PointLight } from 'three';

type DoorStatus = 'Closed' | 'Open';
type RiskLevel = 'Normal' | 'Warning' | 'Critical';
type ZoneName = 'Low Zone' | 'Mid Zone' | 'High Zone';

type ElevatorTelemetry = {
  current_floor: number;
  vibration_x: number;
  vibration_y: number;
  vibration_z: number;
  speed: number;
  pressure: number;
  door_status: DoorStatus;
};

type ReasoningSnapshot = {
  riskLevel: RiskLevel;
  zone: ZoneName;
  cableAgeYears: number;
  cableStatus: 'Trong hạn' | 'Hết hạn';
  logs: string[];
};

type Landmark72ElevatorDemoProps = {
  modelUrl?: string;
};

const LOW_ZONE = { label: 'Low Zone', start: 1, end: 24, color: '#38bdf8' };
const MID_ZONE = { label: 'Mid Zone', start: 25, end: 47, color: '#a78bfa' };
const HIGH_ZONE = { label: 'High Zone', start: 48, end: 72, color: '#f59e0b' };
const HIGH_ZONE_START = 48;
const HIGH_ZONE_END = 72;
const HIGH_ZONE_FLOORS = HIGH_ZONE_END - HIGH_ZONE_START + 1;
const FLOOR_HEIGHT = 0.22;
const SHAFT_TOP_Y = (HIGH_ZONE_FLOORS - 1) * FLOOR_HEIGHT + 1.35;

const STATUS_COLOR: Record<RiskLevel, string> = {
  Normal: '#22c55e',
  Warning: '#f59e0b',
  Critical: '#ef4444'
};

const CSV_REFERENCE = {
  operationHistory: 'O1.csv',
  cableHistory: 'CableHistory.csv',
  maintenanceManual: 'Manual_HighZone_Operation.pdf',
  lastMaintenance: '04/04/2021',
  cableOrigin: 'Đức',
  replacementLeadTime: '6 tháng'
};

function pressureByFloor(floor: number) {
  const floorHeightMeters = 3.9;
  const altitudeMeters = Math.max(0, floor - 1) * floorHeightMeters;
  const pressure = 1013.25 * Math.pow(1 - 2.25577e-5 * altitudeMeters, 5.25588);
  return Number(pressure.toFixed(1));
}

function randomFloorFromHighZone(previousFloor: number) {
  const delta = THREE.MathUtils.randInt(-6, 6);
  const fallbackDelta = delta === 0 ? THREE.MathUtils.randInt(1, 3) : delta;
  return THREE.MathUtils.clamp(previousFloor + fallbackDelta, HIGH_ZONE_START, HIGH_ZONE_END);
}

function createTelemetrySample(previous: ElevatorTelemetry): ElevatorTelemetry {
  const current_floor = randomFloorFromHighZone(previous.current_floor);
  const floorDelta = Math.abs(current_floor - previous.current_floor);
  const door_status: DoorStatus = floorDelta === 0 || Math.random() > 0.78 ? 'Open' : 'Closed';
  const speed = door_status === 'Open' ? 0 : Number(THREE.MathUtils.clamp(floorDelta * 1.15 + Math.random() * 1.4, 0, 7).toFixed(1));
  const vibration_z = Number(
    THREE.MathUtils.clamp(
      THREE.MathUtils.randFloat(0.08, 0.72) + (speed > 5.8 ? 0.22 : 0) + (Math.random() > 0.86 ? 0.24 : 0),
      0,
      1
    ).toFixed(2)
  );

  return {
    current_floor,
    speed,
    vibration_x: Number(THREE.MathUtils.randFloat(0.02, vibration_z * 0.55 + 0.08).toFixed(2)),
    vibration_y: Number(THREE.MathUtils.randFloat(0.02, vibration_z * 0.48 + 0.08).toFixed(2)),
    vibration_z,
    pressure: pressureByFloor(current_floor),
    door_status
  };
}

function useMockHighZoneTelemetry() {
  const [telemetry, setTelemetry] = useState<ElevatorTelemetry>({
    current_floor: 48,
    vibration_x: 0.08,
    vibration_y: 0.06,
    vibration_z: 0.16,
    speed: 0,
    pressure: pressureByFloor(48),
    door_status: 'Closed'
  });

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setTelemetry((previous) => createTelemetrySample(previous));
    }, 2000);

    return () => window.clearInterval(intervalId);
  }, []);

  return telemetry;
}

function getZone(floor: number): ZoneName {
  if (floor >= HIGH_ZONE.start) return 'High Zone';
  if (floor >= MID_ZONE.start) return 'Mid Zone';
  return 'Low Zone';
}

function getReasoningSnapshot(telemetry: ElevatorTelemetry): ReasoningSnapshot {
  const cableAgeYears = 5.05;
  const cableStatus = cableAgeYears >= 5 ? 'Hết hạn' : 'Trong hạn';
  const highVibration = telemetry.vibration_z > 0.5;
  const criticalVibration = telemetry.vibration_z > 0.8;
  const overspeed = telemetry.speed > 6.4;
  const riskLevel: RiskLevel = criticalVibration || (highVibration && cableStatus === 'Hết hạn') || overspeed ? 'Critical' : highVibration ? 'Warning' : 'Normal';
  const logs = [
    `Đang nhận dữ liệu thời gian thực từ High Zone ${HIGH_ZONE_START}-${HIGH_ZONE_END}. Nguồn tham chiếu: ${CSV_REFERENCE.operationHistory}, ${CSV_REFERENCE.cableHistory}.`
  ];

  if (highVibration) {
    logs.push('Phát hiện rung lắc bất thường. Đang truy vấn tri thức vận hành (O1.csv/Manual)...');
    logs.push(
      `Lần bảo trì cuối: ${CSV_REFERENCE.lastMaintenance}. Trạng thái cáp: ${cableStatus} (5 năm). Đề xuất: Thay thế cáp mới từ ${CSV_REFERENCE.cableOrigin} (Lead time: ${CSV_REFERENCE.replacementLeadTime}).`
    );
  } else {
    logs.push('Rung động trong ngưỡng. Ontology tiếp tục đối chiếu vận tốc, áp suất và lịch sử bảo trì cáp.');
  }

  if (overspeed) {
    logs.push('Vận tốc tiệm cận ngưỡng 7.0 m/s. AI đề xuất giảm tốc và tăng tần suất kiểm tra puly tải.');
  }

  return {
    riskLevel,
    zone: getZone(telemetry.current_floor),
    cableAgeYears,
    cableStatus,
    logs
  };
}

function floorToHighZoneY(floor: number) {
  const clampedFloor = THREE.MathUtils.clamp(floor, HIGH_ZONE_START, HIGH_ZONE_END);
  return (clampedFloor - HIGH_ZONE_START) * FLOOR_HEIGHT;
}

function BrushedMetalCabin({ telemetry, riskLevel }: { telemetry: ElevatorTelemetry; riskLevel: RiskLevel }) {
  const leftDoorRef = useRef<Mesh>(null);
  const rightDoorRef = useRef<Mesh>(null);
  const materials = useMemo(
    () => ({
      brushed: new THREE.MeshStandardMaterial({
        color: '#a9b4ba',
        roughness: 0.46,
        metalness: 1
      }),
      darkMetal: new THREE.MeshStandardMaterial({
        color: '#2f3a40',
        roughness: 0.62,
        metalness: 0.86
      }),
      glass: new THREE.MeshPhysicalMaterial({
        color: '#bde9f8',
        roughness: 0.06,
        metalness: 0.02,
        transmission: 0.42,
        transparent: true,
        opacity: 0.55
      })
    }),
    []
  );

  useFrame((_, delta) => {
    const openOffset = telemetry.door_status === 'Open' ? 0.34 : 0;
    const k = 1 - Math.exp(-delta * 7);

    if (leftDoorRef.current) {
      leftDoorRef.current.position.x = THREE.MathUtils.lerp(leftDoorRef.current.position.x, -0.24 - openOffset, k);
    }
    if (rightDoorRef.current) {
      rightDoorRef.current.position.x = THREE.MathUtils.lerp(rightDoorRef.current.position.x, 0.24 + openOffset, k);
    }
  });

  return (
    <group>
      <mesh position={[0, 0, -0.36]} castShadow receiveShadow material={materials.brushed}>
        <boxGeometry args={[1.15, 1.45, 0.08]} />
      </mesh>
      <mesh position={[-0.62, 0, 0]} castShadow receiveShadow material={materials.brushed}>
        <boxGeometry args={[0.08, 1.45, 0.82]} />
      </mesh>
      <mesh position={[0.62, 0, 0]} castShadow receiveShadow material={materials.brushed}>
        <boxGeometry args={[0.08, 1.45, 0.82]} />
      </mesh>
      <mesh position={[0, 0.74, 0]} castShadow receiveShadow material={materials.darkMetal}>
        <boxGeometry args={[1.24, 0.08, 0.88]} />
      </mesh>
      <mesh position={[0, -0.74, 0]} receiveShadow material={materials.darkMetal}>
        <boxGeometry args={[1.24, 0.08, 0.88]} />
      </mesh>

      <mesh ref={leftDoorRef} position={[-0.24, -0.04, 0.43]} castShadow receiveShadow material={materials.glass}>
        <boxGeometry args={[0.45, 1.08, 0.04]} />
      </mesh>
      <mesh ref={rightDoorRef} position={[0.24, -0.04, 0.43]} castShadow receiveShadow material={materials.glass}>
        <boxGeometry args={[0.45, 1.08, 0.04]} />
      </mesh>

      <mesh position={[0, 0.77, 0.46]} castShadow>
        <boxGeometry args={[1.22, 0.055, 0.055]} />
        <meshStandardMaterial color={STATUS_COLOR[riskLevel]} emissive={STATUS_COLOR[riskLevel]} emissiveIntensity={riskLevel === 'Critical' ? 2.7 : 1.15} />
      </mesh>
      <mesh position={[0.48, 0.02, 0.43]} castShadow material={materials.darkMetal}>
        <boxGeometry args={[0.12, 0.6, 0.04]} />
      </mesh>
      {[-0.18, 0.02, 0.22].map((y) => (
        <mesh key={y} position={[0.48, y, 0.47]}>
          <sphereGeometry args={[0.026, 16, 12]} />
          <meshStandardMaterial color="#dbeafe" emissive="#38bdf8" emissiveIntensity={0.55} />
        </mesh>
      ))}
      <pointLight position={[0, 0.22, 0.3]} color={STATUS_COLOR[riskLevel]} intensity={riskLevel === 'Critical' ? 3.8 : 1.4} distance={2.7} />
    </group>
  );
}

function GLBCabinModel({ modelUrl }: { modelUrl: string }) {
  const { scene } = useGLTF(modelUrl);
  const materials = useMemo(
    () => ({
      brushed: new THREE.MeshStandardMaterial({ color: '#aeb8bf', roughness: 0.5, metalness: 0.95 }),
      glass: new THREE.MeshPhysicalMaterial({
        color: '#c7e9f5',
        roughness: 0.05,
        transmission: 0.38,
        transparent: true,
        opacity: 0.58
      })
    }),
    []
  );

  const clonedScene = useMemo(() => {
    const clone = scene.clone(true);
    clone.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      object.castShadow = true;
      object.receiveShadow = true;

      const nodeName = object.name.toLowerCase();
      if (nodeName.includes('glass') || nodeName.includes('door')) {
        object.material = materials.glass;
      }
      if (nodeName.includes('metal') || nodeName.includes('cabin') || nodeName.includes('panel')) {
        object.material = materials.brushed;
      }
    });
    return clone;
  }, [materials.brushed, materials.glass, scene]);

  return <primitive object={clonedScene} scale={0.62} />;
}

function ElevatorCabin({
  telemetry,
  riskLevel,
  cabinYRef,
  modelUrl
}: {
  telemetry: ElevatorTelemetry;
  riskLevel: RiskLevel;
  cabinYRef: MutableRefObject<number>;
  modelUrl?: string;
}) {
  const cabinRef = useRef<Group>(null);
  const targetY = floorToHighZoneY(telemetry.current_floor);

  useFrame((state, delta) => {
    if (!cabinRef.current) return;

    const cabin = cabinRef.current;
    cabin.position.y = THREE.MathUtils.lerp(cabin.position.y, targetY, 1 - Math.exp(-delta * 2.9));
    cabinYRef.current = cabin.position.y;

    const shakeStrength = telemetry.vibration_z > 0.8 ? 0.075 : telemetry.vibration_z > 0.5 ? 0.032 : 0;
    const t = state.clock.elapsedTime;

    cabin.position.x = Math.sin(t * 43) * shakeStrength + Math.sin(t * 29) * shakeStrength * 0.5;
    cabin.rotation.x = Math.cos(t * 37) * shakeStrength * 0.22;
    cabin.rotation.z = Math.sin(t * 31) * shakeStrength * 0.18;
  });

  return (
    <group ref={cabinRef} position={[0, 0, 0]}>
      {modelUrl ? <GLBCabinModel modelUrl={modelUrl} /> : <BrushedMetalCabin telemetry={telemetry} riskLevel={riskLevel} />}
      <Billboard position={[0.94, 0.46, 0]} follow>
        <mesh>
          <planeGeometry args={[0.52, 0.22]} />
          <meshBasicMaterial color="#101820" transparent opacity={0.86} side={THREE.DoubleSide} />
        </mesh>
        <Text position={[0, 0, 0.01]} fontSize={0.075} color="#f8fafc" anchorX="center" anchorY="middle">
          Tầng {telemetry.current_floor}
        </Text>
      </Billboard>
    </group>
  );
}

function HoistSystem({ cabinYRef, riskLevel }: { cabinYRef: MutableRefObject<number>; riskLevel: RiskLevel }) {
  const sheaveLeftRef = useRef<Group>(null);
  const sheaveRightRef = useRef<Group>(null);
  const cableRefs = useRef<Mesh[]>([]);
  const cableMaterial = useMemo<MeshStandardMaterial>(
    () => new THREE.MeshStandardMaterial({ color: '#d2d9de', roughness: 0.42, metalness: 0.92 }),
    []
  );

  useFrame(() => {
    const attachY = cabinYRef.current + 0.76;
    const cableLength = Math.max(0.18, SHAFT_TOP_Y - attachY);

    cableRefs.current.forEach((cable) => {
      cable.position.y = attachY + cableLength / 2;
      cable.scale.y = cableLength;
    });

    if (sheaveLeftRef.current) sheaveLeftRef.current.rotation.x = cabinYRef.current * 4.2;
    if (sheaveRightRef.current) sheaveRightRef.current.rotation.x = -cabinYRef.current * 4.2;
  });

  return (
    <group>
      {[-0.34, 0.34].map((x, index) => (
        <mesh
          key={`cable-${x}`}
          ref={(mesh) => {
            if (mesh) cableRefs.current[index] = mesh;
          }}
          position={[x, SHAFT_TOP_Y / 2, 0.36]}
          material={cableMaterial}
          castShadow
        >
          <cylinderGeometry args={[0.009, 0.009, 1, 10]} />
        </mesh>
      ))}

      {[-0.34, 0.34].map((x, index) => (
        <group
          key={`sheave-${x}`}
          ref={index === 0 ? sheaveLeftRef : sheaveRightRef}
          position={[x, SHAFT_TOP_Y, 0.36]}
          rotation={[Math.PI / 2, 0, 0]}
        >
          <mesh castShadow>
            <torusGeometry args={[0.18, 0.032, 16, 48]} />
            <meshStandardMaterial color="#6b767d" roughness={0.34} metalness={0.95} />
          </mesh>
          <mesh castShadow>
            <cylinderGeometry args={[0.058, 0.058, 0.13, 24]} />
            <meshStandardMaterial color={STATUS_COLOR[riskLevel]} emissive={STATUS_COLOR[riskLevel]} emissiveIntensity={0.36} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function HighZoneShaft({
  telemetry,
  riskLevel,
  modelUrl
}: {
  telemetry: ElevatorTelemetry;
  riskLevel: RiskLevel;
  modelUrl?: string;
}) {
  const cabinYRef = useRef(0);
  const railMaterial = useMemo<MeshStandardMaterial>(
    () => new THREE.MeshStandardMaterial({ color: '#3f4b53', roughness: 0.55, metalness: 0.45 }),
    []
  );

  return (
    <group position={[1.05, -2.75, 0.2]}>
      <mesh position={[0, SHAFT_TOP_Y / 2 - 0.35, -0.44]} receiveShadow>
        <boxGeometry args={[1.78, SHAFT_TOP_Y + 0.7, 0.08]} />
        <meshStandardMaterial color="#172026" roughness={0.78} metalness={0.12} />
      </mesh>
      {[-0.74, 0.74].map((x) => (
        <mesh key={x} position={[x, SHAFT_TOP_Y / 2 - 0.35, -0.22]} castShadow receiveShadow material={railMaterial}>
          <boxGeometry args={[0.055, SHAFT_TOP_Y + 0.5, 0.055]} />
        </mesh>
      ))}
      {Array.from({ length: HIGH_ZONE_FLOORS }).map((_, index) => {
        const floor = HIGH_ZONE_START + index;
        const isActiveFloor = floor === telemetry.current_floor;
        return (
          <group key={floor} position={[0, index * FLOOR_HEIGHT, 0]}>
            <mesh position={[0, -0.1, -0.18]} receiveShadow>
              <boxGeometry args={[1.88, 0.01, 0.18]} />
              <meshStandardMaterial color={isActiveFloor ? STATUS_COLOR[riskLevel] : '#5f6d75'} roughness={0.62} metalness={0.32} />
            </mesh>
            {floor % 4 === 0 && (
              <Text position={[-1.05, -0.1, -0.14]} fontSize={0.055} color={isActiveFloor ? STATUS_COLOR[riskLevel] : '#cbd5dc'} anchorX="center">
                {floor}
              </Text>
            )}
          </group>
        );
      })}

      <HoistSystem cabinYRef={cabinYRef} riskLevel={riskLevel} />
      <ElevatorCabin telemetry={telemetry} riskLevel={riskLevel} cabinYRef={cabinYRef} modelUrl={modelUrl} />
    </group>
  );
}

function LandmarkTowerOverview({ currentFloor }: { currentFloor: number }) {
  const markerY = -2.1 + (currentFloor - 1) * (4.7 / 71);

  return (
    <group position={[-2.45, -0.15, -0.15]}>
      <mesh position={[0, 0.25, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.72, 4.95, 0.5]} />
        <meshStandardMaterial color="#d7e2e8" roughness={0.48} metalness={0.18} transparent opacity={0.78} />
      </mesh>

      {[
        { zone: LOW_ZONE, y: -1.37, height: 1.58 },
        { zone: MID_ZONE, y: 0.18, height: 1.52 },
        { zone: HIGH_ZONE, y: 1.79, height: 1.66 }
      ].map(({ zone, y, height }) => (
        <group key={zone.label}>
          <mesh position={[0, y, 0.28]}>
            <boxGeometry args={[0.78, height, 0.04]} />
            <meshStandardMaterial color={zone.color} emissive={zone.color} emissiveIntensity={0.18} />
          </mesh>
          <Text position={[-0.72, y, 0.16]} rotation={[0, 0.15, 0]} fontSize={0.08} color="#e9f1f5" anchorX="center">
            {zone.start}-{zone.end}
          </Text>
        </group>
      ))}

      <mesh position={[0.48, markerY, 0.33]}>
        <sphereGeometry args={[0.075, 18, 14]} />
        <meshStandardMaterial color={HIGH_ZONE.color} emissive={HIGH_ZONE.color} emissiveIntensity={1.2} />
      </mesh>
      <Text position={[0, 2.98, 0.2]} fontSize={0.095} color="#f8fafc" anchorX="center">
        Landmark72
      </Text>
    </group>
  );
}

function BlinkingPointLight({ position, color, active }: { position: [number, number, number]; color: string; active: boolean }) {
  const lightRef = useRef<PointLight>(null);

  useFrame((state) => {
    if (!lightRef.current) return;
    const pulse = active ? 1.1 + Math.sin(state.clock.elapsedTime * 8) * 0.85 : 0.55;
    lightRef.current.intensity = pulse;
  });

  return <pointLight ref={lightRef} position={position} color={color} distance={2.2} />;
}

function FireAndHvacSensors({ riskLevel }: { riskLevel: RiskLevel }) {
  const abnormalVibration = riskLevel !== 'Normal';
  const warningColor = abnormalVibration ? '#f59e0b' : '#22c55e';

  return (
    <group position={[1.05, -2.75, 0.2]}>
      <group position={[-0.98, 4.95, 0.28]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[0.13, 0.13, 0.045, 32]} />
          <meshStandardMaterial color="#e4edf2" roughness={0.45} metalness={0.2} />
        </mesh>
        <mesh position={[0, -0.03, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.052, 0.086, 28]} />
          <meshStandardMaterial color={warningColor} emissive={warningColor} emissiveIntensity={1.1} side={THREE.DoubleSide} />
        </mesh>
        <BlinkingPointLight position={[0, 0.04, 0.05]} color={warningColor} active={abnormalVibration} />
        <Text position={[0, -0.22, 0.02]} fontSize={0.052} color={warningColor} anchorX="center">
          PCCC-SD-48
        </Text>
      </group>

      <group position={[0.84, 4.92, 0.24]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.72, 0.09, 0.28]} />
          <meshStandardMaterial color="#d5dde2" roughness={0.42} metalness={0.42} />
        </mesh>
        {[-0.23, -0.1, 0.04, 0.18, 0.31].map((x) => (
          <mesh key={x} position={[x, -0.035, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <boxGeometry args={[0.022, 0.04, 0.26]} />
            <meshStandardMaterial color="#4b5963" roughness={0.58} metalness={0.4} />
          </mesh>
        ))}
        <Text position={[0, -0.22, 0.02]} fontSize={0.052} color="#bae6fd" anchorX="center">
          HVAC-VNT-HZ
        </Text>
      </group>
    </group>
  );
}

function RiskParticleField({ riskLevel }: { riskLevel: RiskLevel }) {
  const pointsRef = useRef<THREE.Points>(null);
  const positions = useMemo(() => {
    const data = new Float32Array(140 * 3);
    for (let i = 0; i < 140; i += 1) {
      data[i * 3] = THREE.MathUtils.randFloatSpread(5.8);
      data[i * 3 + 1] = THREE.MathUtils.randFloat(-2.4, 3.7);
      data[i * 3 + 2] = THREE.MathUtils.randFloat(-1.2, 1.8);
    }
    return data;
  }, []);

  useFrame((_, delta) => {
    if (!pointsRef.current) return;
    pointsRef.current.rotation.y += delta * 0.035;
  });

  return (
    <points ref={pointsRef}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" count={positions.length / 3} array={positions} itemSize={3} />
      </bufferGeometry>
      <PointMaterial
        transparent
        color={riskLevel === 'Critical' ? '#ef4444' : riskLevel === 'Warning' ? '#f59e0b' : '#38bdf8'}
        size={0.018}
        sizeAttenuation
        depthWrite={false}
        opacity={riskLevel === 'Normal' ? 0.28 : 0.62}
      />
    </points>
  );
}

function Scene({
  telemetry,
  reasoning,
  modelUrl
}: {
  telemetry: ElevatorTelemetry;
  reasoning: ReasoningSnapshot;
  modelUrl?: string;
}) {
  return (
    <>
      <color attach="background" args={['#0f1418']} />
      <ambientLight intensity={0.38} />
      <directionalLight position={[4, 7, 4]} intensity={1.65} castShadow shadow-mapSize={[1024, 1024]} />
      <pointLight
        position={[1.05, floorToHighZoneY(telemetry.current_floor) - 2.0, 1.15]}
        color={STATUS_COLOR[reasoning.riskLevel]}
        intensity={reasoning.riskLevel === 'Critical' ? 4.8 : 2.0}
        distance={5}
      />

      <Suspense fallback={null}>
        <Environment preset="city" />
        <RiskParticleField riskLevel={reasoning.riskLevel} />
        <LandmarkTowerOverview currentFloor={telemetry.current_floor} />
        <HighZoneShaft telemetry={telemetry} riskLevel={reasoning.riskLevel} modelUrl={modelUrl} />
        <FireAndHvacSensors riskLevel={reasoning.riskLevel} />
      </Suspense>

      <mesh position={[0, -2.86, 0.25]} receiveShadow>
        <boxGeometry args={[6.4, 0.05, 3.2]} />
        <meshStandardMaterial color="#1d252b" roughness={0.78} metalness={0.12} />
      </mesh>
      <OrbitControls enablePan minDistance={5} maxDistance={10.5} target={[0, 0.05, 0]} />
    </>
  );
}

function MetricRow({ label, value, tone }: { label: string; value: string; tone?: RiskLevel }) {
  return (
    <div className="lm72-metric-row">
      <span>{label}</span>
      <strong className={tone ? `lm72-${tone.toLowerCase()}` : undefined}>{value}</strong>
    </div>
  );
}

function DashboardOverlay({ telemetry, reasoning }: { telemetry: ElevatorTelemetry; reasoning: ReasoningSnapshot }) {
  const vibrationText = `${telemetry.vibration_x.toFixed(2)} / ${telemetry.vibration_y.toFixed(2)} / ${telemetry.vibration_z.toFixed(2)} m/s2`;
  const toastVisible = reasoning.riskLevel === 'Critical';

  return (
    <>
      <section className="lm72-panel lm72-main-panel" aria-label="Bảng điều khiển Landmark72">
        <div className="lm72-brand">
          <div className="lm72-logo">L72</div>
          <div>
            <h1>Smart Management Landmark72 Dashboard</h1>
            <p>Digital Twin thang máy High Zone 48-72</p>
          </div>
        </div>

        <div className="lm72-status-card">
          <span>Trạng thái AI</span>
          <strong className={`lm72-${reasoning.riskLevel.toLowerCase()}`}>{reasoning.riskLevel}</strong>
        </div>

        <div className="lm72-metrics">
          <MetricRow label="Tầng hiện tại" value={`${telemetry.current_floor}`} tone={reasoning.riskLevel} />
          <MetricRow label="Zone" value={reasoning.zone} />
          <MetricRow label="Tốc độ" value={`${telemetry.speed.toFixed(1)} / 7.0 m/s`} />
          <MetricRow label="Rung XYZ" value={vibrationText} tone={telemetry.vibration_z > 0.5 ? reasoning.riskLevel : undefined} />
          <MetricRow label="Áp suất" value={`${telemetry.pressure.toFixed(1)} hPa`} />
          <MetricRow label="Cửa cabin" value={telemetry.door_status === 'Open' ? 'Mở' : 'Đóng'} />
          <MetricRow label="Tuổi cáp" value={`${reasoning.cableAgeYears.toFixed(1)} năm - ${reasoning.cableStatus}`} tone={reasoning.cableStatus === 'Hết hạn' ? 'Warning' : undefined} />
          <MetricRow label="Nguồn tri thức" value={`${CSV_REFERENCE.operationHistory} / Manual`} />
        </div>
      </section>

      <aside className="lm72-panel lm72-reasoning-panel" aria-label="Nhật ký suy luận Ontology">
        <div className="lm72-panel-heading">
          <span>Nhật ký Suy luận Ontology</span>
          <strong className={`lm72-pill lm72-${reasoning.riskLevel.toLowerCase()}`}>{reasoning.riskLevel}</strong>
        </div>
        <div className="lm72-log-list">
          {reasoning.logs.map((log) => (
            <article key={log} className="lm72-log-item">
              {log}
            </article>
          ))}
        </div>
      </aside>

      {toastVisible && (
        <div className="lm72-agent-toast" role="status">
          <strong>AI Agent</strong>
          <span>
            Thưa Chủ tịch, thang máy High Zone 1 có nguy cơ sự cố. Đã kết nối với Ontology & lịch sử CSV, đề xuất duyệt tờ trình mua cáp ngay bây giờ.
          </span>
        </div>
      )}
    </>
  );
}

export function Landmark72ElevatorDemo({ modelUrl }: Landmark72ElevatorDemoProps) {
  const telemetry = useMockHighZoneTelemetry();
  const reasoning = useMemo(() => getReasoningSnapshot(telemetry), [telemetry]);

  return (
    <main className="lm72-shell">
      <style>{LANDMARK72_STYLES}</style>
      <DashboardOverlay telemetry={telemetry} reasoning={reasoning} />
      <Canvas shadows camera={{ position: [4.8, 2.9, 6.6], fov: 43 }} dpr={[1, 2]} gl={{ antialias: true }}>
        <Scene telemetry={telemetry} reasoning={reasoning} modelUrl={modelUrl} />
      </Canvas>
    </main>
  );
}

const LANDMARK72_STYLES = `
.lm72-shell {
  position: relative;
  width: 100vw;
  height: 100vh;
  overflow: hidden;
  background: #0f1418;
  color: #eef5f8;
  font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}

.lm72-panel {
  position: absolute;
  z-index: 10;
  border: 1px solid rgba(210, 225, 234, 0.16);
  border-radius: 8px;
  background: rgba(13, 18, 22, 0.78);
  box-shadow: 0 20px 56px rgba(0, 0, 0, 0.24);
  backdrop-filter: blur(16px);
}

.lm72-main-panel {
  top: 22px;
  left: 22px;
  width: min(390px, calc(100vw - 44px));
  padding: 18px;
}

.lm72-brand {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 16px;
}

.lm72-logo {
  display: grid;
  width: 44px;
  height: 44px;
  flex: 0 0 auto;
  place-items: center;
  border: 1px solid rgba(255, 255, 255, 0.2);
  border-radius: 8px;
  background: #172026;
  color: #f8fafc;
  font-size: 13px;
  font-weight: 850;
}

.lm72-brand h1 {
  margin: 0;
  color: #f8fafc;
  font-size: 15px;
  font-weight: 850;
  line-height: 1.25;
  letter-spacing: 0;
}

.lm72-brand p {
  margin: 4px 0 0;
  color: #9eb0ba;
  font-size: 12px;
}

.lm72-status-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  min-height: 58px;
  margin-bottom: 14px;
  padding: 12px;
  border: 1px solid rgba(210, 225, 234, 0.12);
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.045);
}

.lm72-status-card span,
.lm72-metric-row span {
  color: #9eb0ba;
  font-size: 12px;
  font-weight: 700;
}

.lm72-status-card strong {
  font-size: 20px;
  line-height: 1;
}

.lm72-metrics {
  display: grid;
  gap: 8px;
}

.lm72-metric-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 14px;
  min-height: 30px;
  border-bottom: 1px solid rgba(210, 225, 234, 0.1);
}

.lm72-metric-row:last-child {
  border-bottom: 0;
}

.lm72-metric-row strong {
  color: #f8fafc;
  font-size: 13px;
  font-weight: 780;
  text-align: right;
}

.lm72-reasoning-panel {
  top: 22px;
  right: 22px;
  width: min(430px, calc(100vw - 44px));
  max-height: calc(100vh - 44px);
  padding: 18px;
}

.lm72-panel-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  margin-bottom: 14px;
  color: #f8fafc;
  font-size: 14px;
  font-weight: 850;
}

.lm72-pill {
  display: inline-flex;
  align-items: center;
  min-height: 28px;
  padding: 0 10px;
  border: 1px solid currentColor;
  border-radius: 8px;
  font-size: 12px;
}

.lm72-log-list {
  display: grid;
  gap: 10px;
  overflow: auto;
}

.lm72-log-item {
  padding: 12px;
  border: 1px solid rgba(210, 225, 234, 0.12);
  border-left: 4px solid #38bdf8;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.045);
  color: #d7e4ea;
  font-size: 13px;
  line-height: 1.45;
}

.lm72-normal {
  color: #22c55e !important;
}

.lm72-warning {
  color: #f59e0b !important;
}

.lm72-critical {
  color: #ef4444 !important;
}

.lm72-agent-toast {
  position: absolute;
  z-index: 12;
  left: 50%;
  bottom: 24px;
  display: grid;
  width: min(560px, calc(100vw - 44px));
  transform: translateX(-50%);
  gap: 6px;
  padding: 14px 16px;
  border: 1px solid rgba(239, 68, 68, 0.42);
  border-radius: 8px;
  background: rgba(30, 12, 14, 0.9);
  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.28);
  backdrop-filter: blur(16px);
}

.lm72-agent-toast strong {
  color: #fecaca;
  font-size: 13px;
  text-transform: uppercase;
}

.lm72-agent-toast span {
  color: #fff1f2;
  font-size: 13px;
  line-height: 1.45;
}

@media (max-width: 860px) {
  .lm72-main-panel {
    top: 12px;
    left: 12px;
    padding: 14px;
  }

  .lm72-reasoning-panel {
    top: auto;
    right: 12px;
    bottom: 12px;
    width: calc(100vw - 24px);
    max-height: 34vh;
    padding: 14px;
  }

  .lm72-agent-toast {
    bottom: 37vh;
  }
}
`;
