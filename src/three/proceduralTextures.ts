import * as THREE from "three";
import { Color } from "../types";

const tileFaceCache = new Map<string, THREE.CanvasTexture>();
const tableButtonCache = new Map<string, THREE.CanvasTexture>();
let cachedBackTexture: THREE.CanvasTexture | null = null;
let cachedOkeyBackTexture: THREE.CanvasTexture | null = null;
let cachedEdgeTexture: THREE.CanvasTexture | null = null;
const woodTextureCache = new Map<string, THREE.CanvasTexture>();
let cachedFeltTexture: THREE.CanvasTexture | null = null;
let cachedFloorTexture: THREE.CanvasTexture | null = null;

export function createWoodTexture(
  baseHex: string,
  grainHex: string,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const key = `${baseHex}_${grainHex}`;
  if (woodTextureCache.has(key)) {
    return woodTextureCache.get(key)!;
  }

  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle wood planks & organic grain lines
  ctx.strokeStyle = grainHex;
  ctx.globalAlpha = 0.22;
  for (let i = 0; i < 140; i++) {
    const y = (i / 140) * 512;
    ctx.lineWidth = 1 + (i % 3) * 0.8;
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= 512; x += 32) {
      const wave = Math.sin(x * 0.015 + i * 0.4) * 6 + Math.cos(x * 0.04 - i) * 2;
      ctx.lineTo(x, y + wave);
    }
    ctx.stroke();
  }

  // Fine pore streaks
  ctx.globalAlpha = 0.1;
  ctx.fillStyle = "#1a0d06";
  for (let i = 0; i < 300; i++) {
    const x = (i * 73) % 512;
    const y = (i * 137) % 512;
    const w = 18 + (i % 45);
    ctx.fillRect(x, y, w, 1.5);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;

  woodTextureCache.set(key, texture);
  return texture;
}

export function createFeltTexture(maxAnisotropy: number): THREE.CanvasTexture {
  if (cachedFeltTexture) return cachedFeltTexture;

  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext("2d")!;

  // Radial emerald green baize gradient
  const grad = ctx.createRadialGradient(512, 512, 60, 512, 512, 680);
  grad.addColorStop(0, "#175c43");
  grad.addColorStop(0.65, "#114734");
  grad.addColorStop(1, "#0b3023");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 1024);

  // Subtle woven baize fiber texture
  for (let i = 0; i < 18000; i++) {
    const x = (i * 97) % 1024;
    const y = ((i * 53) + Math.floor(i / 300) * 19) % 1024;
    ctx.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.025)" : "rgba(0,0,0,0.04)";
    ctx.fillRect(x, y, 2, 2);
  }

  // Traditional kahvehane subtle gold-ochre inner table frame line
  ctx.strokeStyle = "rgba(217, 167, 74, 0.28)";
  ctx.lineWidth = 4;
  ctx.strokeRect(44, 44, 1024 - 88, 1024 - 88);

  ctx.strokeStyle = "rgba(217, 167, 74, 0.14)";
  ctx.lineWidth = 2;
  ctx.strokeRect(54, 54, 1024 - 108, 1024 - 108);

  // Subtle center zone divider lines for Perler (left) & Çiftler (right)
  ctx.strokeStyle = "rgba(217, 167, 74, 0.22)";
  ctx.setLineDash([12, 10]);
  ctx.lineWidth = 2.5;
  ctx.strokeRect(110, 128, 804, 768);
  ctx.beginPath();
  ctx.moveTo(512, 136);
  ctx.lineTo(512, 415);
  ctx.moveTo(512, 575);
  ctx.lineTo(512, 888);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = "rgba(217, 167, 74, 0.34)";
  ctx.font = "800 22px 'Plus Jakarta Sans', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("PERLER", 310, 152);
  ctx.fillText("ÇİFTLER", 714, 152);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;

  cachedFeltTexture = texture;
  return texture;
}

