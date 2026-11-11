"use client";

import { useEffect, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { MeshDistortMaterial, Sphere } from '@react-three/drei';
import type { Mesh } from 'three';
import styles from './workflow-effects.module.css';

function Orb({ onFailure }: { onFailure: () => void }) {
  const mesh = useRef<Mesh>(null);
  const { gl } = useThree();
  useEffect(() => {
    const canvas = gl.domElement;
    const lost = (event: Event) => { event.preventDefault(); onFailure(); };
    canvas.addEventListener('webglcontextlost', lost);
    return () => canvas.removeEventListener('webglcontextlost', lost);
  }, [gl, onFailure]);
  useFrame((_, delta) => {
    if (mesh.current) mesh.current.rotation.y += Math.min(delta, 0.05) * 0.12;
  });
  return <>
    <ambientLight intensity={1.5} />
    <directionalLight position={[-3, 4, 4]} intensity={4} color="#f5efff" />
    <directionalLight position={[3, -1, 2]} intensity={2} color="#b5d9ff" />
    <pointLight position={[-2, -2, 1]} intensity={8} color="#c0a0ff" />
    <Sphere ref={mesh} args={[1, 40, 32]} rotation={[0.2, 0, -0.25]}>
      <MeshDistortMaterial color="#8060e8" roughness={0.22} metalness={0.35}
        distort={0.22} speed={0.35} />
    </Sphere>
  </>;
}

export default function WorkflowOrb({ onFailure }: { onFailure: () => void }) {
  return <div className={styles.scene}>
    <Canvas dpr={1} camera={{ position: [0, 0, 4.1], fov: 38 }}
      gl={{ alpha: true, antialias: false, powerPreference: 'low-power' }}
      fallback={null} style={{ pointerEvents: 'none' }}>
      <Orb onFailure={onFailure} />
    </Canvas>
  </div>;
}
