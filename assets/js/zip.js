// WOSU! - minimal ZIP reader (stored + deflate via DecompressionStream) and writer (stored)
(function (W) {
  const Z = {};
  const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  Z.crc32 = (buf) => { let c = 0xFFFFFFFF; for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const td = new TextDecoder('utf-8'), te = new TextEncoder();
  // Read: returns {name: Uint8Array}
  Z.read = async (arrayBuffer) => {
    const u8 = new Uint8Array(arrayBuffer); const dv = new DataView(arrayBuffer); const files = {};
    // find EOCD
    let eocd = -1; for (let i = u8.length - 22; i >= Math.max(0, u8.length - 70000); i--) { if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; } }
    if (eocd < 0) throw new Error('Invalid ZIP');
    const count = dv.getUint16(eocd + 10, true); let off = dv.getUint32(eocd + 16, true);
    for (let i = 0; i < count; i++) {
      if (dv.getUint32(off, true) !== 0x02014b50) break;
      const flags = dv.getUint16(off + 8, true), method = dv.getUint16(off + 10, true), csize = dv.getUint32(off + 20, true), usize = dv.getUint32(off + 24, true);
      const nlen = dv.getUint16(off + 28, true), elen = dv.getUint16(off + 30, true), clen = dv.getUint16(off + 32, true); const lho = dv.getUint32(off + 42, true);
      const nameBytes = u8.subarray(off + 46, off + 46 + nlen); const name = (flags & 0x800) ? td.decode(nameBytes) : Z.decodeCp437(nameBytes);
      off += 46 + nlen + elen + clen;
      if (name.endsWith('/')) continue;
      const lnlen = dv.getUint16(lho + 26, true), lelen = dv.getUint16(lho + 28, true); const dataStart = lho + 30 + lnlen + lelen;
      const comp = u8.subarray(dataStart, dataStart + csize);
      if (method === 0) files[name] = comp.slice();
      else if (method === 8) { const ds = new DecompressionStream('deflate-raw'); const stream = new Blob([comp]).stream().pipeThrough(ds); files[name] = new Uint8Array(await new Response(stream).arrayBuffer()); }
      else throw new Error('Unsupported compression method: ' + method);
    }
    return files;
  };
  Z.decodeCp437 = (bytes) => { let s = ''; for (const b of bytes) s += b < 128 ? String.fromCharCode(b) : '?'; return s; };
  // Write: entries [{name, data: Uint8Array|Blob|string}] -> Blob (stored, no compression)
  Z.write = async (entries) => {
    const parts = []; const central = []; let offset = 0;
    const u16 = (v) => new Uint8Array([v & 255, (v >> 8) & 255]), u32 = (v) => new Uint8Array([v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255]);
    const now = new Date(); const dosTime = ((now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)) & 0xffff; const dosDate = (((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xffff;
    for (const e of entries) {
      let data = e.data; if (typeof data === 'string') data = te.encode(data); else if (data instanceof Blob) data = new Uint8Array(await data.arrayBuffer()); else if (data instanceof ArrayBuffer) data = new Uint8Array(data);
      const name = te.encode(e.name); const crc = Z.crc32(data);
      const local = [u32(0x04034b50), u16(20), u16(0x800), u16(0), u16(dosTime), u16(dosDate), u32(crc), u32(data.length), u32(data.length), u16(name.length), u16(0), name, data];
      central.push([u32(0x02014b50), u16(20), u16(20), u16(0x800), u16(0), u16(dosTime), u16(dosDate), u32(crc), u32(data.length), u32(data.length), u16(name.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset), name]);
      const size = local.reduce((a, b) => a + b.length, 0); parts.push(...local); offset += size;
    }
    const cdStart = offset; let cdSize = 0; for (const c of central) { for (const b of c) { parts.push(b); cdSize += b.length; } }
    parts.push(u32(0x06054b50), u16(0), u16(0), u16(entries.length), u16(entries.length), u32(cdSize), u32(cdStart), u16(0));
    return new Blob(parts, { type: 'application/octet-stream' });
  };
  W.Zip = Z;
})(window.WOSU);
