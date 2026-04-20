import {
  Billboard,
  Environment,
  Html,
  OrbitControls,
  PivotControls,
  Text,
  useGLTF
} from '@react-three/drei';
import { Canvas, useFrame } from '@react-three/fiber';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import type { MutableRefObject } from 'react';
import * as THREE from 'three';
import type { Group, Mesh, MeshStandardMaterial } from 'three';

type Severity = 'Normal' | 'Warning' | 'Critical';
type DoorStatus = 'Open' | 'Closed';
type FilterStatus = 'Clean' | 'ServiceSoon' | 'Dirty';
type GateStatus = 'Open' | 'Closed' | 'Blocked';
type PressureStatus = 'OK' | 'Low';

type ElevatorTelemetry = {
  current_floor: number;
  vibration_level: number;
  status: Severity;
  load_weight: number;
  door_status: DoorStatus;
  last_maintenance: string;
};

type HvacTelemetry = {
  temperature: number;
  filter_status: FilterStatus;
  airflow_percent: number;
};

type FireTelemetry = {
  smoke_detector: {
    battery_level: number;
    status: Severity;
  };
  extinguisher: {
    last_inspected: string;
    pressure_status: PressureStatus;
  };
};

type ParkingTelemetry = {
  gate_status: GateStatus;
  vehicle_count: number;
};

type FacilityTelemetry = {
  elevator: ElevatorTelemetry;
  hvac: HvacTelemetry;
  fire: FireTelemetry;
  parking: ParkingTelemetry;
};

type FacilityEvent = {
  id: string;
  asset: string;
  system: 'Elevator' | 'HVAC' | 'Fire Safety' | 'Parking';
  severity: Exclude<Severity, 'Normal'>;
  message: string;
};

type ElevatorDigitalTwinProps = {
  modelUrl?: string;
};

const FLOOR_COUNT = 10;
const FLOOR_HEIGHT = 0.75;
const SHAFT_TOP_Y = FLOOR_COUNT * FLOOR_HEIGHT + 0.45;
const TODAY = new Date('2026-04-20T00:00:00+07:00');

const STATUS_COLOR: Record<Severity, string> = {
  Normal: '#34d399',
  Warning: '#fbbf24',
  Critical: '#ef4444'
};

function getElevatorStatus(vibrationLevel: number, loadWeight: number): Severity {
  if (vibrationLevel > 0.8 || loadWeight > 950) return 'Critical';
  if (vibrationLevel > 0.5 || loadWeight > 780) return 'Warning';
  return 'Normal';
}

function daysSince(dateString: string) {
  const then = new Date(`${dateString}T00:00:00+07:00`).getTime();
  return Math.floor((TODAY.getTime() - then) / 86_400_000);
}

function createTelemetrySample(previous: FacilityTelemetry): FacilityTelemetry {
  const nextFloor = THREE.MathUtils.clamp(
    previous.elevator.current_floor + Math.round(THREE.MathUtils.randFloatSpread(4)),
    1,
    FLOOR_COUNT
  );
  const vibration_level = Number(THREE.MathUtils.randFloat(0.08, 0.96).toFixed(2));
  const load_weight = Math.round(THREE.MathUtils.randFloat(160, 1080));
  const door_status: DoorStatus = Math.random() > 0.7 ? 'Open' : 'Closed';
  const filterRand = Math.random();
  const battery_level = Math.round(THREE.MathUtils.randFloat(16, 96));
  const pressure_status: PressureStatus = Math.random() > 0.86 ? 'Low' : 'OK';
  const gateRand = Math.random();

  return {
    elevator: {
      current_floor: nextFloor,
      vibration_level,
      status: getElevatorStatus(vibration_level, load_weight),
      load_weight,
      door_status,
      last_maintenance: Math.random() > 0.78 ? '2025-11-12' : '2026-02-18'
    },
    hvac: {
      temperature: Number(THREE.MathUtils.randFloat(20.8, 29.2).toFixed(1)),
      filter_status: filterRand > 0.82 ? 'Dirty' : filterRand > 0.58 ? 'ServiceSoon' : 'Clean',
      airflow_percent: Math.round(THREE.MathUtils.randFloat(52, 99))
    },
    fire: {
      smoke_detector: {
        battery_level,
        status: battery_level < 24 ? 'Critical' : battery_level < 36 ? 'Warning' : 'Normal'
      },
      extinguisher: {
        last_inspected: Math.random() > 0.66 ? '2025-08-04' : '2026-01-21',
        pressure_status
      }
    },
    parking: {
      gate_status: gateRand > 0.88 ? 'Blocked' : gateRand > 0.55 ? 'Open' : 'Closed',
      vehicle_count: Math.round(THREE.MathUtils.randFloat(24, 118))
    }
  };
}

