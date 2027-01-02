"use strict";
// What a program is made of, and about how much x86 it becomes. Agave validators translate a program to x86 before they run it.
(() => {
  // Average bytes of x86 for each opcode, measured with anza-xyz/sbpf a8f6c34 on 19 programs: https://github.com/fwmu/rat-sdk/tree/jit-table
  // A key is the opcode and the size of its constant: 0 for one byte, 1 for up to 65,536, and 2 for more. In a call, 1 is the program's own function.
  const OLD = {"5.0":36.1,"7.0":7.0,"7.1":14.0,"7.2":16.0,"f.0":3.0,"15.0":50.8,"15.1":56.9,"15.2":58.8,"18.0":51.8,"1d.0":47.4,"1f.0":3.0,"25.0":51.6,"25.1":59.9,"25.2":60.6,"27.0":10.0,"27.1":10.4,"27.2":17.6,"2d.0":46.1,"2f.0":4.0,"35.0":53.4,"35.1":59.3,"35.2":61.2,"37.0":20.7,"37.1":28.6,"37.2":28.9,"3d.0":46.7,"3f.0":32.9,"47.0":7.0,"47.1":7.0,"47.2":16.4,"4f.0":3.0,"55.0":50.6,"55.1":58.5,"55.2":58.6,"57.0":7.0,"57.1":7.9,"57.2":16.4,"5d.0":47.8,"5f.0":3.0,"61.0":28.3,"62.0":36.2,"62.1":37.9,"62.2":34.1,"63.0":29.6,"65.0":49.7,"65.1":58.4,"65.2":58.7,"67.0":4.0,"69.0":27.4,"6a.0":35.1,"6a.1":35.1,"6b.0":29.6,"6d.0":45.6,"6f.0":7.9,"71.0":27.0,"72.0":35.9,"72.1":37.8,"73.0":30.4,"75.0":52.3,"75.1":65.0,"75.2":60.0,"77.0":4.0,"79.0":29.2,"7a.0":37.0,"7a.1":37.6,"7a.2":38.6,"7b.0":31.0,"7d.0":46.4,"7f.0":7.8,"85.1":66.9,"87.0":3.0,"8d.0":49.3,"95.0":72.7,"97.0":21.1,"97.1":29.2,"9f.0":32.8,"a5.0":51.6,"a5.1":54.8,"a5.2":59.8,"a7.0":7.0,"a7.1":7.0,"a7.2":16.0,"ad.0":46.9,"af.0":3.0,"b5.0":54.4,"b5.1":65.9,"b5.2":61.7,"b7.0":5.3,"b7.1":10.0,"b7.2":12.9,"bd.0":47.8,"bf.0":3.0,"c5.0":50.4,"c5.1":60.0,"c5.2":58.9,"c7.0":4.0,"cd.0":45.8,"cf.0":8.0,"d5.0":50.1,"d5.1":59.8,"d5.2":60.0,"dc.0":3.1,"dd.0":46.0};
  const NEW = {"5.0":36.8,"7.0":7.0,"7.1":16.4,"7.2":17.7,"f.0":3.0,"15.0":52.6,"15.1":58.9,"15.2":62.3,"18.0":47.5,"1d.0":49.4,"1f.0":3.0,"25.0":51.8,"25.1":56.7,"25.2":67.6,"27.0":10.0,"27.1":13.8,"27.2":17.6,"2d.0":47.7,"2f.0":4.0,"35.0":54.3,"35.1":58.0,"35.2":60.1,"37.0":21.5,"37.1":28.0,"37.2":28.7,"3d.0":49.7,"3f.0":33.2,"47.0":7.0,"47.1":7.7,"47.2":16.3,"4f.0":3.0,"55.0":52.0,"55.1":62.0,"55.2":60.1,"57.0":7.0,"57.1":9.2,"57.2":16.4,"5d.0":48.0,"5f.0":3.0,"61.0":31.6,"62.0":40.5,"62.1":40.8,"62.2":34.6,"63.0":32.9,"65.0":52.6,"65.1":60.0,"65.2":62.4,"67.0":4.0,"69.0":29.0,"6a.0":41.4,"6a.1":38.5,"6b.0":32.4,"6d.0":45.9,"6f.0":7.5,"71.0":28.0,"72.0":38.7,"72.1":40.4,"73.0":33.6,"75.0":50.4,"75.1":65.0,"75.2":59.0,"77.0":4.0,"79.0":30.3,"7a.0":39.7,"7a.1":37.8,"7a.2":41.9,"7b.0":33.6,"7d.0":46.6,"7f.0":7.4,"85.0":30.0,"85.1":71.7,"87.0":3.0,"8d.0":49.7,"95.0":73.3,"97.0":20.9,"97.1":27.0,"97.2":25.0,"9f.0":33.1,"a5.0":51.9,"a5.1":59.8,"a5.2":59.5,"a7.0":7.0,"a7.1":7.0,"a7.2":16.1,"ad.0":48.0,"af.0":3.0,"b5.0":55.6,"b5.1":60.9,"b5.2":63.2,"b7.0":5.3,"b7.1":11.3,"b7.2":13.8,"bd.0":47.7,"bf.0":3.0,"c5.0":50.8,"c5.1":66.7,"c5.2":61.5,"c7.0":4.0,"cd.0":46.5,"cf.0":3.0,"d5.0":53.2,"d5.1":61.2,"d5.2":62.6,"dc.0":2.9,"dd.0":46.5};
  const START = 4549; // the part that every program gets
  const KINDS = ["Read memory", "Write memory", "Jump", "Call and return", "64-bit constants", "Math and moves"];
  const kind = (op) => op === 0x18 ? 4 : op === 0x85 || op === 0x8d || op === 0x95 ? 3 : [5, 0, 1, 1, 5, 2, 2, 5][op & 7];

  /** Where the instructions are in an ELF file, and which version of the format it uses. */
  function text(b) {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength), u64 = (at) => Number(v.getBigUint64(at, true)), u32 = (at) => v.getUint32(at, true), u16 = (at) => v.getUint16(at, true);
    const version = u32(48);
    if (version >= 3) {
      for (let i = 0, at = u64(32); i < u16(56); i++, at += u16(54)) if (u32(at) === 1 && u32(at + 4) & 1) return { version, code: b.subarray(u64(at + 8), u64(at + 8) + u64(at + 32)) };
      return null;
    }
    const sections = u64(40), one = u16(58), names = u64(sections + u16(62) * one + 24);
    for (let i = 0; i < u16(60); i++) {
      const at = sections + i * one, name = names + u32(at);
      if (".text\0".split("").every((c, k) => b[name + k] === c.charCodeAt(0))) return { version, code: b.subarray(u64(at + 24), u64(at + 24) + u64(at + 32)) };
    }
    return null;
  }
  function look(elf) {
    const found = text(elf);
    if (!found || found.version === 1 || found.version === 2) return null;
    const { version, code } = found, table = version >= 3 ? NEW : OLD, v = new DataView(code.buffer, code.byteOffset, code.byteLength);
    const kinds = KINDS.map((name) => ({ name, count: 0, x86: 0 }));
    let count = 0, x86 = START;
    for (let at = 0; at + 8 <= code.length; at += 8) {
      const op = code[at], imm = v.getInt32(at + 4, true);
      const size = op === 0x85 ? +(code[at + 1] >> 4 === 1) : op === 0x18 ? 0 : imm >= -128 && imm < 128 ? 0 : imm >= -65536 && imm < 65536 ? 1 : 2;
      const key = op.toString(16), bytes = table[key + "." + size] ?? table[key + ".0"] ?? table[key + ".1"] ?? 30, k = kinds[kind(op)];
      k.count++; k.x86 += bytes; x86 += bytes; count++;
      if (op === 0x18) at += 8;
    }
    return { version, bytes: code.length, count, x86, kinds };
  }
  globalThis.Inside = { look };
})();
