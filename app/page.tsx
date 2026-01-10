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
import { ArrowUp, ScrollText, Share } from 'lucide-react';
import { askPolymarket } from './actions'; 

// --- BRAND CONSTANTS ---
const POLY_BLUE = "#2E5CFF"; 
const BALL_COLOR = "#0a0a0a"; 
const PULL_N_MARKETS = 10; 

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
    ctx.font = '700 750px "GoogleSans", sans-serif';
    ctx.fillText(text, size / 2, size / 2 + 60); 
  } else {
    let fontSize = 140; 
    const len = text.length;

    if (len <= 5) fontSize = 350; 
    else if (len <= 15) fontSize = 200; 
    else fontSize = 130; 
    
    ctx.font = `700 ${fontSize}px "GoogleSans", sans-serif`;
    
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
  const isDragging = useRef(false);
  const previousPointer = useRef<{ x: number, y: number }>({ x: 0, y: 0 });
  const totalDragDistance = useRef(0);
  const isRecentering = useRef(false);
  const isFreeSpinning = useRef(false);
  const angularVelocity = useRef({ x: 0, y: 0 }); 
  const targetQuaternion = useRef(new THREE.Quaternion()); 
  const [fontLoaded, setFontLoaded] = useState(false);

  useEffect(() => {
    document.fonts.load('700 100px "GoogleSans"').then(() => {
      setFontLoaded(true);
    });
  }, []);

  const decalTexture = useMemo(() => {
    return createDecalTexture(textToDisplay);
  }, [textToDisplay, fontLoaded]);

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
      const rotX = meshRef.current.rotation.x % (Math.PI * 2);
      const rotY = meshRef.current.rotation.y % (Math.PI * 2);
      const isCentered = Math.abs(rotX) < 0.5 && Math.abs(rotY) < 0.5;
      if (isCentered) {
        isFreeSpinning.current = true;
        angularVelocity.current = {
            x: (Math.random() - 0.5) * 0.8,
            y: (Math.random() - 0.5) * 0.8
        };
      } else {
        isRecentering.current = true;
      }
    } 
  };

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
        <Decal position={[0, 0, 2]} rotation={[0, 0, 0]} scale={2.2} map={decalTexture} />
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
      <spotLight position={[10, 15, 10]} angle={0.3} penumbra={1} intensity={200} castShadow shadow-bias={-0.0001} />
      <Float speed={isShaking ? 0 : 2} rotationIntensity={isShaking ? 0 : 0.2} floatIntensity={isShaking ? 0 : 0.5}>
        <MagicBall isShaking={isShaking} textToDisplay={textToDisplay} />
      </Float>
      <ContactShadows position={[0, -3, 0]} opacity={0.5} scale={12} blur={2.5} far={5} color="#000000" />
    </>
  );
}

// --- MAIN PAGE COMPONENT ---

