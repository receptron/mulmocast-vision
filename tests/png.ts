import { inflateSync } from "node:zlib";

// Reads the PNGs puppeteer writes: 8-bit, non-interlaced, RGB or RGBA.

type Rgb = { r: number; g: number; b: number };
export type DecodedPng = { width: number; height: number; pixelAt: (x: number, y: number) => Rgb };

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const SIGNATURE_LENGTH = 8;
const CHUNK_HEADER_LENGTH = 8;
const CHUNK_CRC_LENGTH = 4;
const BIT_DEPTH_8 = 8;
const COLOR_TYPE_BYTES: Record<number, number> = { 2: 3, 6: 4 };

type Chunk = { type: string; data: Buffer };

const readChunks = (png: Buffer, offset: number, chunks: Chunk[]): Chunk[] => {
  if (offset >= png.length) return chunks;
  const length = png.readUInt32BE(offset);
  const type = png.toString("ascii", offset + 4, offset + CHUNK_HEADER_LENGTH);
  const data = png.subarray(offset + CHUNK_HEADER_LENGTH, offset + CHUNK_HEADER_LENGTH + length);
  return readChunks(png, offset + CHUNK_HEADER_LENGTH + length + CHUNK_CRC_LENGTH, [...chunks, { type, data }]);
};

const paeth = (left: number, up: number, upLeft: number): number => {
  const estimate = left + up - upLeft;
  const [dLeft, dUp, dUpLeft] = [left, up, upLeft].map((value) => Math.abs(estimate - value));
  if (dLeft <= dUp && dLeft <= dUpLeft) return left;
  return dUp <= dUpLeft ? up : upLeft;
};

const predictor = (filter: number, left: number, up: number, upLeft: number): number => {
  const predictions = [0, left, up, (left + up) >> 1, paeth(left, up, upLeft)];
  if (filter < 0 || filter >= predictions.length) throw new Error(`png: unknown filter ${filter}`);
  return predictions[filter];
};

const unfilterRow = (raw: Buffer, previous: Uint8Array, bytesPerPixel: number): Uint8Array => {
  const filter = raw[0];
  const row = new Uint8Array(raw.length - 1);
  row.forEach((_, i) => {
    const left = i >= bytesPerPixel ? row[i - bytesPerPixel] : 0;
    const upLeft = i >= bytesPerPixel ? previous[i - bytesPerPixel] : 0;
    row[i] = (raw[i + 1] + predictor(filter, left, previous[i], upLeft)) & 0xff;
  });
  return row;
};

const unfilter = (inflated: Buffer, width: number, height: number, bytesPerPixel: number): Uint8Array[] => {
  const stride = width * bytesPerPixel + 1;
  const rows: Uint8Array[] = [];
  Array.from({ length: height }).forEach((_, y) => {
    const previous = y > 0 ? rows[y - 1] : new Uint8Array(stride - 1);
    rows.push(unfilterRow(inflated.subarray(y * stride, (y + 1) * stride), previous, bytesPerPixel));
  });
  return rows;
};

export const decodePng = (png: Buffer): DecodedPng => {
  if (!png.subarray(0, SIGNATURE_LENGTH).equals(PNG_SIGNATURE)) throw new Error("png: bad signature");
  const chunks = readChunks(png, SIGNATURE_LENGTH, []);
  const header = chunks.find((chunk) => chunk.type === "IHDR");
  if (!header) throw new Error("png: no IHDR");
  const [width, height] = [header.data.readUInt32BE(0), header.data.readUInt32BE(4)];
  const [bitDepth, colorType, interlace] = [header.data[8], header.data[9], header.data[12]];
  const bytesPerPixel = COLOR_TYPE_BYTES[colorType];
  if (bitDepth !== BIT_DEPTH_8 || !bytesPerPixel || interlace !== 0) throw new Error(`png: unsupported format ${bitDepth}/${colorType}/${interlace}`);
  const inflated = inflateSync(Buffer.concat(chunks.filter((chunk) => chunk.type === "IDAT").map((chunk) => chunk.data)));
  const rows = unfilter(inflated, width, height, bytesPerPixel);
  const pixelAt = (x: number, y: number): Rgb => {
    const i = x * bytesPerPixel;
    return { r: rows[y][i], g: rows[y][i + 1], b: rows[y][i + 2] };
  };
  return { width, height, pixelAt };
};
