"use client";

export type ExtractedLogoPalette = {
  primary: string;
  secondary: string;
  accent: string;
  logoDataUrl: string;
};

type Rgb = { r: number; g: number; b: number };

function toHex(value: number): string {
  return Math.max(0, Math.min(255, Math.round(value)))
    .toString(16)
    .padStart(2, "0")
    .toUpperCase();
}

function rgbToHex({ r, g, b }: Rgb): string {
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function rgbDistance(a: Rgb, b: Rgb): number {
  return Math.sqrt((a.r - b.r) ** 2 + (a.g - b.g) ** 2 + (a.b - b.b) ** 2);
}

function rgbSaturation({ r, g, b }: Rgb): number {
  const max = Math.max(r, g, b) / 255;
  const min = Math.min(r, g, b) / 255;
  if (max === 0) return 0;
  return (max - min) / max;
}

function rgbLuminance({ r, g, b }: Rgb): number {
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

function lighten({ r, g, b }: Rgb, amount: number): Rgb {
  return {
    r: r + (255 - r) * amount,
    g: g + (255 - g) * amount,
    b: b + (255 - b) * amount,
  };
}

function darken({ r, g, b }: Rgb, amount: number): Rgb {
  return {
    r: r * (1 - amount),
    g: g * (1 - amount),
    b: b * (1 - amount),
  };
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read logo image."));
    reader.onload = () => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Unsupported or corrupted image file."));
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}

export async function extractLogoPalette(file: File): Promise<ExtractedLogoPalette> {
  const img = await loadImageFromFile(file);

  // 1) Create a compact logo data URL (max 160x160) for database storage
  const maxLogoDim = 160;
  const scale = Math.min(1, maxLogoDim / Math.max(img.width || 1, img.height || 1));
  const logoCanvas = document.createElement("canvas");
  logoCanvas.width = Math.max(1, Math.round((img.width || maxLogoDim) * scale));
  logoCanvas.height = Math.max(1, Math.round((img.height || maxLogoDim) * scale));
  const logoCtx = logoCanvas.getContext("2d");
  if (!logoCtx) {
    throw new Error("Canvas rendering is not supported in this browser.");
  }
  logoCtx.clearRect(0, 0, logoCanvas.width, logoCanvas.height);
  logoCtx.drawImage(img, 0, 0, logoCanvas.width, logoCanvas.height);
  const logoDataUrl = logoCanvas.toDataURL("image/png");

  // 2) Quantize colors on a 96x96 analysis canvas
  const sampleSize = 96;
  const sampleCanvas = document.createElement("canvas");
  sampleCanvas.width = sampleSize;
  sampleCanvas.height = sampleSize;
  const ctx = sampleCanvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas rendering is not supported in this browser.");
  }
  ctx.clearRect(0, 0, sampleSize, sampleSize);
  ctx.drawImage(img, 0, 0, sampleSize, sampleSize);
  const { data } = ctx.getImageData(0, 0, sampleSize, sampleSize);

  type Bucket = { rSum: number; gSum: number; bSum: number; count: number; score: number };
  const colorfulBuckets = new Map<string, Bucket>();
  const allBuckets = new Map<string, Bucket>();

  const step = 24;
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a < 120) continue;
    const rgb: Rgb = { r: data[i], g: data[i + 1], b: data[i + 2] };
    const key = `${Math.floor(rgb.r / step)}-${Math.floor(rgb.g / step)}-${Math.floor(rgb.b / step)}`;

    const sat = rgbSaturation(rgb);
    const lum = rgbLuminance(rgb);
    const weight = 0.35 + sat * 1.75 + (lum > 0.12 && lum < 0.9 ? 0.5 : 0);

    const allEntry = allBuckets.get(key) || { rSum: 0, gSum: 0, bSum: 0, count: 0, score: 0 };
    allEntry.rSum += rgb.r;
    allEntry.gSum += rgb.g;
    allEntry.bSum += rgb.b;
    allEntry.count += 1;
    allEntry.score += weight;
    allBuckets.set(key, allEntry);

    // Filter near-white and near-black background noise from primary brand candidates
    if (lum > 0.08 && lum < 0.94 && (sat > 0.14 || (lum > 0.16 && lum < 0.82))) {
      const colEntry = colorfulBuckets.get(key) || { rSum: 0, gSum: 0, bSum: 0, count: 0, score: 0 };
      colEntry.rSum += rgb.r;
      colEntry.gSum += rgb.g;
      colEntry.bSum += rgb.b;
      colEntry.count += 1;
      colEntry.score += weight;
      colorfulBuckets.set(key, colEntry);
    }
  }

  const sourceBuckets = colorfulBuckets.size > 0 ? colorfulBuckets : allBuckets;
  const ranked = Array.from(sourceBuckets.values())
    .sort((left, right) => right.score - left.score)
    .map((bucket) => ({
      rgb: {
        r: bucket.rSum / bucket.count,
        g: bucket.gSum / bucket.count,
        b: bucket.bSum / bucket.count,
      },
      count: bucket.count,
      score: bucket.score,
    }));

  if (ranked.length === 0) {
    return {
      primary: "#38BDF8",
      secondary: "#2563EB",
      accent: "#A5B4FC",
      logoDataUrl,
    };
  }

  const primaryRgb = ranked[0].rgb;
  const secondaryCandidate = ranked.slice(1).find((entry) => rgbDistance(entry.rgb, primaryRgb) >= 75);
  const secondaryRgb = secondaryCandidate
    ? secondaryCandidate.rgb
    : rgbLuminance(primaryRgb) > 0.5
      ? darken(primaryRgb, 0.45)
      : lighten(primaryRgb, 0.35);

  const accentCandidate = ranked
    .slice(1)
    .filter(
      (entry) =>
        rgbDistance(entry.rgb, primaryRgb) >= 60 &&
        rgbDistance(entry.rgb, secondaryRgb) >= 50 &&
        rgbLuminance(entry.rgb) >= 0.35,
    )
    .sort((left, right) => rgbSaturation(right.rgb) * 1.4 + rgbLuminance(right.rgb) - (rgbSaturation(left.rgb) * 1.4 + rgbLuminance(left.rgb)))[0];

  const accentRgb = accentCandidate ? accentCandidate.rgb : lighten(primaryRgb, 0.52);

  return {
    primary: rgbToHex(primaryRgb),
    secondary: rgbToHex(secondaryRgb),
    accent: rgbToHex(accentRgb),
    logoDataUrl,
  };
}
