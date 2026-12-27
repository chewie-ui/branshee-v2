import { crc32 } from "node:zlib";

/** Fichier ZIP écrit au fur et à mesure (sans compression : des PDF et des photos sont déjà compressés). Noms en UTF-8. */
const stamp = (d: Date) => ({ time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date: ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() });

export async function* zipOf(files: AsyncIterable<{ name: string; data: Uint8Array }>, now = new Date()): AsyncGenerator<Uint8Array> {
  const { time, date } = stamp(now);
  const central: Buffer[] = [];
  let offset = 0;
  for await (const f of files) {
    const name = Buffer.from(f.name, "utf8");
    // Champs communs aux deux en-têtes, à partir de « version nécessaire ».
    const common = Buffer.alloc(26);
    common.writeUInt16LE(20, 0);
    common.writeUInt16LE(0x0800, 2);
    common.writeUInt16LE(time, 6);
    common.writeUInt16LE(date, 8);
    common.writeUInt32LE(crc32(f.data), 10);
    common.writeUInt32LE(f.data.length, 14);
    common.writeUInt32LE(f.data.length, 18);
    common.writeUInt16LE(name.length, 22);
    yield Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), common, name]);
    yield f.data;
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    central.push(Buffer.concat([Buffer.from([0x50, 0x4b, 1, 2, 20, 0]), common, tail, name]));
    offset += 30 + name.length + f.data.length;
  }
  const dir = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(central.length, 8);
  end.writeUInt16LE(central.length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  yield Buffer.concat([dir, end]);
}

/** Nom de fichier accepté partout (Windows compris), jamais un chemin. */
export const safeFileName = (s: string) => s.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").replace(/^[. ]+|[. ]+$/g, "").slice(0, 120) || "document";

/** Deux fichiers du même nom : le second devient « nom (2).pdf ». */
export function uniqueNames() {
  const seen = new Map<string, number>();
  return (path: string) => {
    const n = (seen.get(path.toLowerCase()) ?? 0) + 1;
    seen.set(path.toLowerCase(), n);
    return n === 1 ? path : path.replace(/(\.[^./]+)?$/, (ext) => ` (${n})${ext}`);
  };
}
