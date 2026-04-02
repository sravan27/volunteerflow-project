'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import jsQR from 'jsqr';
import { Camera, CameraOff } from 'lucide-react';

interface Props {
  onScan: (token: string) => void;
  active: boolean;
}

export default function QRScanner({ onScan, active }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number>(0);
  const [error, setError] = useState<string | null>(null);
  const [cameraOn, setCameraOn] = useState(false);

  const stopCamera = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraOn(false);
  }, []);

  const startCamera = useCallback(async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraOn(true);
    } catch (err) {
      const msg =
        err instanceof DOMException && err.name === 'NotAllowedError'
          ? 'Camera permission denied. Allow camera access and try again.'
          : 'Could not start camera.';
      setError(msg);
    }
  }, []);

  // Scan loop
  useEffect(() => {
    if (!cameraOn || !active) return;

    function tick() {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || video.readyState !== video.HAVE_ENOUGH_DATA) {
        rafRef.current = requestAnimationFrame(tick);
        return;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = jsQR(imageData.data, imageData.width, imageData.height, {
        inversionAttempts: 'dontInvert',
      });
      if (code?.data) {
        // Extract token from URL or use raw value
        const raw = code.data.trim();
        let token = raw;
        try {
          const url = new URL(raw);
          const parts = url.pathname.split('/').filter(Boolean);
          // Expect .../checkin/<token> or last segment
          token = parts[parts.length - 1] ?? raw;
        } catch {
          // raw is already the token
        }
        onScan(token);
        return; // stop loop after scan
      }
      rafRef.current = requestAnimationFrame(tick);
    }

    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [cameraOn, active, onScan]);

  // Auto-start when active
  useEffect(() => {
    if (active) {
      startCamera();
    } else {
      stopCamera();
    }
    return () => stopCamera();
  }, [active, startCamera, stopCamera]);

  return (
    <div className="flex flex-col items-center gap-4">
      {/* Viewfinder */}
      <div className="relative w-full overflow-hidden rounded-2xl bg-gray-900 aspect-square max-w-xs mx-auto">
        <video
          ref={videoRef}
          className="h-full w-full object-cover"
          playsInline
          muted
        />
        {/* Scan frame overlay */}
        {cameraOn && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="h-48 w-48 rounded-lg border-2 border-white/60" />
          </div>
        )}
        {!cameraOn && !error && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white">
            <Camera className="h-10 w-10 opacity-50" />
            <p className="text-sm opacity-50">Starting camera…</p>
          </div>
        )}
        {error && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-gray-900 px-6 text-center text-white">
            <CameraOff className="h-10 w-10 text-red-400" />
            <p className="text-sm text-red-300">{error}</p>
            <button
              onClick={startCamera}
              className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold"
            >
              Retry
            </button>
          </div>
        )}
      </div>

      {/* Hidden canvas for frame processing */}
      <canvas ref={canvasRef} className="hidden" />

      <p className="text-center text-xs text-gray-500">
        Point your camera at the event QR code
      </p>
    </div>
  );
}
