export type DevicePermissionKey =
  | 'notifications'
  | 'microphone'
  | 'camera'
  | 'audioOutput'
  | 'geolocation';

export type DevicePermissionStatus =
  | 'granted'
  | 'prompt'
  | 'denied'
  | 'needs_pwa'
  | 'unsupported';

export interface DevicePermissionItem {
  key: DevicePermissionKey;
  label: string;
  shortLabel: string;
  description: string;
  status: DevicePermissionStatus;
  criticalForMobile: boolean;
}

export interface DevicePermissionsSnapshot {
  items: DevicePermissionItem[];
  grantedCount: number;
  applicableCount: number;
  allGranted: boolean;
  hasMissingPrompt: boolean;
  hasDenied: boolean;
  needsPwaForPush: boolean;
  isStandalone: boolean;
  isIOS: boolean;
  checkedAt: number;
}

const STORAGE_CACHE_KEY = 'rr_device_permissions_cache_v1';

interface CachedPermHints {
  audioUnlocked?: boolean;
  geoState?: 'granted' | 'denied';
  micGrantedSession?: boolean;
  camGrantedSession?: boolean;
}

function readPermHints(): CachedPermHints {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(STORAGE_CACHE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) || {};
  } catch {
    return {};
  }
}

function writePermHints(patch: Partial<CachedPermHints>) {
  if (typeof window === 'undefined') return;
  try {
    const prev = readPermHints();
    localStorage.setItem(STORAGE_CACHE_KEY, JSON.stringify({ ...prev, ...patch }));
  } catch {
    // Ignore storage limits
  }
}

export function detectIsIOSDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent.toLowerCase();
  return (
    /iphone|ipad|ipod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

export function detectIsStandalonePWA(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return (
      window.matchMedia?.('(display-mode: standalone)')?.matches ||
      window.matchMedia?.('(display-mode: minimal-ui)')?.matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true ||
      document.referrer.startsWith('android-app://')
    );
  } catch {
    return false;
  }
}

function getSharedAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    __rrSharedAudioCtx?: AudioContext;
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  if (win.__rrSharedAudioCtx) return win.__rrSharedAudioCtx;
  const AudioCtx = win.AudioContext || win.webkitAudioContext;
  if (!AudioCtx) return null;
  try {
    win.__rrSharedAudioCtx = new AudioCtx();
    return win.__rrSharedAudioCtx;
  } catch {
    return null;
  }
}

/**
 * Unlocks browser speaker/audio playback inside a synchronous user gesture.
 * Crucial on iOS Safari / Android Chrome PWAs for voice playback & incoming ringtones.
 */
export async function unlockAudioAndSpeakers(): Promise<DevicePermissionStatus> {
  if (typeof window === 'undefined') return 'unsupported';
  let unlocked = false;

  try {
    const ctx = getSharedAudioContext();
    if (ctx) {
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      // Play silent 1-frame buffer to satisfy mobile WebKit autoplay lock
      try {
        const buffer = ctx.createBuffer(1, 1, 22050);
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(ctx.destination);
        source.start(0);
      } catch {
        // Ignore buffer unlock failure if context is already running
      }
      unlocked = ctx.state === 'running';
    }
  } catch {
    // Ignore AudioContext error
  }

  // Fallback check via HTMLAudioElement silent WAV data URI
  if (!unlocked) {
    try {
      const audio = new Audio(
        'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA'
      );
      audio.volume = 0;
      await audio.play();
      audio.pause();
      unlocked = true;
    } catch {
      // Blocked outside user gesture or muted by policy
    }
  }

  if (unlocked) {
    writePermHints({ audioUnlocked: true });
    return 'granted';
  }
  return readPermHints().audioUnlocked ? 'granted' : 'prompt';
}

async function queryBrowserPermission(name: string): Promise<PermissionState | null> {
  if (typeof navigator === 'undefined' || !navigator.permissions?.query) return null;
  try {
    const status = await navigator.permissions.query({ name: name as PermissionName });
    return status.state;
  } catch {
    return null;
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function ensureWebPushSubscribed(
  userId?: string | null,
  isStandalone?: boolean
): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (!userId) return false;
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return false;
  }
  if (Notification.permission !== 'granted') return false;

  try {
    const keyRes = await fetch('/api/push/vapid-public-key');
    if (!keyRes.ok) return false;
    const keyData = await keyRes.json().catch(() => null);
    if (!keyData?.success || !keyData.publicKey) return false;

    let reg = await navigator.serviceWorker.getRegistration();
    if (!reg) {
      reg = await navigator.serviceWorker.ready;
    }
    if (!reg) return false;

    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(keyData.publicKey),
      });
    }

    const subRes = await fetch('/api/push/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId,
        subscription: sub.toJSON(),
        userAgent: navigator.userAgent,
        isStandalone: Boolean(isStandalone),
      }),
    });
    if (!subRes.ok) return false;

    await fetch('/api/push/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, push_enabled: true }),
    }).catch(() => {});

    return true;
  } catch {
    return false;
  }
}

/**
 * Inspects real browser + hardware permission state across Desktop, Android Chrome, and iOS WebKit.
 */
