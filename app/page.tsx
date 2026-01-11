"use client";

import React, { useState, useRef, useMemo, useEffect } from "react";
import * as THREE from "three";
import { Canvas, useFrame, ThreeEvent } from "@react-three/fiber";
import {
  Environment,
  Float,
  ContactShadows,
  PerspectiveCamera,
  Decal,
} from "@react-three/drei";
import {
  ArrowUp,
  ScrollText,
  Share,
  X,
  ExternalLink,
  TrendingUp,
  Search,
  Check,
  Download,
  Copy,
} from "lucide-react";
import { askPolymarket, ReportData } from "./actions";
import { generateShareImage } from "@/utils/generateShareImage";

const POLY_BLUE = "#2E5CFF";
const BALL_COLOR = "#0a0a0a";

function createDecalTexture(text: string): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return new THREE.CanvasTexture(canvas);

  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#000000cc";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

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
    const words = text.split(" ");
    let line = "";
    const lines: string[] = [];
    const maxWidth = size * 0.85;
    for (let n = 0; n < words.length; n++) {
      const testLine = line + words[n] + " ";
      const metrics = ctx.measureText(testLine);
      if (metrics.width > maxWidth && n > 0) {
        lines.push(line);
        line = words[n] + " ";
      } else {
        line = testLine;
      }
    }
    lines.push(line);
    const lineHeight = fontSize * 1.1;
    const totalHeight = lines.length * lineHeight;
    let startY = (size - totalHeight) / 2 + lineHeight / 2;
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

interface MagicBallProps {
  isShaking: boolean;
  textToDisplay: string;
}

function MagicBall({ isShaking, textToDisplay }: MagicBallProps) {
  const meshRef = useRef<THREE.Mesh>(null);
  const isDragging = useRef(false);
  const previousPointer = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const isRecentering = useRef(false);
  const isFreeSpinning = useRef(false);
  const angularVelocity = useRef({ x: 0, y: 0 });
  const targetQuaternion = useRef(new THREE.Quaternion());
  const [fontLoaded, setFontLoaded] = useState(false);

  useEffect(() => {
    document.fonts
      .load('700 100px "GoogleSans"')
      .then(() => setFontLoaded(true));
  }, []);

  const decalTexture = useMemo(
    () => createDecalTexture(textToDisplay),
    [textToDisplay, fontLoaded]
  );

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    e.target.setPointerCapture(e.pointerId);
    isDragging.current = true;
    isRecentering.current = false;
    isFreeSpinning.current = false;
    angularVelocity.current = { x: 0, y: 0 };
    previousPointer.current = { x: e.clientX, y: e.clientY };
  };

  const handlePointerMove = (e: ThreeEvent<PointerEvent>) => {
    if (!isDragging.current || !meshRef.current) return;
    const deltaX = e.clientX - previousPointer.current.x;
    const deltaY = e.clientY - previousPointer.current.y;
    meshRef.current.rotation.y += deltaX * 0.005;
    meshRef.current.rotation.x += deltaY * 0.005;
    previousPointer.current = { x: e.clientX, y: e.clientY };
  };

  const handlePointerUp = (e: ThreeEvent<PointerEvent>) => {
    if (!isDragging.current || !meshRef.current) return;
    isDragging.current = false;
    e.target.releasePointerCapture(e.pointerId);
    const rotX = meshRef.current.rotation.x % (Math.PI * 2);
    const rotY = meshRef.current.rotation.y % (Math.PI * 2);
    if (Math.abs(rotX) < 0.5 && Math.abs(rotY) < 0.5) {
      isFreeSpinning.current = true;
      angularVelocity.current = {
        x: (Math.random() - 0.5) * 0.8,
        y: (Math.random() - 0.5) * 0.8,
      };
    } else {
      isRecentering.current = true;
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
      meshRef.current.position.set(
        (Math.random() - 0.5) * shakePos,
        (Math.random() - 0.5) * shakePos,
        (Math.random() - 0.5) * shakePos
      );
      isRecentering.current = true;
      isFreeSpinning.current = false;
      return;
    }
    if (isDragging.current) return;
    if (isFreeSpinning.current) {
      meshRef.current.rotation.x += angularVelocity.current.x;
      meshRef.current.rotation.y += angularVelocity.current.y;
      angularVelocity.current.x *= 0.95;
      angularVelocity.current.y *= 0.95;
      if (Math.abs(angularVelocity.current.x) < 0.001)
        isFreeSpinning.current = false;
      return;
    }
    if (isRecentering.current) {
      meshRef.current.position.lerp(new THREE.Vector3(0, 0, 0), delta * 5);
      meshRef.current.quaternion.slerp(targetQuaternion.current, delta * 5);
      if (meshRef.current.quaternion.angleTo(targetQuaternion.current) < 0.01) {
        isRecentering.current = false;
        meshRef.current.rotation.set(0, 0, 0);
      }
    }
  });

  return (
    <mesh
      ref={meshRef}
      castShadow
      receiveShadow
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
      onPointerOver={() => (document.body.style.cursor = "grab")}
      onPointerOut={() => (document.body.style.cursor = "auto")}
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
  );
}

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
      <Float
        speed={isShaking ? 0 : 2}
        rotationIntensity={isShaking ? 0 : 0.2}
        floatIntensity={isShaking ? 0 : 0.5}
      >
        <MagicBall isShaking={isShaking} textToDisplay={textToDisplay} />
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

