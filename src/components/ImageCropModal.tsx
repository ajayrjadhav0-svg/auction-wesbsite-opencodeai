import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Crop,
  ZoomIn,
  ZoomOut,
  RotateCw,
  RotateCcw,
  FlipHorizontal,
  Check,
  X,
  RefreshCw,
  Move,
  Upload,
  AlertCircle,
} from 'lucide-react';
import { PRESET_PLAYER_AVATARS } from '../data/presetAvatars';
import { compressImageFile, compressImageDataUri } from '../utils/imageUtils';
import { extractGoogleDriveFileId, normalizePhotoValue } from '../utils/photoUtils';

interface ImageCropModalProps {
  isOpen: boolean;
  imageSrc: string;
  onClose: () => void;
  onCropComplete: (croppedDataUrl: string) => void;
  title?: string;
}

const OUTPUT_SIZE = 450;
const DEFAULT_VIEWFINDER_SIZE = 260;

export const ImageCropModal: React.FC<ImageCropModalProps> = ({
  isOpen,
  imageSrc,
  onClose,
  onCropComplete,
  title = 'Crop & Adjust Player Photo',
}) => {
  const [activeImageSrc, setActiveImageSrc] = useState<string>('');
  const [naturalSize, setNaturalSize] = useState<{ width: number; height: number } | null>(null);
  const [viewfinderSize, setViewfinderSize] = useState<number>(DEFAULT_VIEWFINDER_SIZE);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [flipH, setFlipH] = useState(false);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [aspectShape, setAspectShape] = useState<'square' | 'circle'>('circle');
  const [isProcessing, setIsProcessing] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isLoadingExternal, setIsLoadingExternal] = useState(false);
  const [corsMode, setCorsMode] = useState<'anonymous' | 'none'>('anonymous');
  const [errorMsg, setErrorMsg] = useState('');
  const [previewNotice, setPreviewNotice] = useState('');
  const [reloadNonce, setReloadNonce] = useState(0);

  const containerRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragOriginRef = useRef<{ pointerId: number; startX: number; startY: number } | null>(null);
  const fallbackUrlsRef = useRef<string[]>([]);
  const fallbackIndexRef = useRef<number>(0);
  const initialExternalUrlRef = useRef<string>('');
  const serverRejectReasonRef = useRef<'private' | 'auth' | 'failed' | ''>('');

  const resetTransforms = useCallback(() => {
    setZoom(1);
    setRotation(0);
    setFlipH(false);
    setPan({ x: 0, y: 0 });
  }, []);

  // Track exact rendered viewfinder pixel size (260px mobile / 280px sm+)
  useEffect(() => {
    if (!isOpen) return;
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      if (el.clientWidth > 0) {
        setViewfinderSize(el.clientWidth);
      }
    };
    updateSize();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateSize);
      observer.observe(el);
      return () => observer.disconnect();
    }
  }, [isOpen]);

  // Load image source (proxying external/Google Drive URLs into same-origin data URIs so canvas export never fails)
  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    const rawSrc = (imageSrc || '').trim();
    const normalizedSrc = normalizePhotoValue(rawSrc).photoUrl || rawSrc;
    const initialSrc = normalizedSrc || (PRESET_PLAYER_AVATARS[0]?.dataUri ?? '');

    resetTransforms();
    setNaturalSize(null);
    setCorsMode('anonymous');
    setErrorMsg('');
    setPreviewNotice('');
    fallbackUrlsRef.current = [];
    fallbackIndexRef.current = 0;
    initialExternalUrlRef.current = initialSrc;
    serverRejectReasonRef.current = '';

    if (!/^https?:\/\//i.test(initialSrc)) {
      setActiveImageSrc(initialSrc);
      setIsLoadingExternal(false);
      return;
    }

    // External URL: fetch via server proxy so canvas.toDataURL() is never tainted by CORS
    setActiveImageSrc('');
    setIsLoadingExternal(true);

    (async () => {
      try {
        const token = (() => {
          try {
            return localStorage.getItem('cricket_auction_admin_token') || '';
          } catch {
            return '';
          }
        })();
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (token) headers['Authorization'] = `Bearer ${token}`;

        const res = await fetch('/api/import/fetch-photo', {
          method: 'POST',
          headers,
          body: JSON.stringify({ url: rawSrc || initialSrc }),
        });
        const data = await res.json().catch(() => null);
        if (cancelled) return;

        if (res.ok && data?.ok && typeof data.dataUri === 'string') {
          const compressed = await compressImageDataUri(data.dataUri, 800, 800, 0.9);
          if (!cancelled) {
            setActiveImageSrc(compressed);
          }
        } else {
          if (res.status === 401 || res.status === 403) {
            serverRejectReasonRef.current = 'auth';
          } else if (data?.reason === 'private') {
            serverRejectReasonRef.current = 'private';
          } else {
            serverRejectReasonRef.current = 'failed';
          }

          // Try CORS-friendly browser URLs first (lh3.googleusercontent.com often allows CORS);
          // handleImageError falls back to corsMode='none' if CORS is blocked.
          const driveId = extractGoogleDriveFileId(rawSrc || initialSrc);
          const candidates = driveId
            ? Array.from(
                new Set([
                  `https://lh3.googleusercontent.com/d/${driveId}=w1000`,
                  initialSrc,
                ])
              )
            : [initialSrc];
          fallbackUrlsRef.current = candidates;
          fallbackIndexRef.current = 0;
          setCorsMode('anonymous');
          setActiveImageSrc(candidates[0]);
        }
      } catch {
        if (!cancelled) {
          serverRejectReasonRef.current = 'failed';
          fallbackUrlsRef.current = [initialSrc];
          fallbackIndexRef.current = 0;
          setCorsMode('anonymous');
          setActiveImageSrc(initialSrc);
        }
      } finally {
        if (!cancelled) {
          setIsLoadingExternal(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isOpen, imageSrc, resetTransforms, reloadNonce]);

  // Handle local file upload inside the crop studio
  const handleLocalUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploading(true);
    setErrorMsg('');
    setPreviewNotice('');
    try {
      const dataUrl = await compressImageFile(file, 800, 800, 0.92);
      setNaturalSize(null);
      setActiveImageSrc(dataUrl);
      resetTransforms();
    } catch {
      setErrorMsg('Could not read the selected image file.');
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // Unified pointer drag (works smoothly for both mouse and touch, even outside box edges)
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragOriginRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX - pan.x,
      startY: e.clientY - pan.y,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const origin = dragOriginRef.current;
    if (!origin || origin.pointerId !== e.pointerId) return;
    setPan({
      x: e.clientX - origin.startX,
      y: e.clientY - origin.startY,
    });
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const origin = dragOriginRef.current;
    if (!origin || origin.pointerId !== e.pointerId) return;
    dragOriginRef.current = null;
    setIsDragging(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  // Mouse wheel zoom inside viewfinder
  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.1 : -0.1;
    setZoom((prev) => Math.min(3, Math.max(0.25, Number((prev + delta).toFixed(2)))));
  };

  const handleFitWhole = () => {
    if (!naturalSize || naturalSize.width <= 0 || naturalSize.height <= 0) {
      setZoom(1);
      setPan({ x: 0, y: 0 });
      return;
    }
    const minDim = Math.min(naturalSize.width, naturalSize.height);
    const maxDim = Math.max(naturalSize.width, naturalSize.height);
    const fitZoom = Math.max(0.25, Math.min(1, Number((minDim / maxDim).toFixed(2))));
    setZoom(fitZoom);
    setPan({ x: 0, y: 0 });
  };

  const handleImageLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    const w = img.naturalWidth || img.width || viewfinderSize;
    const h = img.naturalHeight || img.height || viewfinderSize;
    setNaturalSize({ width: w, height: h });

    const external = /^https?:\/\//i.test(activeImageSrc);
    if (!external || corsMode === 'anonymous') {
      setErrorMsg('');
      setPreviewNotice('');
    } else {
      // Photo is visibly loaded in the browser without CORS (e.g. via your Google session).
      // Never show a contradictory "cannot load / photo is private" error while the image is on screen.
      setErrorMsg('');
      if (serverRejectReasonRef.current === 'auth') {
        setPreviewNotice(
          'Admin session expired on the server (redeploy/restart) — exit Admin and sign in again to crop Google Drive links, or click Upload New Photo below.'
        );
      } else if (serverRejectReasonRef.current === 'private') {
        setPreviewNotice(
          'Preview loaded from your browser session, but Google Drive blocked server download (file is still Restricted). Make sure the individual photo file in Drive (not just the parent folder) is set to "Anyone with the link", then click Retry, or use Upload New Photo.'
        );
      } else {
        setPreviewNotice(
          'Preview loaded directly in browser, but server proxy could not download this Drive file. Click Retry, or use Upload New Photo below.'
        );
      }
    }
  };

  const handleImageError = () => {
    if (/^https?:\/\//i.test(activeImageSrc) && corsMode === 'anonymous') {
      const nextIdx = fallbackIndexRef.current + 1;
      if (nextIdx < fallbackUrlsRef.current.length) {
        fallbackIndexRef.current = nextIdx;
        setActiveImageSrc(fallbackUrlsRef.current[nextIdx]);
        return;
      }
      // All CORS candidates failed; retry initial URL without crossOrigin so preview still displays
      setCorsMode('none');
      if (initialExternalUrlRef.current && activeImageSrc !== initialExternalUrlRef.current) {
        setActiveImageSrc(initialExternalUrlRef.current);
      }
      return;
    }
    setNaturalSize(null);
    setPreviewNotice('');
    setErrorMsg(
      serverRejectReasonRef.current === 'private'
        ? 'This Google Drive photo is private. Set sharing to "Anyone with the link" or upload a new photo below.'
        : 'Unable to display this image. If it is a Google Drive link, ensure sharing is set to "Anyone with the link" or upload a photo.'
    );
  };

  // Compute exact cover dimensions inside the viewfinder so preview & canvas match 1:1
  const displayDimensions = (() => {
    if (!naturalSize || naturalSize.width <= 0 || naturalSize.height <= 0) {
      return { width: viewfinderSize, height: viewfinderSize };
    }
    const minDim = Math.min(naturalSize.width, naturalSize.height);
    const scale = viewfinderSize / minDim;
    return {
      width: naturalSize.width * scale,
      height: naturalSize.height * scale,
    };
  })();

  // Execute Canvas Crop using the exact same transform order as the CSS preview
  const handleApplyCrop = useCallback(() => {
    const img = imgRef.current;
    if (!img || !img.complete || (img.naturalWidth === 0 && img.width === 0)) {
      setErrorMsg('Please wait for the photo to finish loading before cropping.');
      return;
    }

    setIsProcessing(true);
    setErrorMsg('');

    try {
      const canvas = document.createElement('canvas');
      canvas.width = OUTPUT_SIZE;
      canvas.height = OUTPUT_SIZE;
      const ctx = canvas.getContext('2d');

      if (!ctx) {
        setErrorMsg('Canvas is unavailable in this browser.');
        setIsProcessing(false);
        return;
      }

      const naturalW = img.naturalWidth || img.width;
      const naturalH = img.naturalHeight || img.height;
      const currentVfSize = containerRef.current?.clientWidth || viewfinderSize || DEFAULT_VIEWFINDER_SIZE;
      const displayScale = OUTPUT_SIZE / currentVfSize;

      // White backdrop for transparent / zoomed-out borders
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);

      // Apply transforms in exact CSS order (left-to-right):
      // translate(pan) -> scale(zoom) -> rotate(rotation) -> scaleX(flipH)
      ctx.translate(
        OUTPUT_SIZE / 2 + pan.x * displayScale,
        OUTPUT_SIZE / 2 + pan.y * displayScale
      );
      ctx.scale(zoom, zoom);
      ctx.rotate((rotation * Math.PI) / 180);
      if (flipH) {
        ctx.scale(-1, 1);
      }

      const minDimension = Math.min(naturalW, naturalH);
      const baseScale = OUTPUT_SIZE / minDimension;
      const baseW = naturalW * baseScale;
      const baseH = naturalH * baseScale;

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, -baseW / 2, -baseH / 2, baseW, baseH);

      const croppedDataUrl = canvas.toDataURL('image/jpeg', 0.88);
      onCropComplete(croppedDataUrl);
      onClose();
    } catch (err) {
      console.error('Failed to crop image', err);
      const isSecurity = err instanceof DOMException && err.name === 'SecurityError';
      setPreviewNotice('');
      if (isSecurity && serverRejectReasonRef.current === 'auth') {
        setErrorMsg(
          'Cannot crop yet because your Admin session expired on the server. Exit Admin, sign in again, and reopen this photo — or click Upload New Photo below.'
        );
      } else {
        setErrorMsg(
          isSecurity
            ? 'Browser security blocked cropping this external Drive link because the server could not fetch it (check that the individual photo file in Drive is "Anyone with the link" or click Upload New Photo below).'
            : 'Could not crop this image. Please try uploading the photo directly.'
        );
      }
    } finally {
      setIsProcessing(false);
    }
  }, [zoom, rotation, flipH, pan, viewfinderSize, onCropComplete, onClose]);

  if (!isOpen) return null;

  const isExternalUrl = /^https?:\/\//i.test(activeImageSrc);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/75 backdrop-blur-md animate-in fade-in duration-200">
      <div
        className="relative w-full max-w-lg rounded-3xl bg-white border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[95vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-4 sm:p-5 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center text-indigo-400 shadow-inner">
              <Crop className="w-5 h-5" />
            </div>
            <div>
              <span className="text-[10px] font-black uppercase tracking-widest text-indigo-400 block">
                ADMIN PHOTO STUDIO
              </span>
              <h3 className="font-['Outfit'] font-extrabold text-base sm:text-lg text-white leading-tight">
                {title}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Viewfinder Area */}
        <div className="p-4 sm:p-6 bg-slate-900 flex flex-col items-center justify-center select-none">
          <div
            ref={containerRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerEnd}
            onPointerCancel={handlePointerEnd}
            onWheel={handleWheel}
            className="relative w-[260px] h-[260px] sm:w-[280px] sm:h-[280px] rounded-3xl overflow-hidden bg-slate-950 border-4 border-indigo-500/80 shadow-2xl cursor-grab active:cursor-grabbing flex items-center justify-center touch-none"
          >
            {/* Target Image being manipulated */}
            {activeImageSrc && (
              <img
                ref={imgRef}
                src={activeImageSrc}
                crossOrigin={isExternalUrl && corsMode === 'anonymous' ? 'anonymous' : undefined}
                referrerPolicy="no-referrer"
                alt="Crop target"
                draggable={false}
                onLoad={handleImageLoad}
                onError={handleImageError}
                style={{
                  width: `${displayDimensions.width}px`,
                  height: `${displayDimensions.height}px`,
                  maxWidth: 'none',
                  maxHeight: 'none',
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom}) rotate(${rotation}deg) scaleX(${
                    flipH ? -1 : 1
                  })`,
                  transition: isDragging ? 'none' : 'transform 0.08s ease-out',
                }}
                className="pointer-events-none shrink-0"
              />
            )}

            {/* Loading external image overlay */}
            {isLoadingExternal && (
              <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-slate-950/85 text-white gap-2">
                <RefreshCw className="w-6 h-6 text-indigo-400 animate-spin" />
                <span className="text-xs font-bold text-slate-200">Loading photo...</span>
              </div>
            )}

            {/* Viewfinder Guide Overlay */}
            <div
              className={`absolute inset-0 pointer-events-none z-10 border-2 border-dashed border-white/70 transition-all ${
                aspectShape === 'circle' ? 'rounded-full shadow-[0_0_0_9999px_rgba(2,6,23,0.45)]' : 'rounded-2xl'
              }`}
            />
            {/* Rule of thirds grid lines */}
            <div className="absolute inset-0 pointer-events-none z-10 grid grid-cols-3 grid-rows-3 opacity-25 border border-white/20">
              <div className="border-r border-b border-white" />
              <div className="border-r border-b border-white" />
              <div className="border-b border-white" />
              <div className="border-r border-b border-white" />
              <div className="border-r border-b border-white" />
              <div className="border-b border-white" />
              <div className="border-r border-white" />
              <div className="border-r border-white" />
              <div />
            </div>

            {/* Drag helper hint */}
            <div className="absolute bottom-2 left-1/2 -translate-x-1/2 z-20 px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-xs text-[10px] text-white/80 font-bold flex items-center gap-1.5 pointer-events-none whitespace-nowrap">
              <Move className="w-3 h-3 text-indigo-400" />
              <span>Drag to position • Scroll to zoom</span>
            </div>
          </div>

          {errorMsg && (
            <div className="w-full max-w-sm mt-3 px-3 py-2 rounded-xl bg-rose-500/15 border border-rose-400/40 text-rose-200 text-[11px] font-semibold flex items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
              {/^https?:\/\//i.test(imageSrc || '') && (
                <button
                  type="button"
                  onClick={() => setReloadNonce((n) => n + 1)}
                  className="px-2 py-1 rounded-lg bg-rose-500/30 hover:bg-rose-500/50 text-white text-[10px] font-bold shrink-0"
                >
                  Retry
                </button>
              )}
            </div>
          )}

          {!errorMsg && previewNotice && (
            <div className="w-full max-w-sm mt-3 px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-400/40 text-amber-200 text-[11px] font-semibold flex items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>{previewNotice}</span>
              </div>
              {/^https?:\/\//i.test(imageSrc || '') && (
                <button
                  type="button"
                  onClick={() => setReloadNonce((n) => n + 1)}
                  className="px-2 py-1 rounded-lg bg-amber-500/30 hover:bg-amber-500/50 text-white text-[10px] font-bold shrink-0"
                >
                  Retry
                </button>
              )}
            </div>
          )}

          {/* Quick upload or change photo controls */}
          <div className="w-full max-w-sm mt-3 pt-2 border-t border-slate-800 flex items-center justify-between gap-2 text-xs">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleLocalUpload}
              className="hidden"
              id="crop-modal-upload-input"
            />
            <label
              htmlFor="crop-modal-upload-input"
              className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-['Outfit'] font-bold text-[11px] flex items-center gap-1.5 cursor-pointer shadow-xs transition-colors"
            >
              <Upload className="w-3 h-3" />
              <span>{isUploading ? 'Loading...' : 'Upload New Photo'}</span>
            </label>

            {/* Preset avatars in crop modal */}
            <div className="flex items-center gap-1 overflow-x-auto py-0.5">
              <span className="text-[10px] text-slate-400 font-bold uppercase hidden sm:inline">Avatar:</span>
              {PRESET_PLAYER_AVATARS.slice(0, 5).map((av) => (
                <button
                  key={av.id}
                  type="button"
                  onClick={() => {
                    setNaturalSize(null);
                    setActiveImageSrc(av.dataUri);
                    setErrorMsg('');
                    setPreviewNotice('');
                    resetTransforms();
                  }}
                  className="w-6 h-6 rounded-md overflow-hidden border border-slate-700 hover:border-indigo-400 shrink-0 hover:scale-110 transition-transform"
                  title={av.label}
                >
                  <img src={av.dataUri} alt={av.label} className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Editing Controls Toolbar */}
        <div className="p-4 sm:p-5 bg-white space-y-4 text-xs overflow-y-auto">
          {/* Zoom Control */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-slate-700 font-bold gap-2 flex-wrap">
              <span className="flex items-center gap-1.5">
                <ZoomIn className="w-3.5 h-3.5 text-indigo-600" />
                <span>Zoom Scale: {Math.round(zoom * 100)}%</span>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleFitWhole}
                  className="px-2 py-0.5 rounded-md bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[11px] font-bold transition-colors"
                  title="Zoom out so the entire photo fits inside the frame"
                >
                  Fit Whole
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setZoom(1);
                    setPan({ x: 0, y: 0 });
                  }}
                  className="text-[11px] text-slate-500 hover:text-indigo-600 underline font-semibold"
                >
                  Fill Frame
                </button>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setZoom((prev) => Math.max(0.25, Number((prev - 0.15).toFixed(2))))}
                className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700"
                title="Zoom Out"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <input
                type="range"
                min="0.25"
                max="3"
                step="0.05"
                value={zoom}
                onChange={(e) => setZoom(parseFloat(e.target.value))}
                className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-indigo-600"
              />
              <button
                type="button"
                onClick={() => setZoom((prev) => Math.min(3, Number((prev + 0.15).toFixed(2))))}
                className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700"
                title="Zoom In"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Quick Rotation & Aspect Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setRotation((r) => (r - 90 + 360) % 360)}
                className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs flex items-center gap-1 transition-colors"
                title="Rotate 90 degrees CCW"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Rotate Left</span>
              </button>
              <button
                type="button"
                onClick={() => setRotation((r) => (r + 90) % 360)}
                className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs flex items-center gap-1 transition-colors"
                title="Rotate 90 degrees CW"
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span>Rotate Right</span>
              </button>
              <button
                type="button"
                onClick={() => setFlipH((f) => !f)}
                className={`p-1.5 rounded-xl border font-bold text-xs flex items-center transition-colors ${
                  flipH
                    ? 'bg-indigo-50 border-indigo-300 text-indigo-700'
                    : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
                }`}
                title="Mirror Horizontal"
              >
                <FlipHorizontal className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setAspectShape('circle')}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all ${
                  aspectShape === 'circle'
                    ? 'bg-white text-indigo-600 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Circular
              </button>
              <button
                type="button"
                onClick={() => setAspectShape('square')}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all ${
                  aspectShape === 'square'
                    ? 'bg-white text-indigo-600 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Square
              </button>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="pt-2 flex items-center justify-between gap-3 border-t border-slate-100">
            <button
              type="button"
              onClick={resetTransforms}
              className="px-3 py-2 rounded-xl text-slate-500 hover:text-slate-800 text-xs font-bold flex items-center gap-1.5 transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isProcessing || isLoadingExternal || !naturalSize}
                onClick={handleApplyCrop}
                className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold font-['Outfit'] flex items-center gap-1.5 shadow-md active:scale-95 transition-all"
              >
                <Check className="w-4 h-4" />
                <span>{isProcessing ? 'Cropping...' : 'Apply Crop'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