export async function checkAllDevicePermissions(): Promise<DevicePermissionsSnapshot> {
  const isIOS = detectIsIOSDevice();
  const isStandalone = detectIsStandalonePWA();
  const hints = readPermHints();

  // 1. Notifications / Web Push
  let notifStatus: DevicePermissionStatus = 'unsupported';
  if (typeof window !== 'undefined') {
    if ('Notification' in window) {
      if (Notification.permission === 'granted') notifStatus = 'granted';
      else if (Notification.permission === 'denied') notifStatus = 'denied';
      else notifStatus = 'prompt';
    } else if (isIOS && !isStandalone) {
      // iOS exposes Web Push / Notification only inside installed Home Screen PWA
      notifStatus = 'needs_pwa';
    }
  }

  // 2. Enumerate media devices to detect iOS/WebKit active grants via non-empty labels
  let hasAudioInputDevice = false;
  let hasVideoInputDevice = false;
  let hasAudioLabelGrant = false;
  let hasVideoLabelGrant = false;

  if (typeof navigator !== 'undefined' && navigator.mediaDevices?.enumerateDevices) {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      for (const d of devices) {
        if (d.kind === 'audioinput') {
          hasAudioInputDevice = true;
          if (d.label && d.label.trim().length > 0) hasAudioLabelGrant = true;
        } else if (d.kind === 'videoinput') {
          hasVideoInputDevice = true;
          if (d.label && d.label.trim().length > 0) hasVideoLabelGrant = true;
        }
      }
    } catch {
      // enumerateDevices restricted
    }
  }

  // 3. Microphone
  let micStatus: DevicePermissionStatus = 'unsupported';
  if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
    const qMic = await queryBrowserPermission('microphone');
    if (qMic === 'granted' || hasAudioLabelGrant) {
      micStatus = 'granted';
    } else if (qMic === 'denied') {
      micStatus = 'denied';
    } else if (qMic === 'prompt') {
      micStatus = 'prompt';
    } else if (!hasAudioInputDevice && qMic === null) {
      micStatus = hints.micGrantedSession ? 'granted' : 'prompt';
    } else {
      micStatus = hints.micGrantedSession ? 'granted' : 'prompt';
    }
  }

  // 4. Camera
  let camStatus: DevicePermissionStatus = 'unsupported';
  if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
    const qCam = await queryBrowserPermission('camera');
    if (qCam === 'granted' || hasVideoLabelGrant) {
      camStatus = 'granted';
    } else if (qCam === 'denied') {
      camStatus = 'denied';
    } else if (qCam === 'prompt') {
      camStatus = 'prompt';
    } else if (!hasVideoInputDevice && isStandalone === false && qCam === null && hints.camGrantedSession) {
      camStatus = 'granted';
    } else {
      camStatus = hints.camGrantedSession ? 'granted' : 'prompt';
    }
  }

  // 5. Audio output / speakers
  let audioOutStatus: DevicePermissionStatus = 'prompt';
  if (typeof window !== 'undefined') {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx && typeof Audio === 'undefined') {
      audioOutStatus = 'unsupported';
    } else {
      const ctx = getSharedAudioContext();
      if ((ctx && ctx.state === 'running') || hints.audioUnlocked) {
        audioOutStatus = 'granted';
      } else {
        audioOutStatus = 'prompt';
      }
    }
  }

  // 6. Geolocation
  let geoStatus: DevicePermissionStatus = 'unsupported';
  if (typeof navigator !== 'undefined' && 'geolocation' in navigator) {
    const qGeo = await queryBrowserPermission('geolocation');
    if (qGeo === 'granted') {
      geoStatus = 'granted';
    } else if (qGeo === 'denied') {
      geoStatus = 'denied';
    } else if (qGeo === 'prompt') {
      geoStatus = 'prompt';
    } else {
      // Fallback for older iOS WebKit where permissions.query('geolocation') throws
      geoStatus = hints.geoState || 'prompt';
    }
  }

  const items: DevicePermissionItem[] = [
    {
      key: 'notifications',
      label: 'Push-уведомления',
      shortLabel: 'Уведомления',
      description: 'Напоминания о сменах, отчетах, задачах и KPI на экран устройства',
      status: notifStatus,
      criticalForMobile: true,
    },
    {
      key: 'microphone',
      label: 'Микрофон',
      shortLabel: 'Микрофон',
      description: 'Голосовой ввод отчетов за 2 минуты, аудиосообщения и звонки',
      status: micStatus,
      criticalForMobile: true,
    },
    {
      key: 'camera',
      label: 'Камера',
      shortLabel: 'Камера',
      description: 'Фото и видео с объекта для чек-листов ИИ Ревизора и видеовстреч',
      status: camStatus,
      criticalForMobile: true,
    },
    {
      key: 'audioOutput',
      label: 'Звук и динамики',
      shortLabel: 'Динамики',
      description: 'Проигрывание голосовых отчетов, ответы ИИ и звонки в громкой связи',
      status: audioOutStatus,
      criticalForMobile: true,
    },
    {
      key: 'geolocation',
      label: 'Геолокация (GPS)',
      shortLabel: 'Геолокация',
      description: 'Фиксация координат присутствия на объекте при сдаче отчета',
      status: geoStatus,
      criticalForMobile: true,
    },
  ];

  const applicable = items.filter((i) => i.status !== 'unsupported');
  const grantedCount = applicable.filter((i) => i.status === 'granted').length;
  const hasMissingPrompt = applicable.some((i) => i.status === 'prompt');
  const hasDenied = applicable.some((i) => i.status === 'denied');
  const needsPwaForPush = notifStatus === 'needs_pwa';

  return {
    items,
    grantedCount,
    applicableCount: applicable.length,
    allGranted: applicable.length > 0 && grantedCount === applicable.length,
    hasMissingPrompt,
    hasDenied,
    needsPwaForPush,
    isStandalone,
    isIOS,
    checkedAt: Date.now(),
  };
}

