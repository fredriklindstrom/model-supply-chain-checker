// Minimal ZIP reader and writer, no dependencies. A .vsix is a ZIP file.
// The reader never writes to disk: entries stay in memory, so a "../" path cannot escape anywhere.
// Caps protect against zip bombs. Zip64 and encrypted entries are refused, not guessed at.
import zlib from 'node:zlib';

export const LIMITS = {
  maxEntries: 20000,
  maxEntryBytes: 512 * 1024 * 1024, // was 64 MB until 26 Nov 2026 (F5-limit): a real clang-tidy is 84 MB
  maxTotalBytes: 2 * 1024 * 1024 * 1024, // was 256 MB until 26 Nov 2026; ms-vscode.cpptools unpacks to 273 MB
  maxRatio: 200, // uncompressed / compressed, per entry
};

function findEOCD(buf) {
  const min = Math.max(0, buf.length - 0xffff - 22);
  for (let i = buf.length - 22; i >= min; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) return i;
  }
  throw new Error('not a zip file (no end-of-central-directory record)');
}

export function readZip(buf, limits = LIMITS) {
  const eocd = findEOCD(buf);
  const count = buf.readUInt16LE(eocd + 10);
  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdOff = buf.readUInt32LE(eocd + 16);
  if (count === 0xffff || cdOff === 0xffffffff) throw new Error('zip64 archives are not supported');
  if (count > limits.maxEntries) throw new Error(`too many entries (${count})`);
  if (cdOff + cdSize > buf.length) throw new Error('central directory outside the file');
  const entries = new Map();
  let p = cdOff, total = 0;
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('bad central directory entry');
    const flags = buf.readUInt16LE(p + 8);
    const method = buf.readUInt16LE(p + 10);
    const csize = buf.readUInt32LE(p + 20);
    const usize = buf.readUInt32LE(p + 24);
    const nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32);
    const lho = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nlen).toString('utf8');
    p += 46 + nlen + xlen + clen;
    if (name.endsWith('/')) continue;
    if (flags & 1) throw new Error(`encrypted entry: ${name}`);
    if (usize > limits.maxEntryBytes) throw new Error(`entry too large: ${name} (${usize} bytes)`);
    if (csize > 0 && usize / csize > limits.maxRatio) throw new Error(`suspicious compression ratio: ${name}`);
    total += usize;
    if (total > limits.maxTotalBytes) throw new Error('archive expands beyond the size cap');
    if (buf.readUInt32LE(lho) !== 0x04034b50) throw new Error(`bad local header: ${name}`);
    const lnlen = buf.readUInt16LE(lho + 26), lxlen = buf.readUInt16LE(lho + 28);
    const start = lho + 30 + lnlen + lxlen;
    if (start + csize > buf.length) throw new Error(`entry data outside the file: ${name}`);
    const raw = buf.subarray(start, start + csize);
    let data;
    if (method === 0) data = Buffer.from(raw);
    else if (method === 8) data = zlib.inflateRawSync(raw, { maxOutputLength: limits.maxEntryBytes });
    else throw new Error(`unsupported compression method ${method}: ${name}`);
    if (data.length !== usize) throw new Error(`size mismatch: ${name}`);
    if (entries.has(name)) throw new Error(`duplicate entry name: ${name}`);
    entries.set(name, data);
  }
  return entries;
}

// Writer: used only to build the synthetic test fixtures. Deflate, fixed timestamp, so output is reproducible.
export function writeZip(files) {
  const locals = [], centrals = [];
  let offset = 0;
  const DOS_TIME = 0, DOS_DATE = (2026 - 1980) << 9 | 1 << 5 | 1;
  for (const [name, content] of files) {
    const data = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
    const comp = zlib.deflateRawSync(data, { level: 9 });
    const crc = zlib.crc32(data) >>> 0;
    const nameBuf = Buffer.from(name, 'utf8');
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(8, 8);
    lh.writeUInt16LE(DOS_TIME, 10); lh.writeUInt16LE(DOS_DATE, 12); lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(nameBuf.length, 26);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8);
    ch.writeUInt16LE(8, 10); ch.writeUInt16LE(DOS_TIME, 12); ch.writeUInt16LE(DOS_DATE, 14); ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(nameBuf.length, 28);
    ch.writeUInt32LE(offset, 42);
    locals.push(lh, nameBuf, comp);
    centrals.push(ch, nameBuf);
    offset += 30 + nameBuf.length + comp.length;
  }
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(files.length, 8); eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(cd.length, 12); eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, eocd]);
}
