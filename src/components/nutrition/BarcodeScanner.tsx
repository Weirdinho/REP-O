import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Camera, CameraOff, Flashlight, FlashlightOff, Keyboard, Loader2, ScanLine, Search } from 'lucide-react';
import { normalizeBarcode, type NormalizedBarcode } from '../../utils/barcode';
import { DuplicateGuard, classifyCameraError, validateBarcodeInput, type CameraProblem } from '../../utils/barcodeClient';
import { BTN_GHOST, BTN_PRIMARY, CARD, INPUT, MUTED } from './ui';

type Phase = 'intro' | 'starting' | 'scanning' | CameraProblem;

const WANTED_FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];

interface DetectorLike {
  detect(src: CanvasImageSource): Promise<Array<{ rawValue: string; format: string }>>;
}

const PROBLEMS: Record<CameraProblem, { title: string; body: string; retry: boolean }> = {
  denied: {
    title: 'Camera access is blocked',
    body: 'Allow the camera for this site: tap the lock or camera icon in the address bar, set Camera to Allow, then try again. On iPhone, check Settings > Safari > Camera. You can also type the barcode instead.',
    retry: true,
  },
  'no-camera': {
    title: 'No camera found',
    body: 'This device does not seem to have a usable camera. You can type the barcode digits instead.',
    retry: true,
  },
  'in-use': {
    title: 'The camera is busy',
    body: 'Another app or browser tab may be using the camera. Close it and try again, or type the barcode instead.',
    retry: true,
  },
  insecure: {
    title: 'Camera needs a secure connection',
    body: 'Browsers only allow camera access on secure (https) pages. Open REPWISE over https, or type the barcode instead.',
    retry: false,
  },
  unsupported: {
    title: 'Scanning is not supported here',
    body: 'This browser cannot open the camera for scanning. You can type the barcode digits instead.',
    retry: false,
  },
  other: {
    title: 'Could not start the camera',
    body: 'Something went wrong opening the camera. Try again, or type the barcode instead.',
    retry: true,
  },
};

/**
 * Live camera scanner. Uses the native BarcodeDetector when present, else @zxing/browser (loaded on demand).
 * Every camera track is stopped when the scanner is closed, errors, finds a code, or unmounts.
 */
