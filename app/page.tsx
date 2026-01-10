'use client';

import React, { useState, useRef, useMemo, useEffect } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, ThreeEvent } from '@react-three/fiber';
import { 
  Environment, 
  Float, 
  ContactShadows, 
  PerspectiveCamera,
  Decal
} from '@react-three/drei';
import { ArrowUp } from 'lucide-react';
import { askPolymarket } from './actions'; // Import the Server Action

const BALL_COLOR = "#0a0a0a"; 

// --- HELPER: TEXTURE GENERATOR ---
function createDecalTexture(text: string): THREE.CanvasTexture {
  const size = 1024; 
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (!ctx) return new THREE.CanvasTexture(canvas);

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#000000cc'; 
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const isNumber = text === "8" || text === "";
  
  if (isNumber) {
    // Large font for "8" or the "..." loading state
    ctx.font = 'bold 750px Inter, sans-serif';
    ctx.fillText(text, size / 2, size / 2 + 60); 
  } else {
    let fontSize = 140; 
    const len = text.length;

    if (len <= 5) fontSize = 350; 
    else if (len <= 15) fontSize = 200; 
    else fontSize = 130; 
    
    ctx.font = `700 ${fontSize}px "Google Sans", sans-serif`;
    
    const words = text.split(' ');
    let line = '';
    const lines: string[] = [];
    const maxWidth = size * 0.85; 

    for (let n = 0; n < words.length; n++) {
      const testLine = line + words[n] + ' ';
      const metrics = ctx.measureText(testLine);
      if (metrics.width > maxWidth && n > 0) {
        lines.push(line);
        line = words[n] + ' ';
      } else {
        line = testLine;
      }
    }
    lines.push(line);

    const lineHeight = fontSize * 1.1;
    const totalHeight = lines.length * lineHeight;
    let startY = (size - totalHeight) / 2 + (lineHeight / 2);
    if (len <= 5) startY += 20;

    for (let i = 0; i < lines.length; i++) {
      ctx.fillText(lines[i].trim(), size / 2, startY);
      startY += lineHeight;
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 16; 
  return texture;
}

// --- COMPONENT: MAGIC BALL ---

interface MagicBallProps {
  isShaking: boolean;
  textToDisplay: string;
}

function MagicBall({ isShaking, textToDisplay }: MagicBallProps) {
  const meshRef = useRef<THREE.Mesh>(null);
  
  // -- STATE FOR INTERACTION --
  const isDragging = useRef(false);
  const previousPointer = useRef<{ x: number, y: number }>({ x: 0, y: 0 });
  const totalDragDistance = useRef(0);
  
  // -- PHYSICS STATE --
  const isRecentering = useRef(false);
  const isFreeSpinning = useRef(false);
  const angularVelocity = useRef({ x: 0, y: 0 }); 

  // -- REUSABLE OBJECTS --
  const targetQuaternion = useRef(new THREE.Quaternion()); 

  const [fontLoaded, setFontLoaded] = useState(false);

  useEffect(() => {
    document.fonts.load('700 100px "Google Sans"').then(() => {
      setFontLoaded(true);
    });
  }, []);

  const decalTexture = useMemo(() => {
    return createDecalTexture(textToDisplay);
  }, [textToDisplay, fontLoaded]);

  // --- INTERACTION HANDLERS ---

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    // @ts-ignore
    e.target.setPointerCapture(e.pointerId);

    isDragging.current = true;
    isRecentering.current = false;
    isFreeSpinning.current = false;
    angularVelocity.current = { x: 0, y: 0 }; 

    previousPointer.current = { x: e.clientX, y: e.clientY };
    totalDragDistance.current = 0;
  };

  const handlePointerMove = (e: ThreeEvent<PointerEvent>) => {
    if (!isDragging.current || !meshRef.current) return;

    const deltaX = e.clientX - previousPointer.current.x;
    const deltaY = e.clientY - previousPointer.current.y;

    totalDragDistance.current += Math.abs(deltaX) + Math.abs(deltaY);

    meshRef.current.rotation.y += deltaX * 0.005;
    meshRef.current.rotation.x += deltaY * 0.005;

    previousPointer.current = { x: e.clientX, y: e.clientY };
  };

  const handlePointerUp = (e: ThreeEvent<PointerEvent>) => {
    if (!isDragging.current || !meshRef.current) return;
    isDragging.current = false;
    // @ts-ignore
    e.target.releasePointerCapture(e.pointerId);

    if (totalDragDistance.current < 10) {
      // --- CLICK DETECTED ---
      const rotX = meshRef.current.rotation.x % (Math.PI * 2);
      const rotY = meshRef.current.rotation.y % (Math.PI * 2);
      const isCentered = Math.abs(rotX) < 0.5 && Math.abs(rotY) < 0.5;

      if (isCentered) {
        // FLICK
        isFreeSpinning.current = true;
        angularVelocity.current = {
            x: (Math.random() - 0.5) * 0.8,
            y: (Math.random() - 0.5) * 0.8
        };
      } else {
        // RECENTER
        isRecentering.current = true;
      }
    } 
  };

  // --- ANIMATION LOOP ---
  useFrame((state, delta) => {
    if (!meshRef.current) return;

    if (isShaking) {
      const shakeRot = 40; 
      const shakePos = 0.5; 
      
      meshRef.current.rotation.x += (Math.random() - 0.5) * shakeRot * delta;
      meshRef.current.rotation.y += (Math.random() - 0.5) * shakeRot * delta;
      meshRef.current.rotation.z += (Math.random() - 0.5) * shakeRot * delta;

      meshRef.current.position.x = (Math.random() - 0.5) * shakePos;
      meshRef.current.position.y = (Math.random() - 0.5) * shakePos;
      meshRef.current.position.z = (Math.random() - 0.5) * shakePos;
      
      isRecentering.current = true;
      isFreeSpinning.current = false; 
      return;
    }

    if (isDragging.current) return;

    if (isFreeSpinning.current) {
        meshRef.current.rotation.x += angularVelocity.current.x;
        meshRef.current.rotation.y += angularVelocity.current.y;

        const friction = 0.95; 
        angularVelocity.current.x *= friction;
        angularVelocity.current.y *= friction;

        if (Math.abs(angularVelocity.current.x) < 0.001 && Math.abs(angularVelocity.current.y) < 0.001) {
            isFreeSpinning.current = false;
        }
        return;
    }

    if (isRecentering.current) {
      const dampSpeed = 5;

      meshRef.current.position.x = THREE.MathUtils.lerp(meshRef.current.position.x, 0, delta * dampSpeed);
      meshRef.current.position.y = THREE.MathUtils.lerp(meshRef.current.position.y, 0, delta * dampSpeed);
      meshRef.current.position.z = THREE.MathUtils.lerp(meshRef.current.position.z, 0, delta * dampSpeed);

      meshRef.current.quaternion.slerp(targetQuaternion.current, delta * dampSpeed);

      const angleToTarget = meshRef.current.quaternion.angleTo(targetQuaternion.current);
      
      if (angleToTarget < 0.01) {
        isRecentering.current = false;
        meshRef.current.rotation.set(0, 0, 0);
      }
    }
  });

  return (
    <group>
      <mesh 
        ref={meshRef} 
        castShadow 
        receiveShadow
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp} 
        onPointerOver={() => document.body.style.cursor = 'grab'}
        onPointerOut={() => document.body.style.cursor = 'auto'}
      >
        <sphereGeometry args={[2, 64, 64]} />
        <meshPhysicalMaterial 
          color={BALL_COLOR} 
          roughness={0.4} 
          metalness={0.2}
          clearcoat={1} 
          clearcoatRoughness={0.1} 
        />

        <Decal 
          position={[0, 0, 2]} 
          rotation={[0, 0, 0]} 
          scale={2.2} 
          map={decalTexture}   
        />
      </mesh>
    </group>
  );
}