function createInitialTelemetry(): FacilityTelemetry {
  return {
    elevator: {
      current_floor: 1,
      vibration_level: 0.18,
      status: 'Normal',
      load_weight: 420,
      door_status: 'Closed',
      last_maintenance: '2026-02-18'
    },
    hvac: {
      temperature: 23.4,
      filter_status: 'Clean',
      airflow_percent: 88
    },
    fire: {
      smoke_detector: {
        battery_level: 82,
        status: 'Normal'
      },
      extinguisher: {
        last_inspected: '2026-01-21',
        pressure_status: 'OK'
      }
    },
    parking: {
      gate_status: 'Closed',
      vehicle_count: 64
    }
  };
}

function useMockFacilityTelemetry() {
  const [telemetry, setTelemetry] = useState<FacilityTelemetry>(() => createInitialTelemetry());

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setTelemetry((previous) => createTelemetrySample(previous));
    }, 2000);

    return () => window.clearInterval(intervalId);
  }, []);

  return telemetry;
}

function buildFacilityEvents(telemetry: FacilityTelemetry): FacilityEvent[] {
  const events: FacilityEvent[] = [];
  const elevatorInspectionAge = daysSince(telemetry.elevator.last_maintenance);
  const extinguisherInspectionAge = daysSince(telemetry.fire.extinguisher.last_inspected);

  if (telemetry.elevator.status !== 'Normal') {
    events.push({
      id: 'elevator-vibration-load',
      asset: 'ELV-01',
      system: 'Elevator',
      severity: telemetry.elevator.status,
      message: `Vibration ${telemetry.elevator.vibration_level.toFixed(2)} m/s2, load ${telemetry.elevator.load_weight} kg`
    });
  }

  if (telemetry.elevator.door_status === 'Open' && telemetry.elevator.current_floor > 1) {
    events.push({
      id: 'elevator-door',
      asset: 'ELV-01 Door',
      system: 'Elevator',
      severity: 'Warning',
      message: `Door open at floor ${telemetry.elevator.current_floor}`
    });
  }

  if (elevatorInspectionAge > 120) {
    events.push({
      id: 'elevator-maintenance',
      asset: 'ELV-01 Maintenance',
      system: 'Elevator',
      severity: 'Warning',
      message: `${elevatorInspectionAge} days since last maintenance`
    });
  }

  if (telemetry.hvac.temperature > 27 || telemetry.hvac.filter_status !== 'Clean') {
    events.push({
      id: 'hvac-filter-temp',
      asset: 'AHU-VNT-02',
      system: 'HVAC',
      severity: telemetry.hvac.filter_status === 'Dirty' || telemetry.hvac.temperature > 28 ? 'Critical' : 'Warning',
      message: `${telemetry.hvac.temperature.toFixed(1)} C, filter ${telemetry.hvac.filter_status}`
    });
  }

  if (telemetry.fire.smoke_detector.status !== 'Normal') {
    events.push({
      id: 'smoke-battery',
      asset: 'SD-07',
      system: 'Fire Safety',
      severity: telemetry.fire.smoke_detector.status,
      message: `Smoke detector battery ${telemetry.fire.smoke_detector.battery_level}%`
    });
  }

  if (extinguisherInspectionAge > 180 || telemetry.fire.extinguisher.pressure_status === 'Low') {
    events.push({
      id: 'extinguisher-inspection',
      asset: 'EXT-03',
      system: 'Fire Safety',
      severity: telemetry.fire.extinguisher.pressure_status === 'Low' ? 'Critical' : 'Warning',
      message: `${extinguisherInspectionAge} days since inspection, pressure ${telemetry.fire.extinguisher.pressure_status}`
    });
  }

  if (telemetry.parking.gate_status === 'Blocked') {
    events.push({
      id: 'parking-gate',
      asset: 'PKG-GATE-01',
      system: 'Parking',
      severity: 'Warning',
      message: 'Barrier blocked in driveway zone'
    });
  }

  return events;
}