export const ScannerView: React.FC<{ onCode: (code: NormalizedBarcode) => void; onManual: () => void }> = ({ onCode, onManual }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const stopRef = useRef<() => void>(() => undefined);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const guardRef = useRef(new DuplicateGuard(1500));
  const onCodeRef = useRef(onCode);
  onCodeRef.current = onCode;
  const [phase, setPhase] = useState<Phase>('intro');
  const [torchAvailable, setTorchAvailable] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [hint, setHint] = useState('');
  const mounted = useRef(true);

  const stop = useCallback(() => {
    stopRef.current();
    stopRef.current = () => undefined;
    trackRef.current = null;
  }, []);

  const start = useCallback(async () => {
    stop();
    guardRef.current.reset();
    setHint('');
    setTorchAvailable(false);
    setTorchOn(false);
    if (typeof window === 'undefined' || !window.isSecureContext) return setPhase('insecure');
    if (!navigator.mediaDevices?.getUserMedia) return setPhase('unsupported');
    setPhase('starting');

    let cancelled = false;
    let stream: MediaStream | null = null;
    let timer: number | undefined;
    let controls: { stop: () => void } | undefined;
    const cleanup = () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
      try {
        controls?.stop();
      } catch {
        /* already stopped */
      }
      stream?.getTracks().forEach((t) => t.stop());
      const v = videoRef.current;
      if (v) {
        try {
          v.pause();
        } catch {
          /* ignore */
        }
        v.srcObject = null;
      }
    };
    stopRef.current = cleanup;

    const handle = (raw: string, format: string) => {
      if (cancelled || !raw) return;
      if (!guardRef.current.accept(raw, Date.now())) return;
      const norm = normalizeBarcode(raw, format);
      if (!norm) {
        setHint(`Read ${raw.slice(0, 20)} but it is not a valid product barcode. Hold steady and try again.`);
        return;
      }
      try {
        navigator.vibrate?.(60);
      } catch {
        /* not supported */
      }
      stop();
      onCodeRef.current(norm);
    };

    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
    } catch (err) {
      if (!cancelled && mounted.current) setPhase(classifyCameraError(err));
      return;
    }
    if (cancelled || !mounted.current) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    const track = stream.getVideoTracks()[0];
    trackRef.current = track ?? null;
    if (track) {
      track.addEventListener('ended', () => {
        if (!cancelled && mounted.current) {
          cleanup();
          setPhase('in-use');
        }
      });
      try {
        const caps = (track.getCapabilities?.() ?? {}) as { torch?: boolean };
        setTorchAvailable(Boolean(caps.torch));
      } catch {
        setTorchAvailable(false);
      }
    }

    try {
      // Prefer the native detector: fast, no extra download.
      const BD = (window as unknown as { BarcodeDetector?: { new (o: { formats: string[] }): DetectorLike; getSupportedFormats?: () => Promise<string[]> } }).BarcodeDetector;
      let detector: DetectorLike | null = null;
      if (BD) {
        try {
          const supported = (await BD.getSupportedFormats?.()) ?? [];
          const formats = WANTED_FORMATS.filter((f) => supported.length === 0 || supported.includes(f));
          if (formats.length) detector = new BD({ formats });
        } catch {
          detector = null;
        }
      }
      const video = videoRef.current;
      if (!video) throw new Error('no video element');

      if (detector) {
        video.srcObject = stream;
        await video.play();
        if (cancelled) return;
        setPhase('scanning');
        const det = detector;
        const tick = async () => {
          if (cancelled) return;
          try {
            if (video.readyState >= 2) {
              const found = await det.detect(video);
              for (const f of found) handle(f.rawValue, f.format);
            }
          } catch {
            /* a failed frame is fine, try the next one */
          }
          if (!cancelled) timer = window.setTimeout(tick, 150);
        };
        void tick();
      } else {
        const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([import('@zxing/browser'), import('@zxing/library')]);
        if (cancelled) return;
        const hints = new Map<number, unknown>();
        hints.set(DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E]);
        hints.set(DecodeHintType.TRY_HARDER, true);
        const reader = new BrowserMultiFormatReader(hints as never, { delayBetweenScanAttempts: 150 });
        controls = await reader.decodeFromStream(stream, video, (result) => {
          if (result) handle(result.getText(), BarcodeFormat[result.getBarcodeFormat()] ?? '');
        });
        if (cancelled) {
          cleanup();
          return;
        }
        setPhase('scanning');
      }
    } catch (err) {
      cleanup();
      if (mounted.current) setPhase(classifyCameraError(err) === 'other' ? 'other' : classifyCameraError(err));
    }
  }, [stop]);

  // If the camera permission was already granted there is nothing to explain: open straight away.
  useEffect(() => {
    mounted.current = true;
    let off = false;
    (async () => {
      try {
        const status = await navigator.permissions?.query({ name: 'camera' as PermissionName });
        if (off || !status) return;
        if (status.state === 'granted') void start();
        else if (status.state === 'denied') setPhase('denied');
      } catch {
        /* Permissions API for camera is not available everywhere */
      }
    })();
    return () => {
      off = true;
      mounted.current = false;
      stop();
    };
  }, [start, stop]);

  const toggleTorch = async () => {
    const track = trackRef.current;
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      setTorchOn(next);
    } catch {
      setTorchAvailable(false);
    }
  };

  const active = phase === 'starting' || phase === 'scanning';
  const problem = phase in PROBLEMS ? PROBLEMS[phase as CameraProblem] : null;

  return (
    <div className="space-y-4">
      <div className={`${active ? '' : 'hidden'} space-y-3`}>
        <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-black" data-testid="scanner-viewfinder">
          <video ref={videoRef} playsInline muted autoPlay className="h-full w-full object-cover" aria-label="Camera preview" />
          {phase === 'starting' && (
            <div className="absolute inset-0 flex items-center justify-center gap-2 bg-black/60 text-sm text-white" role="status">
              <Loader2 className="h-4 w-4 animate-spin" /> Opening camera…
            </div>
          )}
          {/* Viewfinder frame */}
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden="true">
            <div className="relative h-[46%] w-[78%] rounded-xl shadow-[0_0_0_999px_rgba(0,0,0,0.45)]">
              {['left-0 top-0 border-l-4 border-t-4 rounded-tl-xl', 'right-0 top-0 border-r-4 border-t-4 rounded-tr-xl', 'left-0 bottom-0 border-l-4 border-b-4 rounded-bl-xl', 'right-0 bottom-0 border-r-4 border-b-4 rounded-br-xl'].map((c) => (
                <span key={c} className={`absolute h-6 w-6 border-[#B7F36B] ${c}`} />
              ))}
              {phase === 'scanning' && <span className="absolute inset-x-3 top-1/2 h-0.5 -translate-y-1/2 bg-[#B7F36B]/80 motion-safe:animate-pulse" />}
            </div>
          </div>
          {torchAvailable && (
            <button
              type="button"
              onClick={toggleTorch}
              aria-pressed={torchOn}
              aria-label={torchOn ? 'Turn torch off' : 'Turn torch on'}
              className="absolute right-3 top-3 inline-flex h-11 w-11 items-center justify-center rounded-full bg-black/60 text-white focus-visible:outline-2 focus-visible:outline-[#B7F36B]"
            >
              {torchOn ? <Flashlight className="h-5 w-5 text-[#B7F36B]" /> : <FlashlightOff className="h-5 w-5" />}
            </button>
          )}
        </div>
        <p className={`text-center text-xs ${MUTED}`} role="status" aria-live="polite">
          {hint || 'Point the camera at the barcode and hold steady, about 10–20 cm away.'}
        </p>
      </div>

      {phase === 'intro' && (
        <div className={`${CARD} space-y-3 p-5 text-center`}>
          <ScanLine className="mx-auto h-7 w-7 text-[#B7F36B]" aria-hidden="true" />
          <p className="font-display text-lg font-bold">Scan a product barcode</p>
          <p className={`text-sm ${MUTED}`}>The camera is used only to read the barcode. Nothing is recorded or uploaded.</p>
          <button type="button" data-autofocus onClick={() => void start()} className={`${BTN_PRIMARY} w-full`}>
            <Camera className="h-4 w-4" /> Start camera
          </button>
        </div>
      )}

      {problem && (
        <div className={`${CARD} space-y-3 p-5 text-center`} role="alert">
          <CameraOff className="mx-auto h-7 w-7 text-[#929B94]" aria-hidden="true" />
          <p className="font-display text-lg font-bold">{problem.title}</p>
          <p className={`text-sm ${MUTED}`}>{problem.body}</p>
          {problem.retry && (
            <button type="button" onClick={() => void start()} className={`${BTN_GHOST} w-full`}>
              <Camera className="h-4 w-4" /> Try the camera again
            </button>
          )}
        </div>
      )}

      <button type="button" onClick={onManual} className={`${phase === 'intro' || active ? BTN_GHOST : BTN_PRIMARY} w-full`}>
        <Keyboard className="h-4 w-4" /> Enter barcode manually
      </button>
    </div>
  );
};

