// The one camera session, reachable without loading the AR tracker (camera.ts pulls in MindAR and TensorFlow, about a
// megabyte). Screens that only need to know whether a camera is on, or to stop it, read `camera.current`; screens that
// start one call loadCamera() first.
import type { CameraSession } from './camera';

export const camera: { current: CameraSession | null } = { current: null };

export const loadCamera = () => import('./camera').then((m) => m.CameraSession);