function RealCabinModel({ url }: { url: string }) {
  const { scene } = useGLTF(url);
  const materials = useMemo(
    () => ({
      brushed: new THREE.MeshStandardMaterial({
        color: '#a7b0b7',
        roughness: 0.52,
        metalness: 0.95
      }),
      glass: new THREE.MeshPhysicalMaterial({
        color: '#c8e7f3',
        roughness: 0.08,
        metalness: 0.05,
        transmission: 0.35,
        transparent: true,
        opacity: 0.54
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

      const name = object.name.toLowerCase();
      if (name.includes('glass') || name.includes('door')) {
        object.material = materials.glass;
      } else if (name.includes('metal') || name.includes('panel') || name.includes('cabin')) {
        object.material = materials.brushed;
      }
    });
    return clone;
  }, [materials.brushed, materials.glass, scene]);

  return <primitive object={clonedScene} scale={0.88} />;
}

function useCabinMaterials() {
  return useMemo(
    () => ({
      brushedMetal: new THREE.MeshStandardMaterial({
        color: '#9ca8af',
        roughness: 0.48,
        metalness: 1
      }),
      darkMetal: new THREE.MeshStandardMaterial({
        color: '#2f3a40',
        roughness: 0.6,
        metalness: 0.88
      }),
      glass: new THREE.MeshPhysicalMaterial({
        color: '#bfe6f4',
        roughness: 0.08,
        metalness: 0.04,
        transmission: 0.45,
        transparent: true,
        opacity: 0.58
      }),
      rubber: new THREE.MeshStandardMaterial({
        color: '#111417',
        roughness: 0.82,
        metalness: 0.1
      })
    }),
    []
  );
}

function LedStrip({ status }: { status: Severity }) {
  return (
    <mesh position={[0, 1.04, 0.68]} castShadow>
      <boxGeometry args={[1.72, 0.08, 0.08]} />
      <meshStandardMaterial
        color={STATUS_COLOR[status]}
        emissive={STATUS_COLOR[status]}
        emissiveIntensity={status === 'Critical' ? 2.8 : 1.25}
      />
    </mesh>
  );
}

function CodeCabinModel({ telemetry }: { telemetry: ElevatorTelemetry }) {
  const materials = useCabinMaterials();
  const leftDoorRef = useRef<Mesh>(null);
  const rightDoorRef = useRef<Mesh>(null);

  useFrame((_, delta) => {
    const openOffset = telemetry.door_status === 'Open' ? 0.46 : 0;
    const k = 1 - Math.exp(-delta * 7);

    if (leftDoorRef.current) {
      leftDoorRef.current.position.x = THREE.MathUtils.lerp(leftDoorRef.current.position.x, -0.34 - openOffset, k);
    }
    if (rightDoorRef.current) {
      rightDoorRef.current.position.x = THREE.MathUtils.lerp(rightDoorRef.current.position.x, 0.34 + openOffset, k);
    }
  });

  return (
    <group>
      <mesh position={[0, 0, -0.63]} castShadow receiveShadow material={materials.brushedMetal}>
        <boxGeometry args={[1.85, 2.15, 0.1]} />
      </mesh>
      <mesh position={[-0.97, 0, 0]} castShadow receiveShadow material={materials.brushedMetal}>
        <boxGeometry args={[0.1, 2.15, 1.35]} />
      </mesh>
      <mesh position={[0.97, 0, 0]} castShadow receiveShadow material={materials.brushedMetal}>
        <boxGeometry args={[0.1, 2.15, 1.35]} />
      </mesh>
      <mesh position={[0, 1.1, 0]} castShadow receiveShadow material={materials.darkMetal}>
        <boxGeometry args={[1.95, 0.13, 1.45]} />
      </mesh>
      <mesh position={[0, -1.1, 0]} receiveShadow material={materials.rubber}>
        <boxGeometry args={[1.95, 0.1, 1.45]} />
      </mesh>

      <mesh ref={leftDoorRef} position={[-0.34, 0, 0.7]} castShadow receiveShadow material={materials.glass}>
        <boxGeometry args={[0.64, 1.72, 0.045]} />
      </mesh>
      <mesh ref={rightDoorRef} position={[0.34, 0, 0.7]} castShadow receiveShadow material={materials.glass}>
        <boxGeometry args={[0.64, 1.72, 0.045]} />
      </mesh>

      <mesh position={[-1.06, -0.05, 0.18]} castShadow material={materials.darkMetal}>
        <boxGeometry args={[0.08, 0.62, 0.32]} />
      </mesh>
      <mesh position={[1.06, -0.05, 0.18]} castShadow material={materials.darkMetal}>
        <boxGeometry args={[0.08, 0.62, 0.32]} />
      </mesh>
      <mesh position={[-1.12, -0.05, 0.18]} castShadow>
        <boxGeometry args={[0.06, 0.48, 0.24]} />
        <meshStandardMaterial color="#ef4444" emissive="#7f1d1d" emissiveIntensity={0.5} />
      </mesh>
      <mesh position={[1.12, -0.05, 0.18]} castShadow>
        <boxGeometry args={[0.06, 0.48, 0.24]} />
        <meshStandardMaterial color="#ef4444" emissive="#7f1d1d" emissiveIntensity={0.5} />
      </mesh>

      <mesh position={[0.68, 0.1, 0.63]} material={materials.darkMetal}>
        <boxGeometry args={[0.17, 0.92, 0.06]} />
      </mesh>
      {[-0.22, 0, 0.22].map((y) => (
        <mesh key={y} position={[0.68, y, 0.67]}>
          <sphereGeometry args={[0.035, 16, 12]} />
          <meshStandardMaterial color="#dbeafe" emissive="#38bdf8" emissiveIntensity={0.55} />
        </mesh>
      ))}

      <LedStrip status={telemetry.status} />
      <pointLight
        position={[0, 0.45, 0.38]}
        color={telemetry.status === 'Critical' ? '#ef4444' : STATUS_COLOR[telemetry.status]}
        intensity={telemetry.status === 'Critical' ? 4.2 : 1.45}
        distance={3.2}
      />
    </group>
  );
}

function ElevatorCabin({
  telemetry,
  modelUrl,
  cabinYRef
}: {
  telemetry: ElevatorTelemetry;
  modelUrl?: string;
  cabinYRef: MutableRefObject<number>;
}) {
  const groupRef = useRef<Group>(null);
  const targetY = (telemetry.current_floor - 1) * FLOOR_HEIGHT;

  useFrame((state, delta) => {
    if (!groupRef.current) return;

    const cabin = groupRef.current;
    const moveK = 1 - Math.exp(-delta * 2.8);
    cabin.position.y = THREE.MathUtils.lerp(cabin.position.y, targetY, moveK);
    cabinYRef.current = cabin.position.y;

    const shakeStrength = telemetry.vibration_level > 0.8 ? 0.086 : telemetry.vibration_level > 0.5 ? 0.038 : 0;
    const t = state.clock.elapsedTime;

    cabin.position.x = Math.sin(t * 46) * shakeStrength + Math.sin(t * 31) * shakeStrength * 0.45;
    cabin.rotation.z = Math.sin(t * 38) * shakeStrength * 0.24;
    cabin.rotation.x = Math.cos(t * 33) * shakeStrength * 0.18;
  });

  return (
    <group ref={groupRef}>
      {modelUrl ? <RealCabinModel url={modelUrl} /> : <CodeCabinModel telemetry={telemetry} />}
      <Html position={[1.36, 0.42, 0.12]} center distanceFactor={8}>
        <div className="cabin-badge">F{telemetry.current_floor}</div>
      </Html>
    </group>
  );
}

function HoistMechanics({ cabinYRef, status }: { cabinYRef: MutableRefObject<number>; status: Severity }) {
  const sheaveLeftRef = useRef<Group>(null);
  const sheaveRightRef = useRef<Group>(null);
  const cableRefs = useRef<Mesh[]>([]);
  const cableMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#c6d0d6',
        roughness: 0.44,
        metalness: 0.9
      }),
    []
  );

  useFrame(() => {
    const attachY = cabinYRef.current + 1.08;
    const length = Math.max(0.18, SHAFT_TOP_Y - attachY);

    cableRefs.current.forEach((cable) => {
      cable.position.y = attachY + length / 2;
      cable.scale.y = length;
    });

    if (sheaveLeftRef.current) sheaveLeftRef.current.rotation.x = cabinYRef.current * 2.8;
    if (sheaveRightRef.current) sheaveRightRef.current.rotation.x = -cabinYRef.current * 2.8;
  });

  return (
    <group>
      {[-0.52, 0.52].map((x, index) => (
        <mesh
          key={`cable-${x}`}
          ref={(mesh) => {
            if (mesh) cableRefs.current[index] = mesh;
          }}
          position={[x, SHAFT_TOP_Y / 2, 0.56]}
          material={cableMaterial}
          castShadow
        >
          <cylinderGeometry args={[0.014, 0.014, 1, 12]} />
        </mesh>
      ))}

      {[-0.52, 0.52].map((x, index) => (
        <group
          key={`sheave-${x}`}
          ref={index === 0 ? sheaveLeftRef : sheaveRightRef}
          position={[x, SHAFT_TOP_Y, 0.56]}
          rotation={[Math.PI / 2, 0, 0]}
        >
          <mesh castShadow>
            <torusGeometry args={[0.24, 0.045, 16, 48]} />
            <meshStandardMaterial color="#65727b" roughness={0.36} metalness={0.95} />
          </mesh>
          <mesh castShadow>
            <cylinderGeometry args={[0.08, 0.08, 0.18, 24]} />
            <meshStandardMaterial color={STATUS_COLOR[status]} emissive={STATUS_COLOR[status]} emissiveIntensity={0.35} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function ElevatorShaft({ telemetry }: { telemetry: ElevatorTelemetry }) {
  const railMaterial = useMemo<MeshStandardMaterial>(
    () => new THREE.MeshStandardMaterial({ color: '#39444c', roughness: 0.55, metalness: 0.42 }),
    []
  );

  return (
    <group position={[0, (FLOOR_COUNT - 1) * FLOOR_HEIGHT * 0.5, 0]}>
      <mesh position={[0, -0.42, -0.7]} receiveShadow>
        <boxGeometry args={[2.55, FLOOR_COUNT * FLOOR_HEIGHT + 1.4, 0.1]} />
        <meshStandardMaterial color="#192228" roughness={0.75} metalness={0.15} />
      </mesh>

      {[-1.08, 1.08].map((x) => (
        <mesh key={x} position={[x, -0.42, -0.45]} castShadow receiveShadow material={railMaterial}>
          <boxGeometry args={[0.08, FLOOR_COUNT * FLOOR_HEIGHT + 1.2, 0.08]} />
        </mesh>
      ))}

      {Array.from({ length: FLOOR_COUNT }).map((_, index) => (
        <group key={index} position={[0, index * FLOOR_HEIGHT - (FLOOR_COUNT - 1) * FLOOR_HEIGHT * 0.5, 0]}>
          <mesh position={[0, -0.37, -0.38]} receiveShadow>
            <boxGeometry args={[2.65, 0.025, 0.25]} />
            <meshStandardMaterial color="#62717a" roughness={0.64} metalness={0.35} />
          </mesh>
          <Text
            position={[-1.52, -0.37, -0.3]}
            rotation={[0, 0.02, 0]}
            fontSize={0.14}
            color={index + 1 === telemetry.current_floor ? STATUS_COLOR[telemetry.status] : '#d9e3ea'}
            anchorX="center"
            anchorY="middle"
          >
            {index + 1}
          </Text>
        </group>
      ))}
    </group>
  );
}

function ElevatorSystem({ telemetry, modelUrl }: { telemetry: ElevatorTelemetry; modelUrl?: string }) {
  const cabinYRef = useRef(0);

  return (
    <group position={[0, -3.05, 0]}>
      <ElevatorShaft telemetry={telemetry} />
      <HoistMechanics cabinYRef={cabinYRef} status={telemetry.status} />
      <ElevatorCabin telemetry={telemetry} modelUrl={modelUrl} cabinYRef={cabinYRef} />
    </group>
  );
}

function WarningBillboard({ label }: { label: string }) {
  return (
    <Billboard position={[0, 1.25, 0]} follow lockX={false} lockY={false} lockZ={false}>
      <mesh>
        <circleGeometry args={[0.24, 32]} />
        <meshStandardMaterial color="#fbbf24" emissive="#f59e0b" emissiveIntensity={1.2} side={THREE.DoubleSide} />
      </mesh>
      <Text position={[0, 0, 0.02]} fontSize={0.26} color="#111827" anchorX="center" anchorY="middle">
        !
      </Text>
      <Text position={[0, -0.34, 0.02]} fontSize={0.08} color="#fefce8" anchorX="center" anchorY="middle">
        {label}
      </Text>
    </Billboard>
  );
}

function FireExtinguisher({ telemetry }: { telemetry: FireTelemetry }) {
  const maintenanceDue =
    daysSince(telemetry.extinguisher.last_inspected) > 180 || telemetry.extinguisher.pressure_status === 'Low';
  const lightColor = maintenanceDue ? '#fbbf24' : '#34d399';

  return (
    <group position={[-3.25, -2.92, 0.78]}>
      <mesh position={[0, 0.55, 0]} castShadow>
        <cylinderGeometry args={[0.16, 0.19, 0.82, 24]} />
        <meshStandardMaterial color="#c81e1e" roughness={0.46} metalness={0.28} />
      </mesh>
      <mesh position={[0, 1.02, 0]} castShadow>
        <cylinderGeometry args={[0.09, 0.09, 0.16, 16]} />
        <meshStandardMaterial color="#2f3337" roughness={0.55} metalness={0.72} />
      </mesh>
      <mesh position={[0.18, 1.08, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.025, 0.025, 0.36, 12]} />
        <meshStandardMaterial color="#2f3337" roughness={0.55} metalness={0.72} />
      </mesh>
      <mesh position={[0, 0.58, 0.17]}>
        <boxGeometry args={[0.23, 0.2, 0.02]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.5} />
      </mesh>
      <pointLight position={[0, 1.35, 0]} color={lightColor} intensity={maintenanceDue ? 1.8 : 0.8} distance={2.4} />
      <Text position={[0, 1.48, 0]} fontSize={0.11} color={lightColor} anchorX="center">
        EXT-03
      </Text>
      {maintenanceDue && <WarningBillboard label="PCCC" />}
    </group>
  );
}

function SmokeDetector({ telemetry }: { telemetry: FireTelemetry }) {
  const sensorColor = STATUS_COLOR[telemetry.smoke_detector.status];

  return (
    <PivotControls scale={0.7} anchor={[0, 0, 0]} depthTest={false}>
      <group position={[-1.85, 2.72, 0.42]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[0.22, 0.22, 0.07, 32]} />
          <meshStandardMaterial color="#e5edf2" roughness={0.42} metalness={0.2} />
        </mesh>
        <mesh position={[0, -0.04, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.1, 0.16, 32]} />
          <meshStandardMaterial color={sensorColor} emissive={sensorColor} emissiveIntensity={0.85} side={THREE.DoubleSide} />
        </mesh>
        <Text position={[0, -0.2, 0]} fontSize={0.08} color="#dbeafe" anchorX="center">
          SD-07
        </Text>
        {telemetry.smoke_detector.status !== 'Normal' && <WarningBillboard label="BATTERY" />}
      </group>
    </PivotControls>
  );
}

function HvacVent({ telemetry }: { telemetry: HvacTelemetry }) {
  const ventColor =
    telemetry.filter_status === 'Dirty' ? '#ef4444' : telemetry.filter_status === 'ServiceSoon' ? '#fbbf24' : '#38bdf8';

  return (
    <group position={[1.95, 2.62, 0.35]}>
      <mesh rotation={[Math.PI / 2, 0, 0]} receiveShadow castShadow>
        <boxGeometry args={[1.1, 0.12, 0.48]} />
        <meshStandardMaterial color="#d7e0e5" roughness={0.4} metalness={0.45} />
      </mesh>
      {[-0.35, -0.18, 0, 0.18, 0.35].map((x) => (
        <mesh key={x} position={[x, -0.03, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <boxGeometry args={[0.035, 0.06, 0.44]} />
          <meshStandardMaterial color="#52616b" roughness={0.55} metalness={0.4} />
        </mesh>
      ))}
      <pointLight position={[0, -0.12, 0]} color={ventColor} intensity={1.3} distance={2.3} />
      <Text position={[0, -0.28, 0]} fontSize={0.1} color={ventColor} anchorX="center">
        AHU-VNT-02
      </Text>
      {telemetry.filter_status !== 'Clean' && <WarningBillboard label="FILTER" />}
    </group>
  );
}

function ParkingGate({ telemetry }: { telemetry: ParkingTelemetry }) {
  const armRef = useRef<Group>(null);
  const targetRotation = telemetry.gate_status === 'Open' ? -1.18 : telemetry.gate_status === 'Blocked' ? -0.22 : 0;
  const lightColor = telemetry.gate_status === 'Blocked' ? '#fbbf24' : telemetry.gate_status === 'Open' ? '#34d399' : '#38bdf8';

  useFrame((_, delta) => {
    if (!armRef.current) return;
    armRef.current.rotation.z = THREE.MathUtils.lerp(armRef.current.rotation.z, targetRotation, 1 - Math.exp(-delta * 5));
  });

  return (
    <group position={[3.45, -2.95, 1.1]} rotation={[0, -0.45, 0]}>
      <mesh position={[0, 0.42, 0]} castShadow>
        <boxGeometry args={[0.24, 0.84, 0.24]} />
        <meshStandardMaterial color="#27333a" roughness={0.52} metalness={0.72} />
      </mesh>
      <mesh position={[0, 0.88, 0.14]}>
        <sphereGeometry args={[0.06, 16, 12]} />
        <meshStandardMaterial color={lightColor} emissive={lightColor} emissiveIntensity={1.4} />
      </mesh>
      <group ref={armRef} position={[0.14, 0.82, 0]}>
        <mesh position={[0.82, 0, 0]} castShadow>
          <boxGeometry args={[1.65, 0.08, 0.08]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.42} metalness={0.2} />
        </mesh>
        {[-0.12, 0.28, 0.68, 1.08, 1.48].map((x) => (
          <mesh key={x} position={[x, 0.005, 0.045]}>
            <boxGeometry args={[0.18, 0.09, 0.02]} />
            <meshStandardMaterial color="#ef4444" roughness={0.5} />
          </mesh>
        ))}
      </group>
      <Text position={[0.68, 1.25, 0]} fontSize={0.12} color={lightColor} anchorX="center">
        PKG-GATE-01
      </Text>
      {telemetry.gate_status === 'Blocked' && <WarningBillboard label="BLOCKED" />}
    </group>
  );
}

function FacilityShell({ telemetry }: { telemetry: FacilityTelemetry }) {
  return (
    <group>
      <mesh position={[0, -3.02, 0.45]} receiveShadow>
        <boxGeometry args={[8.4, 0.05, 4.6]} />
        <meshStandardMaterial color="#1f2930" roughness={0.78} metalness={0.16} />
      </mesh>
      <mesh position={[0, 2.75, -0.88]} receiveShadow>
        <boxGeometry args={[7.4, 0.06, 2.65]} />
        <meshStandardMaterial color="#263139" roughness={0.72} metalness={0.12} />
      </mesh>
      <mesh position={[-3.85, -0.14, -0.92]} receiveShadow>
        <boxGeometry args={[0.07, 5.8, 2.6]} />
        <meshStandardMaterial color="#202a31" roughness={0.78} metalness={0.12} />
      </mesh>
      <mesh position={[3.85, -0.14, -0.92]} receiveShadow>
        <boxGeometry args={[0.07, 5.8, 2.6]} />
        <meshStandardMaterial color="#202a31" roughness={0.78} metalness={0.12} />
      </mesh>
      <FireExtinguisher telemetry={telemetry.fire} />
      <SmokeDetector telemetry={telemetry.fire} />
      <HvacVent telemetry={telemetry.hvac} />
      <ParkingGate telemetry={telemetry.parking} />
    </group>
  );
}

function SensorOverlay({ telemetry, events }: { telemetry: FacilityTelemetry; events: FacilityEvent[] }) {
  const criticalCount = events.filter((event) => event.severity === 'Critical').length;
  const warningCount = events.filter((event) => event.severity === 'Warning').length;

  return (
    <>
      <section className="sensor-overlay" aria-label="Realtime facility sensor values">
        <div className="overlay-header">
          <span className="live-dot" style={{ background: STATUS_COLOR[telemetry.elevator.status] }} />
          <span>Facility Twin</span>
        </div>
        <div className="kpi-grid">
          <article>
            <span>Critical</span>
            <strong className="critical-text">{criticalCount}</strong>
          </article>
          <article>
            <span>Warnings</span>
            <strong className="warning-text">{warningCount}</strong>
          </article>
        </div>
        <dl>
          <div>
            <dt>Elevator</dt>
            <dd>F{telemetry.elevator.current_floor} / {telemetry.elevator.status}</dd>
          </div>
          <div>
            <dt>Door</dt>
            <dd>{telemetry.elevator.door_status}</dd>
          </div>
          <div>
            <dt>Load</dt>
            <dd>{telemetry.elevator.load_weight} kg</dd>
          </div>
          <div>
            <dt>HVAC</dt>
            <dd>{telemetry.hvac.temperature.toFixed(1)} C</dd>
          </div>
          <div>
            <dt>Fire Battery</dt>
            <dd>{telemetry.fire.smoke_detector.battery_level}%</dd>
          </div>
          <div>
            <dt>Parking</dt>
            <dd>{telemetry.parking.gate_status}</dd>
          </div>
        </dl>
      </section>

      <aside className="event-panel" aria-label="Facility event log">
        <div className="event-panel-header">
          <span>Ontology Events</span>
          <strong>{events.length}</strong>
        </div>
        <div className="asset-list">
          {events.length === 0 ? (
            <div className="empty-event">No active incidents</div>
          ) : (
            events.map((event) => (
              <article key={event.id} className={`event-card ${event.severity.toLowerCase()}`}>
                <div>
                  <span>{event.system}</span>
                  <strong>{event.asset}</strong>
                </div>
                <p>{event.message}</p>
              </article>
            ))
          )}
        </div>
      </aside>
    </>
  );
}

export function ElevatorDigitalTwin({ modelUrl }: ElevatorDigitalTwinProps) {
  const telemetry = useMockFacilityTelemetry();
  const events = useMemo(() => buildFacilityEvents(telemetry), [telemetry]);
  const statusColor = telemetry.elevator.status === 'Critical' ? '#ef4444' : STATUS_COLOR[telemetry.elevator.status];

  return (
    <main className="twin-shell">
      <SensorOverlay telemetry={telemetry} events={events} />

      <Canvas
        shadows
        camera={{ position: [5.5, 4.8, 7.6], fov: 44 }}
        gl={{ antialias: true }}
        dpr={[1, 2]}
      >
        <color attach="background" args={['#11171b']} />
        <ambientLight intensity={0.38} />
        <directionalLight position={[4, 8, 5]} intensity={1.8} castShadow shadow-mapSize={[1024, 1024]} />
        <pointLight
          position={[0, (telemetry.elevator.current_floor - 1) * FLOOR_HEIGHT - 2.0, 1.45]}
          color={statusColor}
          intensity={telemetry.elevator.status === 'Critical' ? 5.2 : 2.1}
          distance={5.2}
        />

        <Suspense fallback={null}>
          <Environment preset="city" />
          <FacilityShell telemetry={telemetry} />
          <ElevatorSystem telemetry={telemetry.elevator} modelUrl={modelUrl} />
        </Suspense>

        <OrbitControls enablePan minDistance={5.2} maxDistance={13} target={[0, -0.2, 0]} />
      </Canvas>
    </main>
  );
}