/** Typed barcode entry with live validation (length and check digit). */
export const ManualBarcodeEntry: React.FC<{ onSubmit: (code: NormalizedBarcode) => void; onBack?: () => void; initial?: string }> = ({ onSubmit, onBack, initial = '' }) => {
  const [value, setValue] = useState(initial);
  const [submitted, setSubmitted] = useState(false);
  const id = useId();
  const state = validateBarcodeInput(value, submitted);
  const showError = state.status === 'invalid' || (submitted && state.status === 'empty');
  const msgId = `${id}-msg`;

  return (
    <form
      className="space-y-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        setSubmitted(true);
        const final = validateBarcodeInput(value, true);
        if (final.status === 'valid' && final.barcode) onSubmit(final.barcode);
      }}
    >
      {onBack && (
        <button type="button" onClick={onBack} className={`inline-flex min-h-[44px] items-center gap-1.5 text-xs font-semibold ${MUTED}`}>
          <Camera className="h-4 w-4" /> Use the camera instead
        </button>
      )}
      <div className="space-y-1.5">
        <label htmlFor={id} className={`block text-xs font-medium ${MUTED}`}>
          Barcode number
        </label>
        <input
          id={id}
          data-autofocus
          inputMode="numeric"
          autoComplete="off"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          maxLength={20}
          placeholder="e.g. 3017620422003"
          aria-invalid={showError}
          aria-describedby={msgId}
          className={`${INPUT} font-mono-tabular tracking-wider ${showError ? '!border-red-500' : ''}`}
        />
        <p id={msgId} role={showError ? 'alert' : 'status'} className={`min-h-[1rem] text-xs ${showError ? 'text-red-500' : MUTED}`}>
          {state.status === 'valid'
            ? `Valid ${state.barcode?.format} barcode.`
            : state.message ?? 'Type the 8, 12 or 13 digits printed under the bars.'}
        </p>
      </div>
      <button type="submit" disabled={state.status !== 'valid'} className={`${BTN_PRIMARY} w-full`}>
        <Search className="h-4 w-4" /> Look up product
      </button>
    </form>
  );
};