export function createFloorTexture(maxAnisotropy: number): THREE.CanvasTexture {
  if (cachedFloorTexture) return cachedFloorTexture;

  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#22160e";
  ctx.fillRect(0, 0, 512, 512);

  // Classic warm Anatolian tile grid
  const tileSize = 128;
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const x = c * tileSize;
      const y = r * tileSize;
      ctx.fillStyle = (r + c) % 2 === 0 ? "#2a1b12" : "#23160e";
      ctx.fillRect(x + 3, y + 3, tileSize - 6, tileSize - 6);

      ctx.strokeStyle = "rgba(180, 120, 60, 0.12)";
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 10, y + 10, tileSize - 20, tileSize - 20);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(8, 8);
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;

  cachedFloorTexture = texture;
  return texture;
}

function getInkHex(color: Color): string {
  switch (color) {
    case Color.RED:
      return "#C81E1E";
    case Color.YELLOW:
      return "#D97706";
    case Color.BLACK:
      return "#0F172A";
    case Color.BLUE:
      return "#0369A1";
    case Color.JOKER:
      return "#7C3AED";
  }
}

export function getTileFaceTexture(
  color: Color,
  number: number,
  isOkey: boolean,
  isPlayable: boolean,
  isSelected: boolean,
  isNewlyDrawn: boolean,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const key = `${color}_${number}_${isOkey ? 1 : 0}_${isPlayable ? 1 : 0}_${isSelected ? 1 : 0}_${isNewlyDrawn ? 1 : 0}`;
  if (tileFaceCache.has(key)) {
    return tileFaceCache.get(key)!;
  }

  const w = 512;
  const h = 768;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;

  // 1. Warm ivory melamine base (slight gradient for realistic depth)
  const bgGrad = ctx.createLinearGradient(0, 0, w, h);
  bgGrad.addColorStop(0, "#FFFDF8");
  bgGrad.addColorStop(0.55, "#F9F3E5");
  bgGrad.addColorStop(1, "#EDE3CE");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  // Crisp outer edge frame
  ctx.strokeStyle = "rgba(165, 145, 115, 0.45)";
  ctx.lineWidth = 10;
  ctx.strokeRect(12, 12, w - 24, h - 24);

  // Subtle highlight borders only for selected or newly drawn tile
  if (isSelected) {
    ctx.strokeStyle = "#F59E0B";
    ctx.lineWidth = 22;
    ctx.strokeRect(11, 11, w - 22, h - 22);
  } else if (isNewlyDrawn) {
    ctx.strokeStyle = "#0EA5E9";
    ctx.lineWidth = 16;
    ctx.strokeRect(10, 10, w - 20, h - 20);
  }

  const inkColor = getInkHex(color);

  // 2. Large, bold, ultra-legible numeral or Joker emblem
  if (color === Color.JOKER) {
    ctx.save();
    ctx.translate(w / 2, 260);
    const starColors = ["#C81E1E", "#D97706", "#0369A1", "#0F172A"];
    for (let i = 0; i < 8; i++) {
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = starColors[i % 4];
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-28, -110);
      ctx.lineTo(0, -144);
      ctx.lineTo(28, -110);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = "#F9F3E5";
    ctx.beginPath();
    ctx.arc(0, 0, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = "#334155";
    ctx.font = "900 54px 'Plus Jakarta Sans', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("SAHTE", w / 2, 445);
  } else {
    const numText = String(number);
    const isTwoDigit = number >= 10;
    const fontSize = isTwoDigit ? 276 : 312;

    ctx.save();
    ctx.translate(w / 2, 265);
    if (isTwoDigit) {
      ctx.scale(0.88, 1.04);
    }
    ctx.font = `900 ${fontSize}px 'Plus Jakarta Sans', sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    // Subtle crisp edge contrast (especially helps Amber/Yellow pop on ivory)
    ctx.lineJoin = "round";
    ctx.lineWidth = color === Color.YELLOW ? 10 : 5;
    ctx.strokeStyle =
      color === Color.YELLOW
        ? "rgba(120, 53, 15, 0.45)"
        : "rgba(15, 23, 42, 0.12)";
    ctx.strokeText(numText, 0, 0);

    // Bright recessed highlight offset
    ctx.fillStyle = "rgba(255, 255, 255, 0.7)";
    ctx.fillText(numText, 3, 5);

    // Main vibrant ink numeral
    ctx.fillStyle = inkColor;
    ctx.fillText(numText, 0, 0);
    ctx.restore();
  }

  // 3. Traditional recessed circular cavity (göbek çukuru) in lower half
  const cx = w / 2;
  const cy = 592;
  const r = 78;

  const wellGrad = ctx.createRadialGradient(cx - 16, cy - 16, 10, cx, cy, r);
  wellGrad.addColorStop(0, "#DFD3BC");
  wellGrad.addColorStop(0.75, "#ECE3CF");
  wellGrad.addColorStop(1, "#D2C3A6");
  ctx.fillStyle = wellGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "rgba(150, 130, 100, 0.5)";
  ctx.lineWidth = 5;
  ctx.stroke();

  // Inner colored dot inside the cavity (enlarged for instant color recognition)
  ctx.fillStyle = inkColor;
  ctx.beginPath();
  ctx.arc(cx, cy, 36, 0, Math.PI * 2);
  ctx.fill();

  // 4. Corner indicators (Okey star / İşler green dot)
  if (isOkey) {
    ctx.fillStyle = "#F59E0B";
    ctx.beginPath();
    ctx.arc(w - 68, 68, 38, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#92400E";
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = "#18110B";
    ctx.font = "900 42px 'Plus Jakarta Sans', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("★", w - 68, 70);
  }

  if (isPlayable) {
    ctx.fillStyle = "#10B981";
    ctx.beginPath();
    ctx.arc(68, 68, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#065F46";
    ctx.lineWidth = 4;
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;

  tileFaceCache.set(key, texture);
  return texture;
}

export function getTileBackTexture(
  isOkeyFlipped: boolean,
  maxAnisotropy: number
): THREE.CanvasTexture {
  if (!isOkeyFlipped && cachedBackTexture) return cachedBackTexture;
  if (isOkeyFlipped && cachedOkeyBackTexture) return cachedOkeyBackTexture;

  const w = 512;
  const h = 768;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;

  const bgGrad = ctx.createLinearGradient(0, 0, w, h);
  bgGrad.addColorStop(0, "#FDFBF5");
  bgGrad.addColorStop(1, "#EAE0C8");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = isOkeyFlipped ? "#F59E0B" : "rgba(175, 155, 125, 0.45)";
  ctx.lineWidth = isOkeyFlipped ? 18 : 10;
  ctx.strokeRect(18, 18, w - 36, h - 36);

  // Subtle geometric medallion in the center
  ctx.strokeStyle = isOkeyFlipped
    ? "rgba(245, 158, 11, 0.65)"
    : "rgba(160, 140, 110, 0.3)";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(w / 2, h / 2, 108, 0, Math.PI * 2);
  ctx.stroke();

  if (isOkeyFlipped) {
    ctx.fillStyle = "#D97706";
    ctx.font = "900 112px 'Plus Jakarta Sans', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("★", w / 2, h / 2 - 16);
    ctx.font = "900 48px 'Plus Jakarta Sans', sans-serif";
    ctx.fillText("OKEY", w / 2, h / 2 + 76);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;

  if (isOkeyFlipped) {
    cachedOkeyBackTexture = texture;
  } else {
    cachedBackTexture = texture;
  }
  return texture;
}

export type TableButtonAccent = "wood" | "amber" | "copper" | "emerald" | "rose";

export function getTableButtonTexture(
  label: string,
  accent: TableButtonAccent,
  enabled: boolean,
  hovered: boolean,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const key = `v2_${label}_${accent}_${enabled ? 1 : 0}_${hovered ? 1 : 0}`;
  if (tableButtonCache.has(key)) {
    return tableButtonCache.get(key)!;
  }

  const w = 512;
  const h = 112;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;

  const palettes: Record<
    TableButtonAccent,
    { top: string; bot: string; border: string; text: string }
  > = {
    wood: {
      top: hovered && enabled ? "#432A19" : "#2D1C11",
      bot: "#1A0F08",
      border: hovered && enabled ? "#F59E0B" : "#B47B3A",
      text: "#FDE68A",
    },
    amber: {
      top: hovered && enabled ? "#FBBF24" : "#F59E0B",
      bot: "#D97706",
      border: "#FEF3C7",
      text: "#241103",
    },
    copper: {
      top: hovered && enabled ? "#EA580C" : "#D97706",
      bot: "#9A3412",
      border: "#FDBA74",
      text: "#FFFBEB",
    },
    emerald: {
      top: hovered && enabled ? "#10B981" : "#059669",
      bot: "#047857",
      border: "#6EE7B7",
      text: "#ECFDF5",
    },
    rose: {
      top: hovered && enabled ? "#E11D48" : "#BE123C",
      bot: "#881337",
      border: "#FDA4AF",
      text: "#FFF1F2",
    },
  };

  const p = palettes[accent];

  ctx.fillStyle = "#160D07";
  ctx.fillRect(0, 0, w, h);

  const grad = ctx.createLinearGradient(0, 8, 0, h - 8);
  if (enabled) {
    grad.addColorStop(0, p.top);
    grad.addColorStop(1, p.bot);
  } else {
    grad.addColorStop(0, "#241B15");
    grad.addColorStop(1, "#18110C");
  }

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.roundRect(8, 8, w - 16, h - 16, 16);
  ctx.fill();

  ctx.strokeStyle = enabled ? p.border : "rgba(180, 130, 75, 0.25)";
  ctx.lineWidth = hovered && enabled ? 6 : 4;
  ctx.stroke();

  if (enabled) {
    ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(26, 14);
    ctx.lineTo(w - 26, 14);
    ctx.stroke();
  }

  ctx.fillStyle = enabled ? p.text : "rgba(253, 230, 138, 0.34)";
  const fontSize = label.length > 10 ? 46 : 52;
  ctx.font = `800 ${fontSize}px 'Plus Jakarta Sans', sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, w / 2, h / 2 + 2);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;

  tableButtonCache.set(key, texture);
  return texture;
}

export function getPerTotalTexture(
  totalScore: number,
  minThreshold: number,
  hasOpened: boolean,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const ready = hasOpened ? totalScore > 0 : totalScore >= minThreshold;
  const key = `per_${totalScore}_${minThreshold}_${ready ? 1 : 0}`;
  if (tableButtonCache.has(key)) {
    return tableButtonCache.get(key)!;
  }

  const w = 512;
  const h = 112;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#120B06";
  ctx.fillRect(0, 0, w, h);

  const grad = ctx.createLinearGradient(0, 6, 0, h - 6);
  if (ready) {
    grad.addColorStop(0, "#064E3B");
    grad.addColorStop(1, "#022C22");
  } else {
    grad.addColorStop(0, "#24160D");
    grad.addColorStop(1, "#160D07");
  }

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.roundRect(8, 8, w - 16, h - 16, 16);
  ctx.fill();

  ctx.strokeStyle = ready ? "#10B981" : "#B47B3A";
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = ready ? "#A7F3D0" : "#D6B48A";
  ctx.font = "700 34px 'Plus Jakarta Sans', sans-serif";
  ctx.fillText("PER TOPLAMI", 32, h / 2 + 1);

  ctx.textAlign = "right";
  ctx.fillStyle = ready ? "#34D399" : "#FBBF24";
  ctx.font = "900 54px 'JetBrains Mono', 'Plus Jakarta Sans', monospace";
  ctx.fillText(String(totalScore), w - 32, h / 2 + 2);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;

  tableButtonCache.set(key, texture);
  return texture;
}

export function getTileEdgeTexture(maxAnisotropy: number): THREE.CanvasTexture {
  if (cachedEdgeTexture) return cachedEdgeTexture;

  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  // Warm ivory side body
  ctx.fillStyle = "#F3EAD8";
  ctx.fillRect(0, 0, size, size);

  // Subtle inner highlight
  ctx.fillStyle = "#FAF5EA";
  ctx.fillRect(6, 6, size - 12, size - 12);

  // Crisp beveled shadow seam around all 4 edges so stacked tiles separate cleanly from every viewing angle
  ctx.strokeStyle = "#8C785B";
  ctx.lineWidth = 6;
  ctx.strokeRect(1, 1, size - 2, size - 2);

  ctx.strokeStyle = "#C5B397";
  ctx.lineWidth = 3;
  ctx.strokeRect(5, 5, size - 10, size - 10);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;

  cachedEdgeTexture = texture;
  return texture;
}

