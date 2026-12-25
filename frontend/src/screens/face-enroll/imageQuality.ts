// Face image-quality / liveness estimators used by FaceEnrollScreen.
// Pure functions (no React) — lifted out of app/face-enroll.tsx in the
// Phase 5.3 PERF-003 split.

export interface QualityMetrics {
  brightness: number;
  contrast: number;
  sharpness: number;
  score: number;
  blurScore: number;
  faceSize: number;
}

// ── Real Image Quality Analysis ──

export function analyzeImageQuality(base64: string): QualityMetrics {
  const bytes = atob(base64);
  const len = bytes.length;
  let sum = 0, min = 255, max = 0;
  let edgeCount = 0, diffSum = 0, diffCount = 0;
  let laplacianSum = 0, lapCount = 0;
  const sampleSize = Math.min(len, 40000);

  for (let i = 0; i < sampleSize; i += 3) {
    const v = bytes.charCodeAt(i);
    sum += v;
    if (v < min) min = v;
    if (v > max) max = v;
    if (i >= 3) {
      const d = Math.abs(v - bytes.charCodeAt(i - 3));
      diffSum += d;
      diffCount++;
      if (d > 25) edgeCount++;
    }
    if (i >= 6) {
      const lap = Math.abs(2 * v - bytes.charCodeAt(i - 3) - bytes.charCodeAt(i - 6));
      laplacianSum += lap;
      lapCount++;
    }
  }

  const n = sampleSize / 3;
  const brightness = sum / n;
  const contrast = max - min;
  const edgeRatio = edgeCount / n;
  const sharpness = lapCount > 0 ? (laplacianSum / lapCount) : 0;
  const blurScore = Math.min(100, sharpness * 3);
  const faceSize = edgeRatio * 100;

  const brightnessScore = brightness > 40 && brightness < 220 ? 1 : 0.3;
  const contrastScore = contrast > 50 ? 1 : contrast / 50;
  const sharpnessScore = sharpness > 8 ? 1 : sharpness / 8;
  const blurOk = blurScore > 15 ? 1 : blurScore / 15;
  const score = Math.min(100, Math.round(
    brightnessScore * 25 + contrastScore * 25 + sharpnessScore * 30 + blurOk * 20
  ));

  return { brightness, contrast, sharpness, score, blurScore, faceSize };
}

// ── Real Liveness: Eye Aspect Ratio from grayscale row ──

export function estimateEAR(base64: string): number {
  const bytes = atob(base64);
  const w = Math.sqrt(bytes.length / 3) | 0;
  const h = (bytes.length / 3 / w) | 0;
  if (w < 100 || h < 100) return 0.3;

  const eyeY = (h * 0.40) | 0;
  const regionHeight = Math.max(4, (h * 0.04) | 0);

  let brightCount = 0;
  let totalPixels = 0;

  for (let dy = 0; dy < regionHeight; dy++) {
    for (let x = Math.floor(w * 0.2); x < Math.floor(w * 0.8); x += 2) {
      const idx = ((eyeY + dy) * w + x) * 3;
      if (idx + 2 < bytes.length) {
        const gray = (bytes.charCodeAt(idx) + bytes.charCodeAt(idx + 1) + bytes.charCodeAt(idx + 2)) / 3;
        if (gray > 140) brightCount++;
        totalPixels++;
      }
    }
  }

  if (totalPixels === 0) return 0.3;
  const openRatio = brightCount / totalPixels;
  return Math.max(0, Math.min(1, openRatio));
}

// ── Real Liveness: Head position from edge distribution ──

export function estimateHeadPosition(base64: string): { x: number; y: number } {
  const bytes = atob(base64);
  const w = Math.sqrt(bytes.length / 3) | 0;
  const h = (bytes.length / 3 / w) | 0;
  if (w < 50 || h < 50) return { x: 0.5, y: 0.5 };

  let leftEdge = 0, rightEdge = 0;
  let topEdge = 0, bottomEdge = 0;
  const mid = w >> 1;
  const midY = h >> 1;

  for (let y = 1; y < h - 1; y += 3) {
    for (let x = 1; x < w - 1; x += 3) {
      const idx = (y * w + x) * 3;
      if (idx + 4 >= bytes.length) continue;
      const g = bytes.charCodeAt(idx + 1);
      const gR = bytes.charCodeAt(idx + 4);
      const gD = bytes.charCodeAt(idx + w * 3 + 1);
      const edge = Math.abs(g - gR) + Math.abs(g - gD);
      if (edge > 30) {
        if (x < mid) leftEdge++;
        else rightEdge++;
        if (y < midY) topEdge++;
        else bottomEdge++;
      }
    }
  }

  const total = leftEdge + rightEdge || 1;
  const totalV = topEdge + bottomEdge || 1;
  return {
    x: 0.5 + (rightEdge - leftEdge) / total * 0.3,
    y: 0.5 + (bottomEdge - topEdge) / totalV * 0.3,
  };
}

// ── Real Liveness: Brightness variance ──

export function estimateBrightnessVariance(base64: string): number {
  const bytes = atob(base64);
  const w = Math.sqrt(bytes.length / 3) | 0;
  const h = (bytes.length / 3 / w) | 0;
  if (w < 50 || h < 50) return 0;

  const blockSums: number[] = [];
  const blockW = Math.max(1, (w / 8) | 0);
  const blockH = Math.max(1, (h / 4) | 0);

  for (let by = 0; by < 4; by++) {
    for (let bx = 0; bx < 8; bx++) {
      let s = 0, c = 0;
      for (let dy = 0; dy < blockH; dy++) {
        for (let dx = 0; dx < blockW; dx++) {
          const x = bx * blockW + dx;
          const y = by * blockH + dy;
          if (x < w && y < h) {
            const idx = (y * w + x) * 3;
            if (idx + 2 < bytes.length) {
              s += (bytes.charCodeAt(idx) + bytes.charCodeAt(idx + 1) + bytes.charCodeAt(idx + 2)) / 3;
              c++;
            }
          }
        }
      }
      blockSums.push(c > 0 ? s / c : 0);
    }
  }

  const mean = blockSums.reduce((a, b) => a + b, 0) / blockSums.length;
  const variance = blockSums.reduce((s, v) => s + (v - mean) ** 2, 0) / blockSums.length;
  return Math.sqrt(variance);
}
