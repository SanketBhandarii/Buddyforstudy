// A capture: the picture a lesson is made from. Kept apart from the scanner so the homepage's "Use a photo" does not
// load the camera and the AR tracker.
import { mixer } from '../audio/mixer';
import { camera } from '../ar/current';
import type { CameraSession } from '../ar/camera';

export type CaptureResult = { blob: Blob; previewUrl: string; size: { w: number; h: number }; session: CameraSession | null };

/** A chosen picture becomes a capture (resized like a camera frame); null when the file is not an image. */
export async function fileToCapture(f: File): Promise<CaptureResult | null> {
  mixer.unlock();
  const bmp = await createImageBitmap(f).catch(() => null);
  if (!bmp) return null;
  const scale = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/jpeg', 0.9));
  camera.current?.stop();
  return { blob, previewUrl: URL.createObjectURL(blob), size: { w: c.width, h: c.height }, session: null };
}