// --- SCENE COMPONENT ---

function Scene({ isShaking, textToDisplay }: MagicBallProps) {
  return (
    <>
      <PerspectiveCamera makeDefault position={[0, -1, 13]} fov={45} />
      <Environment preset="studio" blur={0.6} />
      <ambientLight intensity={0.5} />
      
      <spotLight 
        position={[10, 15, 10]} 
        angle={0.3} 
        penumbra={1} 
        intensity={200} 
        castShadow 
        shadow-bias={-0.0001}
      />
      
      <pointLight position={[-10, -5, -10]} intensity={100} color="#4040ff" />

      <Float 
        speed={isShaking ? 0 : 2} 
        rotationIntensity={isShaking ? 0 : 0.2} 
        floatIntensity={isShaking ? 0 : 0.5}
      >
        <MagicBall 
          isShaking={isShaking} 
          textToDisplay={textToDisplay} 
        />
      </Float>

      <ContactShadows 
        position={[0, -3, 0]} 
        opacity={0.5} 
        scale={12} 
        blur={2.5} 
        far={5} 
        color="#000000"
      />
    </>
  );
}

// --- MAIN PAGE COMPONENT ---

export default function MagicEightBallPage() {
  const [question, setQuestion] = useState("");
  const [displayText, setDisplayText] = useState("8");
  const [isShaking, setIsShaking] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim() || isShaking || isLoading) return;

    // 1. Start UI Animation
    setIsShaking(true);
    setIsLoading(true);
    
    // Set a "Thinking" state on the ball while we fetch
    // setDisplayText("8");

    // 2. Fetch Answer (Server Action)
    // We intentionally don't await immediately so the ball starts shaking first
    const answerPromise = askPolymarket(question);
    
    // Ensure shake lasts at least 1.5s for effect, even if API is instant
    const minTimePromise = new Promise(resolve => setTimeout(resolve, 1500));

    // Wait for both
    const [answer] = await Promise.all([answerPromise, minTimePromise]);

    // 3. Reveal
    setDisplayText(answer);
    setIsShaking(false);
    setIsLoading(false);
  };

  return (
    <div 
      className="relative w-full h-screen bg-gray-100 text-black overflow-hidden"
      style={{ fontFamily: '"Google Sans", sans-serif' }}
    >
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      <link href="https://fonts.googleapis.com/css2?family=Google+Sans:ital,opsz,wght@0,17..18,400..700;1,17..18,400..700&display=swap" rel="stylesheet" />
      
      <div className="absolute inset-0 z-0">
        <Canvas shadows dpr={[1, 2]}>
          <Scene 
            isShaking={isShaking} 
            textToDisplay={displayText} 
          />
        </Canvas>
      </div>

      <div className="absolute bottom-12 left-0 right-0 z-10 flex flex-col items-center justify-end pointer-events-none px-4">
        <form 
          onSubmit={handleAsk} 
          className="pointer-events-auto flex items-center gap-2 w-full max-w-lg bg-white/80 backdrop-blur-xl p-2 rounded-full shadow-2xl border border-white/50 transition-all focus-within:scale-105 hover:shadow-black/10"
        >
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask the magic 8 ball anything..."
            className="flex-1 bg-transparent px-6 py-4 text-lg outline-none placeholder:text-gray-500 text-gray-900 font-medium"
            disabled={isShaking || isLoading}
            style={{ fontFamily: 'inherit' }}
          />
          <button
            type="submit"
            disabled={isShaking || isLoading || !question.trim()}
            className="bg-black text-white p-4 rounded-full hover:bg-gray-800 disabled:opacity-50 disabled:hover:bg-black transition-all active:scale-95 flex items-center justify-center shadow-lg cursor-pointer pointer-events-auto"
          >
            {/* Show simple loading spinner or Arrow */}
            {isLoading ? (
               <div className="w-6 h-6 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            ) : (
               <ArrowUp size={24} strokeWidth={2.5}/>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}