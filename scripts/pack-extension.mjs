import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const extDir = path.join(rootDir, "extension");
const vendorDir = path.join(extDir, "vendor");
const iconsDir = path.join(extDir, "icons");
const publicDir = path.join(rootDir, "public");

mkdirSync(vendorDir, { recursive: true });
mkdirSync(iconsDir, { recursive: true });
mkdirSync(publicDir, { recursive: true });

// 1. Copy official Ably v3 device browser bundle (strips sourceMappingURL to avoid extension warnings).
const ablySrc = path.join(rootDir, "node_modules/@ably/pubsub-device/dist/cdn/ably.min.js");
const ablyContent = readFileSync(ablySrc, "utf8").replace(/\n?\/\/# sourceMappingURL=.*$/m, "\n");
writeFileSync(path.join(vendorDir, "ably-device.min.js"), ablyContent, "utf8");

// 2. Generate crisp PNG icons (dark rounded square + blue/orange radio waves) using pure Node zlib.
function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc ^= buffer[i];
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([length, typeBuf, data, crcBuf]);
}

function renderIconPng(size) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  const cx = (size - 1) / 2;
  const cy = (size - 1) / 2;
  const cornerRadius = size * 0.24;

  for (let y = 0; y < size; y += 1) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0;
    for (let x = 0; x < size; x += 1) {
      const px = rowStart + 1 + x * 4;
      const dxEdge = Math.max(0, Math.abs(x - cx) - (cx - cornerRadius));
      const dyEdge = Math.max(0, Math.abs(y - cy) - (cy - cornerRadius));
      const outsideCorner = Math.hypot(dxEdge, dyEdge) > cornerRadius;
      if (outsideCorner) {
        raw[px] = 0;
        raw[px + 1] = 0;
        raw[px + 2] = 0;
        raw[px + 3] = 0;
        continue;
      }

      // Base dark panel background (#0B1018)
      let r = 11;
      let g = 16;
      let b = 24;

      const dist = Math.hypot(x - cx, y - cy);
      const nx = (x - cx) / (size / 2);
      const ny = (y - cy) / (size / 2);
      const angle = Math.abs(Math.atan2(Math.abs(ny), Math.abs(nx)));

      // Border glow
      if (x < 2 || y < 2 || x >= size - 2 || y >= size - 2) {
        r = 22;
        g = 119;
        b = 255;
      }

      // Center bright blue dot
      if (dist <= size * 0.095) {
        r = 41;
        g = 157;
        b = 255;
      } else if (
        // Inner radio arcs (bright blue)
        Math.abs(dist - size * 0.22) <= size * 0.036 &&
        angle < 0.85
      ) {
        r = 41;
        g = 157;
        b = 255;
      } else if (
        // Outer radio arcs (Crunchyroll orange accent on right, blue on left)
        Math.abs(dist - size * 0.35) <= size * 0.036 &&
        angle < 0.85
      ) {
        if (x > cx) {
          r = 244;
          g = 117;
          b = 33;
        } else {
          r = 22;
          g = 119;
          b = 255;
        }
      }

      raw[px] = r;
      raw[px + 1] = g;
      raw[px + 2] = b;
      raw[px + 3] = 255;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

writeFileSync(path.join(iconsDir, "icon-48.png"), renderIconPng(48));
writeFileSync(path.join(iconsDir, "icon-128.png"), renderIconPng(128));

// 3. Package extension/ into public/daftrave-extension.zip for one-click download on Vercel.
const zipOut = path.join(publicDir, "daftrave-extension.zip");
rmSync(zipOut, { force: true });
try {
  execFileSync("zip", ["-rq", zipOut, "."], { cwd: extDir });
} catch {
  // Fallback via python3 zipfile if zip binary is unavailable.
  execFileSync(
    "python3",
    [
      "-c",
      `import os, zipfile, sys
out, src = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zf:
    for root, _, files in os.walk(src):
        for name in sorted(files):
            full = os.path.join(root, name)
            zf.write(full, os.path.relpath(full, src))`,
      zipOut,
      extDir,
    ],
  );
}

console.log("Packed extension to", path.relative(rootDir, zipOut));
