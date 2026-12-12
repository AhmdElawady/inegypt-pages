// Generate crisp multi-size PNG favicons, Apple touch icon, and binary ICO from src/assets/logo/icon-1024.png.
import fs from "node:fs";
import sharp from "sharp";

const SRC = "src/assets/logo/icon-1024.png";
const SIZES = [
  { size: 16, out: "src/assets/logo/favicon-16.png" },
  { size: 32, out: "src/assets/logo/favicon-32.png" },
  { size: 48, out: "src/assets/logo/favicon-48.png" },
  { size: 96, out: "src/assets/logo/favicon-96.png" },
  { size: 192, out: "src/assets/logo/favicon-192.png" },
  { size: 180, out: "src/assets/logo/apple-touch-icon.png" },
];

const pngBuffers = new Map();
for (const { size, out } of SIZES) {
  const buf = await sharp(SRC)
    .resize(size, size, { kernel: sharp.kernel.lanczos3 })
    .png({ compressionLevel: 9 })
    .toBuffer();
  fs.writeFileSync(out, buf);
  pngBuffers.set(size, buf);
  console.log(`${out}: ${(buf.length / 1024).toFixed(1)} KB (${size}x${size})`);
}

// Pack 16x16, 32x32, and 48x48 PNGs into a standard multi-resolution ICO file.
const icoEntries = [16, 32, 48].map((size) => ({ size, data: pngBuffers.get(size) }));
const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0); // reserved
header.writeUInt16LE(1, 2); // type: 1 = ICO
header.writeUInt16LE(icoEntries.length, 4);

let offset = 6 + icoEntries.length * 16;
const dirs = icoEntries.map(({ size, data }) => {
  const entry = Buffer.alloc(16);
  entry.writeUInt8(size === 256 ? 0 : size, 0);
  entry.writeUInt8(size === 256 ? 0 : size, 1);
  entry.writeUInt8(0, 2); // color palette
  entry.writeUInt8(0, 3); // reserved
  entry.writeUInt16LE(1, 4); // color planes
  entry.writeUInt16LE(32, 6); // bits per pixel
  entry.writeUInt32LE(data.length, 8);
  entry.writeUInt32LE(offset, 12);
  offset += data.length;
  return entry;
});

const ico = Buffer.concat([header, ...dirs, ...icoEntries.map((e) => e.data)]);
fs.writeFileSync("src/favicon.ico", ico);
console.log(`src/favicon.ico: ${(ico.length / 1024).toFixed(1)} KB (16, 32, 48 PNGs)`);
