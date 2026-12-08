import { deflateSync } from "node:zlib";

function crc32(buffer: Buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer) {
  const typeBuffer = Buffer.from(type, "ascii");
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])));
  return Buffer.concat([length, typeBuffer, data, checksum]);
}

export function lumaWalletIcon(size: number) {
  const rows: Buffer[] = [];
  const radius = size * .23;
  const center = size / 2;
  const markRadius = size * .16;
  for (let y = 0; y < size; y += 1) {
    const row = Buffer.alloc(1 + size * 4);
    row[0] = 0;
    for (let x = 0; x < size; x += 1) {
      const cornerX = x < radius ? radius - x : x > size - radius ? x - (size - radius) : 0;
      const cornerY = y < radius ? radius - y : y > size - radius ? y - (size - radius) : 0;
      const rounded = cornerX === 0 || cornerY === 0 || (cornerX * cornerX + cornerY * cornerY <= radius * radius);
      const inMark = (x - center) ** 2 + (y - center) ** 2 <= markRadius ** 2;
      const offset = 1 + x * 4;
      const color = inMark ? [217, 239, 155, 255] : rounded ? [23, 63, 53, 255] : [0, 0, 0, 0];
      row.set(color, offset);
    }
    rows.push(row);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // bit depth
  header[9] = 6; // RGBA
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    signature,
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.concat(rows))),
    chunk("IEND", Buffer.alloc(0))
  ]);
}