export default function MagicEightBallPage() {
  const [question, setQuestion] = useState("");
  const [displayText, setDisplayText] = useState("8");
  const [isShaking, setIsShaking] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [showActions, setShowActions] = useState(false);
  const [isReportOpen, setIsReportOpen] = useState(false);
  const [reportData, setReportData] = useState<ReportData | null>(null);

  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [shareImageBlob, setShareImageBlob] = useState<string | null>(null);
  const [isGeneratingImage, setIsGeneratingImage] = useState(false);

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim() || isShaking || isLoading) return;

    setShowActions(false);
    setIsShaking(true);
    setIsLoading(true);
    setReportData(null);
    setShareImageBlob(null);

    const reportPromise = askPolymarket(question);
    const minTimePromise = new Promise((resolve) => setTimeout(resolve, 1500));
    const [report] = await Promise.all([reportPromise, minTimePromise]);

    setDisplayText(report.answer);
    setReportData(report);
    setIsShaking(false);
    setIsLoading(false);
    setShowActions(true);
  };

  const handleShare = async () => {
    if (!reportData || isGeneratingImage) return;
    setIsGeneratingImage(true);

    try {
      const canvas = document.querySelector(
        "#canvas-container canvas"
      ) as HTMLCanvasElement;

      if (canvas) {
        const blob = await generateShareImage(canvas, reportData);

        if (blob) {
          try {
            await navigator.clipboard.write([
              new ClipboardItem({ "image/png": blob }),
            ]);
          } catch (e) {
            console.warn("Clipboard write failed", e);
          }

          const url = URL.createObjectURL(blob);
          setShareImageBlob(url);
          setIsShareModalOpen(true);
        }
      }
    } catch (e) {
      console.error("Share generation failed", e);
    } finally {
      setIsGeneratingImage(false);
    }
  };

  return (
    <div
      className="relative w-full h-screen bg-gray-100 text-black overflow-hidden"
      style={{ fontFamily: '"GoogleSans", sans-serif', fontWeight: 500 }}
    >
      <style jsx global>{`
        @font-face {
          font-family: "OpenSauce";
          src: url("/fonts/OpenSauce/OpenSauceOne-Medium.ttf")
            format("truetype");
          font-weight: 500;
          font-style: normal;
        }
        @font-face {
          font-family: "GoogleSans";
          src: url("/fonts/GoogleSans/GoogleSans-Medium.ttf") format("truetype");
          font-weight: 500;
          font-style: normal;
        }
        @font-face {
          font-family: "GoogleSans";
          src: url("/fonts/GoogleSans/GoogleSans-Bold.ttf") format("truetype");
          font-weight: 700;
          font-style: normal;
        }

        .thin-scrollbar::-webkit-scrollbar {
          width: 6px;
        }
        .thin-scrollbar::-webkit-scrollbar-track {
          background: transparent;
        }
        .thin-scrollbar::-webkit-scrollbar-thumb {
          background-color: rgba(0, 0, 0, 0.1);
          border-radius: 10px;
        }
        .thin-scrollbar::-webkit-scrollbar-thumb:hover {
          background-color: rgba(0, 0, 0, 0.3);
        }
      `}</style>

      {/* Canvas Container */}
      <div id="canvas-container" className="absolute inset-0 z-0">
        <Canvas shadows dpr={[1, 2]} gl={{ preserveDrawingBuffer: true }}>
          <Scene isShaking={isShaking} textToDisplay={displayText} />
        </Canvas>
      </div>

      {/* Report Modal Backdrop */}
      <div
        className={`fixed inset-0 bg-black/60 backdrop-blur-sm z-40 transition-opacity duration-500 ${
          isReportOpen
            ? "opacity-100 pointer-events-auto"
            : "opacity-0 pointer-events-none"
        }`}
        onClick={() => setIsReportOpen(false)}
      />

      {/* Report Modal */}
      <div
        className={`fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-white rounded-[2.5rem] shadow-2xl z-50 transition-all duration-500 cubic-bezier(0.32, 0.72, 0, 1) flex flex-col overflow-hidden ${
          isReportOpen
            ? "w-[60%] h-[80%] opacity-100 scale-100"
            : "w-[50%] h-[50%] opacity-0 scale-95 pointer-events-none"
        }`}
      >
        <div className="flex items-center justify-between p-6 border-b border-gray-100 bg-gray-50/50">
          <div>
            <h2 className="text-xl font-bold text-gray-900">Report</h2>
            <p className="text-sm text-gray-500">{reportData?.date}</p>
          </div>
          <button
            onClick={() => setIsReportOpen(false)}
            className="p-2 rounded-full bg-gray-100 hover:bg-gray-200 transition-colors cursor-pointer"
          >
            <X size={24} className="text-gray-600" />
          </button>
        </div>

        <div className="flex-1 p-8 overflow-y-auto flex flex-col gap-8 mr-1 thin-scrollbar">
          {reportData ? (
            <>
              <div className="grid grid-cols-3 gap-6">
                <div className="col-span-2 space-y-2">
                  <div className="flex items-center gap-2 text-gray-500 text-sm uppercase tracking-wider font-bold">
                    <Search size={14} /> User Query
                  </div>
                  <p className="text-2xl font-bold text-gray-900 leading-tight">
                    "{reportData.query}"
                  </p>
                </div>
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-gray-500 text-sm uppercase tracking-wider font-bold">
                    Keywords
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {reportData.keywords.length > 0 ? (
                      reportData.keywords.map((k, i) => (
                        <span
                          key={i}
                          className="px-3 py-1 bg-blue-100 text-blue-700 rounded-full text-sm font-semibold"
                        >
                          {k}
                        </span>
                      ))
                    ) : (
                      <p className="text-gray-400 text-sm italic">
                        Unable to extract keywords.
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <div className="h-px bg-gray-100 w-full" />

              <div className="grid grid-cols-2 gap-8">
                <div className="space-y-4">
                  <div className="flex items-center gap-2 text-gray-500 text-sm uppercase tracking-wider font-bold">
                    <TrendingUp size={14} /> Pulled Markets
                  </div>
                  {reportData.markets.length > 0 ? (
                    <div className="space-y-3">
                      {reportData.markets.map((m) => (
                        <a
                          key={m.id}
                          href={m.url}
                          target="_blank"
                          rel="noreferrer"
                          className="block p-4 rounded-xl border border-gray-100 hover:border-blue-200 hover:bg-blue-50/50 transition-all group"
                        >
                          <div className="flex justify-between items-start mb-2">
                            <span className="font-bold text-gray-800 text-sm line-clamp-2 leading-snug group-hover:text-blue-700">
                              {m.title}
                            </span>
                            <ExternalLink
                              size={14}
                              className="text-gray-400 group-hover:text-blue-500 flex-shrink-0 ml-2"
                            />
                          </div>

                          <div className="mt-3">
                            {m.isClosed ? (
                              <span className="font-bold text-xs text-gray-800 bg-gray-200 px-2 py-1 rounded">
                                Verdict: {m.winner}
                              </span>
                            ) : m.options && m.options.length > 0 ? (
                              <div className="flex flex-col gap-2">
                                {m.options.map((opt, i) => (
                                  <div
                                    key={i}
                                    className="flex justify-between items-center text-xs"
                                  >
                                    <span
                                      className="font-medium text-gray-700 truncate pr-2"
                                      style={{ maxWidth: "140px" }}
                                    >
                                      {opt.title}
                                    </span>
                                    <div className="flex gap-2 flex-shrink-0">
                                      <span className="bg-green-100 text-green-700 px-2 py-1 rounded font-semibold">
                                        Yes {opt.yesPrice}
                                      </span>
                                      <span className="bg-red-100 text-red-700 px-2 py-1 rounded font-semibold">
                                        No {opt.noPrice}
                                      </span>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <div className="flex items-center justify-between text-xs text-gray-500">
                                <div className="flex gap-2">
                                  {m.yesPrice && (
                                    <span className="bg-green-100 text-green-700 px-2 py-1 rounded font-semibold">
                                      {m.yesPrice}
                                    </span>
                                  )}
                                  {m.noPrice && (
                                    <span className="bg-red-100 text-red-700 px-2 py-1 rounded font-semibold">
                                      {m.noPrice}
                                    </span>
                                  )}
                                </div>
                                <span className="text-green-600 font-semibold">
                                  {m.status}
                                </span>
                              </div>
                            )}

                            {!m.isClosed &&
                              m.options &&
                              m.options.length > 0 && (
                                <div className="text-right mt-2">
                                  <span className="text-xs text-green-600 font-semibold">
                                    {m.status}
                                  </span>
                                </div>
                              )}
                          </div>
                        </a>
                      ))}
                    </div>
                  ) : (
                    <p className="text-gray-400 italic text-sm">
                      No relevant markets found.
                    </p>
                  )}
                </div>

                <div className="flex flex-col h-full">
                  <div className="flex items-center gap-2 text-gray-500 text-sm uppercase tracking-wider font-bold mb-4">
                    <ScrollText size={14} /> LLM Reasoning
                  </div>
                  <div className="bg-gray-50 p-6 rounded-2xl border border-gray-100 flex-1">
                    <p className="text-gray-700 leading-relaxed text-lg">
                      {reportData.reasoning}
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-auto pt-6 border-t border-gray-100 flex justify-end items-end">
                <div className="text-right">
                  <p className="text-gray-400 text-sm uppercase tracking-widest font-bold mb-1">
                    Final Verdict
                  </p>
                  <h1 className="text-6xl font-black text-transparent bg-clip-text bg-gradient-to-br from-blue-600 to-purple-600">
                    {reportData.verdict}
                  </h1>
                </div>
              </div>
            </>
          ) : (
            <div className="flex items-center justify-center h-full text-gray-400">
              No report data available.
            </div>
          )}
        </div>
      </div>

      {/* Share Preview Modal */}
      {isShareModalOpen && shareImageBlob && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/80 backdrop-blur-sm"
            onClick={() => setIsShareModalOpen(false)}
          />
          <div className="relative bg-white rounded-2xl overflow-hidden shadow-2xl max-w-3xl w-full flex flex-col animate-in fade-in zoom-in duration-300">
            <div className="p-4 border-b border-gray-100 flex justify-between items-center bg-gray-50">
              <h3 className="font-bold text-lg text-gray-800 flex items-center gap-2">
                <Check size={20} className="text-green-500" />
                Copied to clipboard!
              </h3>
              <button
                onClick={() => setIsShareModalOpen(false)}
                className="p-2 hover:bg-gray-200 rounded-full transition-colors cursor-pointer"
              >
                <X size={20} className="text-gray-500" />
              </button>
            </div>

            <div className="p-8 bg-gray-100 flex justify-center">
              <img
                src={shareImageBlob}
                alt="Share Preview"
                className="rounded-lg shadow-lg max-h-[60vh] object-contain border border-gray-200"
              />
            </div>

            <div className="p-4 bg-white border-t border-gray-100 flex justify-end gap-3">
              {/* <button
                onClick={() => setIsShareModalOpen(false)}
                className="px-4 py-2 text-gray-600 font-medium hover:bg-gray-100 rounded-lg transition-colors cursor-pointer"
              >
                Close
              </button> */}
              <a
                href={shareImageBlob}
                download={`polymarket-8ball-${Date.now()}.png`}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-lg flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Download size={18} />
                Download PNG
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Bottom Action Bar */}
      <div className="absolute bottom-12 left-0 right-0 z-10 flex flex-col items-center justify-end pointer-events-none px-4 gap-4">
        <div className="flex items-center gap-3 relative z-0">
          <div
            className={`transition-transform duration-500 cubic-bezier(0.34, 1.56, 0.64, 1) ${
              showActions && (reportData?.markets?.length || 0) > 0
                ? "translate-y-[-5px]"
                : "translate-y-[130%]"
            }`}
            style={{ transitionDelay: showActions ? "0ms" : "100ms" }}
          >
            <div className="group relative">
              <a
                href={
                  (reportData?.markets?.length || 0) > 0
                    ? reportData!.markets[0].url
                    : "#"
                }
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-start h-15 w-15 group-hover:w-[190px] bg-white rounded-full shadow-xl transition-all duration-700 ease-out overflow-hidden cursor-pointer"
                style={{
                  backgroundColor: POLY_BLUE,
                  fontFamily: '"OpenSauce", sans-serif',
                }}
              >
                <button
                  className="flex items-center justify-start h-15 w-15 group-hover:w-[190px] bg-white rounded-full shadow-xl pointer-events-auto transition-all duration-700 ease-out overflow-hidden cursor-pointer"
                  style={{
                    backgroundColor: POLY_BLUE,
                    fontFamily: '"OpenSauce", sans-serif',
                  }}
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
              </a>
            </div>
          </div>

          <div
            className={`transition-transform duration-500 cubic-bezier(0.34, 1.56, 0.64, 1) ${
              showActions ? "translate-y-[-5px]" : "translate-y-[130%]"
            }`}
            style={{ transitionDelay: showActions ? "50ms" : "50ms" }}
          >
            <div className="group relative">
              <button
                onClick={() => setIsReportOpen(true)}
                className="flex items-center justify-start h-15 w-15 group-hover:w-[185px] bg-white text-black border border-gray-200 rounded-full shadow-xl pointer-events-auto transition-all duration-700 ease-out overflow-hidden cursor-pointer"
                style={{
                  fontFamily: '"GoogleSans", sans-serif',
                  fontWeight: 500,
                }}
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

          <div
            className={`transition-transform duration-500 cubic-bezier(0.34, 1.56, 0.64, 1) ${
              showActions ? "translate-y-[-5px]" : "translate-y-[130%]"
            }`}
            style={{ transitionDelay: showActions ? "100ms" : "0ms" }}
          >
            <div className="group relative">
              <button
                onClick={handleShare}
                disabled={isGeneratingImage}
                className="flex items-center justify-start h-15 w-15 group-hover:w-[135px] bg-white text-black border border-gray-200 rounded-full shadow-xl pointer-events-auto transition-all duration-700 ease-out overflow-hidden cursor-pointer"
                style={{
                  fontFamily: '"GoogleSans", sans-serif',
                  fontWeight: 500,
                }}
              >
                <div className="absolute left-0 w-15 h-15 flex items-center justify-center flex-shrink-0">
                  <div className="w-10 h-10 relative overflow-hidden flex items-center justify-center">
                    {isGeneratingImage ? (
                      <div className="w-5 h-5 border-2 border-gray-300 border-t-blue-600 rounded-full animate-spin" />
                    ) : (
                      <Share className="transform scale-[1.2]" />
                    )}
                  </div>
                </div>

                <span className="pl-15 text-lg whitespace-nowrap pr-4">
                  Share
                </span>
              </button>
            </div>
          </div>
        </div>

        <form
          onSubmit={handleAsk}
          className="pointer-events-auto relative z-20 flex items-center gap-2 w-full max-w-2xl bg-white p-2 rounded-full shadow-2xl border border-white/50 transition-all hover:shadow-black/10"
        >
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask the magic 8 ball anything..."
            className="flex-1 bg-transparent px-6 py-4 text-lg outline-none placeholder:text-gray-500 text-gray-900"
            disabled={isShaking || isLoading}
            style={{ fontFamily: '"GoogleSans", sans-serif', fontWeight: 500 }}
          />

          <button
            type="submit"
            disabled={isShaking || isLoading || !question.trim()}
            className="w-14 h-14 rounded-full flex items-center justify-center transition-all active:scale-95 disabled:opacity-50 disabled:active:scale-100 bg-black hover:bg-gray-800 cursor-pointer shadow-md"
          >
            {isLoading ? (
              <div className="w-6 h-6 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            ) : (
              <ArrowUp size={26} color="white" strokeWidth={3} />
            )}
          </button>
        </form>
      </div>{" "}
    </div>
  );
}