export default function MagicEightBallPage() {
  const [question, setQuestion] = useState("");
  const [displayText, setDisplayText] = useState("8");
  const [isShaking, setIsShaking] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [showActions, setShowActions] = useState(false);

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim() || isShaking || isLoading) return;

    setShowActions(false);
    setIsShaking(true);
    setIsLoading(true);
    
    const answerPromise = askPolymarket(question, PULL_N_MARKETS);
    const minTimePromise = new Promise(resolve => setTimeout(resolve, 1500));
    const [answer] = await Promise.all([answerPromise, minTimePromise]);

    setDisplayText(answer);
    setIsShaking(false);
    setIsLoading(false);
    setShowActions(true); 
  };

  return (
    <div 
      className="relative w-full h-screen bg-gray-100 text-black overflow-hidden"
      style={{ fontFamily: '"GoogleSans", sans-serif', fontWeight: 500 }}
    >
      <style jsx global>{`
        @font-face {
          font-family: 'OpenSauce';
          src: url('/fonts/OpenSauce/OpenSauceOne-Medium.ttf') format('truetype');
          font-weight: 500;
          font-style: normal;
        }
        @font-face {
          font-family: 'GoogleSans';
          src: url('/fonts/GoogleSans/GoogleSans-Medium.ttf') format('truetype');
          font-weight: 500;
          font-style: normal;
        }
        @font-face {
          font-family: 'GoogleSans';
          src: url('/fonts/GoogleSans/GoogleSans-Bold.ttf') format('truetype');
          font-weight: 700;
          font-style: normal;
        }
      `}</style>
      
      <div className="absolute inset-0 z-0">
        <Canvas shadows dpr={[1, 2]}>
          <Scene isShaking={isShaking} textToDisplay={displayText} />
        </Canvas>
      </div>

      <div className="absolute bottom-12 left-0 right-0 z-10 flex flex-col items-center justify-end pointer-events-none px-4 gap-4">
        
        {/* FLOATING ACTION BUTTONS CONTAINER */}
        <div className="flex items-center gap-3 relative z-0">
            
            {/* POLYMARKET BUTTON */}
            <div 
                className={`transition-transform duration-500 cubic-bezier(0.34, 1.56, 0.64, 1) ${
                    showActions 
                    ? 'translate-y-[-5px]' 
                    : 'translate-y-[130%]'
                }`}
                style={{ transitionDelay: showActions ? '0ms' : '100ms' }}
            >
                <div className="group relative">
                    <button 
                        className="flex items-center justify-start h-15 w-15 group-hover:w-[190px] bg-white rounded-full shadow-xl pointer-events-auto transition-all duration-700 ease-out overflow-hidden cursor-pointer"
                        style={{ backgroundColor: POLY_BLUE, fontFamily: '"OpenSauce", sans-serif' }}
                    >
                        <div className="absolute left-0 w-15 h-15 flex items-center justify-center flex-shrink-0">
                           <div className="w-10 h-10 relative overflow-hidden">
                             <img 
                                src="https://polymarket.com/images/brand/icon-white.png" 
                                alt="Polymarket Logo" 
                                className="w-full h-full object-cover transform scale-[1]" 
                             />
                           </div>
                        </div>
                        <span className="pl-15 text-white text-lg whitespace-nowrap pr-4">
                            Polymarket
                        </span>
                    </button>
                </div>
            </div>

            {/* REPORT BUTTON */}
            <div 
                className={`transition-transform duration-500 cubic-bezier(0.34, 1.56, 0.64, 1) ${
                    showActions 
                    ? 'translate-y-[-5px]' 
                    : 'translate-y-[130%]'
                }`}
                style={{ transitionDelay: showActions ? '50ms' : '50ms' }}
            >
                <div className="group relative">
                    <button 
                        className="flex items-center justify-start h-15 w-15 group-hover:w-[185px] bg-white text-black border border-gray-200 rounded-full shadow-xl pointer-events-auto transition-all duration-700 ease-out overflow-hidden cursor-pointer"
                        style={{ fontFamily: '"GoogleSans", sans-serif', fontWeight: 500 }}
                    >
                        <div className="absolute left-0 w-15 h-15 flex items-center justify-center flex-shrink-0">
                            <div className="w-10 h-10 relative overflow-hidden flex items-center justify-center">
                                <ScrollText className="transform scale-[1.2]" />
                            </div>
                        </div>
                        <span className="pl-15 text-lg whitespace-nowrap pr-4">
                            Read Report
                        </span>
                    </button>
                </div>
            </div>

            {/* SHARE BUTTON */}
            <div 
                className={`transition-transform duration-500 cubic-bezier(0.34, 1.56, 0.64, 1) ${
                    showActions 
                    ? 'translate-y-[-5px]' 
                    : 'translate-y-[130%]'
                }`}
                style={{ transitionDelay: showActions ? '100ms' : '0ms' }}
            >
                <div className="group relative">
                    <button 
                        className="flex items-center justify-start h-15 w-15 group-hover:w-[135px] bg-white text-black border border-gray-200 rounded-full shadow-xl pointer-events-auto transition-all duration-700 ease-out overflow-hidden cursor-pointer"
                        style={{ fontFamily: '"GoogleSans", sans-serif', fontWeight: 500 }}
                    >
                        <div className="absolute left-0 w-15 h-15 flex items-center justify-center flex-shrink-0">
                            <div className="w-10 h-10 relative overflow-hidden flex items-center justify-center">
                                <Share className="transform scale-[1.2]" />
                            </div>
                        </div>
                        <span className="pl-15 text-lg whitespace-nowrap pr-4">
                            Share
                        </span>
                    </button>
                </div>
            </div>

        </div>

        {/* INPUT FORM */}
        <form 
          onSubmit={handleAsk} 
          className="pointer-events-auto relative z-20 flex items-center gap-2 w-full max-w-2xl bg-white p-2 rounded-full shadow-2xl border border-white/50 transition-all"
        >
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask the magic 8 ball a yes or no question..."
            className="flex-1 bg-transparent px-6 py-4 text-lg outline-none placeholder:text-gray-500 text-gray-900"
            disabled={isShaking || isLoading}
            style={{ fontFamily: '"GoogleSans", sans-serif', fontWeight: 500 }}
          />
          <button
            type="submit"
            disabled={isShaking || isLoading || !question.trim()}
            className="bg-black text-white p-4 rounded-full hover:bg-gray-800 disabled:opacity-50 disabled:hover:bg-black transition-all active:scale-95 flex items-center justify-center shadow-lg cursor-pointer pointer-events-auto"
          >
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