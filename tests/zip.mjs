import fs from 'node:fs';
import zlib from 'node:zlib';

const EOCD_SIG = 0x06054b50;
const CEN_SIG = 0x02014b50;
const LOC_SIG = 0x04034b50;

export function readZipEntries(filePath) {
  const buf = fs.readFileSync(filePath);
  const minOffset = Math.max(0, buf.length - 65557);
  let eocdOffset = -1;
  for (let i = buf.length - 22; i >= minOffset; i -= 1) {
    if (buf.readUInt32LE(i) === EOCD_SIG) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error(`Invalid ZIP/APK file (missing End of Central Directory): ${filePath}`);
  }

  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  const centralSize = buf.readUInt32LE(eocdOffset + 12);
  const centralOffset = buf.readUInt32LE(eocdOffset + 16);

  if (centralOffset + centralSize > buf.length) {
    throw new Error(`Corrupt ZIP central directory in ${filePath}`);
  }

  const entries = new Map();
  let ptr = centralOffset;
  for (let i = 0; i < totalEntries && ptr + 46 <= centralOffset + centralSize; i += 1) {
    const sig = buf.readUInt32LE(ptr);
    if (sig !== CEN_SIG) {
      throw new Error(`Invalid central directory header at ${ptr} in ${filePath}`);
    }
    const compressionMethod = buf.readUInt16LE(ptr + 10);
    const compressedSize = buf.readUInt32LE(ptr + 20);
    const uncompressedSize = buf.readUInt32LE(ptr + 24);
    const nameLen = buf.readUInt16LE(ptr + 28);
    const extraLen = buf.readUInt16LE(ptr + 30);
    const commentLen = buf.readUInt16LE(ptr + 32);
    const localHeaderOffset = buf.readUInt32LE(ptr + 42);
    const name = buf.toString('utf8', ptr + 46, ptr + 46 + nameLen);

    entries.set(name, {
      name,
      compressionMethod,
      compressedSize,
      uncompressedSize,
      localHeaderOffset
    });
    ptr += 46 + nameLen + extraLen + commentLen;
  }

  return { buf, entries };
}

export function extractZipEntry(zipData, entryName) {
  const { buf, entries } = zipData;
  const entry = entries.get(entryName);
  if (!entry) {
    throw new Error(`ZIP entry not found: ${entryName}`);
  }
  const offset = entry.localHeaderOffset;
  if (buf.readUInt32LE(offset) !== LOC_SIG) {
    throw new Error(`Invalid local file header for ${entryName}`);
  }
  const nameLen = buf.readUInt16LE(offset + 26);
  const extraLen = buf.readUInt16LE(offset + 28);
  const dataStart = offset + 30 + nameLen + extraLen;
  const slice = buf.subarray(dataStart, dataStart + entry.compressedSize);

  if (entry.compressionMethod === 0) {
    return Buffer.from(slice);
  }
  if (entry.compressionMethod === 8) {
    return zlib.inflateRawSync(slice);
  }
  throw new Error(`Unsupported ZIP compression method ${entry.compressionMethod} for ${entryName}`);
}