export interface RequestAllPermissionsOptions {
  userId?: string | null;
  isStandalone?: boolean;
  onStepChange?: (stepLabel: string) => void;
}

/**
 * Requests all app permissions cleanly in one click handler:
 * 1. AudioContext & Speakers unlock (sync) + Persistent Storage
 * 2. Notifications + Web Push Subscription
 * 3. Microphone + Camera (combined getUserMedia prompt, tracks stopped right away)
 * 4. Geolocation GPS check
 */
export async function requestAllDevicePermissions(
  options: RequestAllPermissionsOptions = {}
): Promise<DevicePermissionsSnapshot> {
  const { userId, isStandalone = detectIsStandalonePWA(), onStepChange } = options;

  // 1. Speakers / Sound unlock synchronously on user tap
  onStepChange?.('Активация звука и динамиков...');
  await unlockAudioAndSpeakers();

  // Persistent storage best-effort so PWA data & login session won't be purged under storage pressure
  if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
    navigator.storage.persist().catch(() => {});
  }

  // Snapshot before requesting so we don't needlessly re-trigger hardware if already granted
  const before = await checkAllDevicePermissions();
  const statusMap = new Map(before.items.map((i) => [i.key, i.status]));

  // 2. Notifications + Web Push
  if (typeof window !== 'undefined' && 'Notification' in window) {
    onStepChange?.('Запрос Push-уведомлений...');
    try {
      let perm = Notification.permission;
      if (perm === 'default') {
        perm = await Notification.requestPermission();
      }
      if (perm === 'granted') {
        await ensureWebPushSubscribed(userId, isStandalone);
      }
    } catch {
      // Ignore notification rejection
    }
  }

  // 3. Camera & Microphone combined in a single OS prompt whenever possible
  const needMic = statusMap.get('microphone') !== 'granted' && statusMap.get('microphone') !== 'unsupported';
  const needCam = statusMap.get('camera') !== 'granted' && statusMap.get('camera') !== 'unsupported';

  if (
    (needMic || needCam) &&
    typeof navigator !== 'undefined' &&
    navigator.mediaDevices?.getUserMedia
  ) {
    onStepChange?.('Запрос камеры и микрофона...');
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: needMic || true,
        video: needCam,
      });
      if (stream.getAudioTracks().length > 0) writePermHints({ micGrantedSession: true });
      if (stream.getVideoTracks().length > 0) writePermHints({ camGrantedSession: true });
    } catch {
      // If camera hardware doesn't exist or video+audio failed together, still try mic alone & cam alone
      if (needMic) {
        let audioOnly: MediaStream | null = null;
        try {
          audioOnly = await navigator.mediaDevices.getUserMedia({ audio: true });
          if (audioOnly.getAudioTracks().length > 0) writePermHints({ micGrantedSession: true });
        } catch {
          // Denied or unavailable
        } finally {
          audioOnly?.getTracks().forEach((t) => t.stop());
        }
      }
      if (needCam) {
        let videoOnly: MediaStream | null = null;
        try {
          videoOnly = await navigator.mediaDevices.getUserMedia({ video: true });
          if (videoOnly.getVideoTracks().length > 0) writePermHints({ camGrantedSession: true });
        } catch {
          // Denied or unavailable
        } finally {
          videoOnly?.getTracks().forEach((t) => t.stop());
        }
      }
    } finally {
      stream?.getTracks().forEach((t) => t.stop());
    }
  }

  // 4. Geolocation GPS
  if (
    statusMap.get('geolocation') !== 'granted' &&
    statusMap.get('geolocation') !== 'unsupported' &&
    typeof navigator !== 'undefined' &&
    'geolocation' in navigator
  ) {
    onStepChange?.('Запрос геолокации...');
    await new Promise<void>((resolve) => {
      let settled = false;
      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve();
        }
      }, 9000);

      navigator.geolocation.getCurrentPosition(
        () => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          writePermHints({ geoState: 'granted' });
          resolve();
        },
        (err) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          if (err?.code === 1) {
            writePermHints({ geoState: 'denied' });
          }
          resolve();
        },
        { enableHighAccuracy: false, timeout: 8000, maximumAge: 120000 }
      );
    });
  }

  onStepChange?.('');
  return checkAllDevicePermissions();
}
