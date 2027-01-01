// The page's Game Boy Color, the same small one as tools/gb.c: the CPU, the background layer, the buttons, and nothing else.
export function gameboy(rom) {
  const vram = [new Uint8Array(8192), new Uint8Array(8192)], wram = Array.from({ length: 8 }, () => new Uint8Array(4096)), high = new Uint8Array(256), oam = new Uint8Array(256)
  const colors = new Uint8Array(64).fill(255), picture = new Uint8ClampedArray(160 * 144 * 4).fill(255), rgb = new Uint8Array(32 * 3)
  let a = 0x11, fz = 1, fn = 0, fh = 0, fc = 0, b = 0, c = 0, d = 0, e = 8, h = 1, l = 0x4d, sp = 0xfffe, pc = 0x100
  let ime = 0, soon = 0, halted = 0, bank = 1, fast = 0, line = 0, dots = 0, off = 0, div = 0, frames = 0, keys = 0, io = high
  io[0x40] = 0x91
  const work = p => p < 0xd000 ? wram[0] : wram[(io[0x70] & 7) || 1]
  function rd(p) {
    if (p < 0x4000) return rom[p]
    if (p < 0x8000) return rom[p - 0x4000 + bank * 0x4000]
    if (p < 0xa000) return vram[io[0x4f] & 1][p & 8191]
    if (p < 0xc000) return 255
    if (p < 0xe000) return work(p)[p & 4095]
    if (p < 0xfe00) return rd(p - 0x2000)
    if (p < 0xff00) return oam[p & 255]
    if (p === 0xff00) { const v = io[0] & 0x30; let k = 15; if (!(v & 16)) k &= ~(keys & 15); if (!(v & 32)) k &= ~(keys >> 4); return 0xc0 | v | (k & 15) }
    if (p === 0xff04) return div >> 6 & 255
    if (p === 0xff44) return line
    if (p === 0xff4d) return fast << 7 | 0x7e | (io[0x4d] & 1)
    if (p === 0xff69) return colors[io[0x68] & 63]
    return high[p & 255]
  }
  function wr(p, v) {
    if (p < 0x8000) { if (p >= 0x2000 && p < 0x4000) bank = v || 1 }
    else if (p < 0xa000) vram[io[0x4f] & 1][p & 8191] = v
    else if (p < 0xc000) return
    else if (p < 0xe000) work(p)[p & 4095] = v
    else if (p < 0xfe00) wr(p - 0x2000, v)
    else if (p < 0xff00) oam[p & 255] = v
    else if (p === 0xff04) div = 0
    else if (p === 0xff44) return
    else if (p === 0xff41) io[0x41] = (io[0x41] & 7) | (v & 0x78)
    else if (p === 0xff69) { colors[io[0x68] & 63] = v; if (io[0x68] & 128) io[0x68] = 128 | (io[0x68] + 1 & 63) }
    else { if (p === 0xff40 && !(v & 128)) { line = dots = 0; io[0x41] &= ~3 } high[p & 255] = v }
  }
  function draw(y) {
    const yy = y + io[0x42] & 255
    for (let i = 0; i < 32; i++) { const w = colors[i * 2] | colors[i * 2 + 1] << 8; for (let k = 0; k < 3; k++) { const v = w >> 5 * k & 31; rgb[i * 3 + k] = v << 3 | v >> 2 } }
    for (let x = 0; x < 160; x++) {
      const xx = x + io[0x43] & 255, m = (io[0x40] & 8 ? 0x1c00 : 0x1800) + (yy >> 3) * 32 + (xx >> 3), t = vram[0][m], at = vram[1][m]
      const p = (io[0x40] & 16 ? t * 16 : 0x1000 + (t << 24 >> 24) * 16) + (at & 64 ? 7 - yy % 8 : yy % 8) * 2, tx = at & 32 ? xx % 8 : 7 - xx % 8, v = vram[at >> 3 & 1]
      const i = ((at & 7) * 4 + (v[p] >> tx & 1 | (v[p + 1] >> tx & 1) << 1)) * 3, o = (y * 160 + x) * 4
      picture[o] = rgb[i]; picture[o + 1] = rgb[i + 1]; picture[o + 2] = rgb[i + 2]
    }
  }
  function tick(m) {
    div = div + m & 0x3fff
    const t = fast ? m * 2 : m * 4
    if (!(io[0x40] & 128)) { off += t; if (off >= 70224) { off -= 70224; frames++ } return }
    dots += t
    while (dots >= 456) { dots -= 456; if (line < 144) draw(line); if (++line === 144) { io[15] |= 1; frames++ } if (line === 154) line = 0 }
    io[0x41] = (io[0x41] & ~7) | (line >= 144 ? 1 : dots < 80 ? 2 : dots < 252 ? 3 : 0)
  }
  const hl = () => h << 8 | l
  const R = i => i === 0 ? b : i === 1 ? c : i === 2 ? d : i === 3 ? e : i === 4 ? h : i === 5 ? l : i === 6 ? rd(hl()) : a
  function W(i, v) { v &= 255; if (i === 0) b = v; else if (i === 1) c = v; else if (i === 2) d = v; else if (i === 3) e = v; else if (i === 4) h = v; else if (i === 5) l = v; else if (i === 6) wr(hl(), v); else a = v }
  const G = i => i === 0 ? b << 8 | c : i === 1 ? d << 8 | e : i === 2 ? h << 8 | l : sp
  function S(i, v) { v &= 65535; if (i === 0) { b = v >> 8; c = v & 255 } else if (i === 1) { d = v >> 8; e = v & 255 } else if (i === 2) { h = v >> 8; l = v & 255 } else sp = v }
  const im = () => { const v = rd(pc); pc = pc + 1 & 65535; return v }, im2 = () => { const v = im(); return v | im() << 8 }
  function push(v) { sp = sp - 1 & 65535; wr(sp, v >> 8); sp = sp - 1 & 65535; wr(sp, v & 255) }
  function pop() { const v = rd(sp) | rd(sp + 1 & 65535) << 8; sp = sp + 2 & 65535; return v }
  const cc = i => i === 0 ? !fz : i === 1 ? !!fz : i === 2 ? !fc : !!fc
  function fl(z, n, hh, k) { fz = +!!z; fn = n; fh = +!!hh; fc = +!!k }
  function alu(o, v) {
    let k = o === 1 || o === 3 ? fc : 0, r
    if (o < 2) { r = a + v + k; fl(!(r & 255), 0, (a & 15) + (v & 15) + k > 15, r > 255); a = r & 255 }
    else if (o < 4 || o === 7) { r = a - v - k; fl(!(r & 255), 1, (a & 15) - (v & 15) - k < 0, r < 0); if (o !== 7) a = r & 255 }
    else { a = o === 4 ? a & v : o === 5 ? a ^ v : a | v; fl(!a, 0, o === 4, 0) }
  }
  function rot(o, v) {
    let out = o & 1 || o === 7 ? v & 1 : v >> 7, r
    if (o === 0) r = v << 1 | out; else if (o === 1) r = v >> 1 | out << 7; else if (o === 2) r = v << 1 | fc; else if (o === 3) r = v >> 1 | fc << 7
    else if (o === 4) r = v << 1; else if (o === 5) r = v >> 1 | (v & 128); else if (o === 6) { out = 0; r = v << 4 | v >> 4 } else r = v >> 1
    r &= 255; fl(!r, 0, 0, out); return r
  }
  function step() {
    const irq = high[255] & io[15] & 31
    if (irq) halted = 0
    if (halted) return 1
    if (ime && irq) { const i = 31 - Math.clz32(irq & -irq); ime = 0; io[15] &= ~(1 << i); push(pc); pc = 0x40 + 8 * i; return 5 }
    if (soon) { soon = 0; ime = 1 }
    const op = im(), x = op >> 6, y = op >> 3 & 7, z = op & 7
    if (x === 1) { if (op === 0x76) { halted = 1; return 1 } W(y, R(z)); return 1 + (y === 6 || z === 6) }
    if (x === 2) { alu(y, R(z)); return 1 + (z === 6) }
    if (x === 0) switch (z) {
      case 0:
        if (y >= 3) { const o = im() << 24 >> 24; if (y === 3 || cc(y - 4)) { pc = pc + o & 65535; return 3 } return 2 }
        if (y === 1) { const n = im2(); wr(n, sp & 255); wr(n + 1 & 65535, sp >> 8); return 5 }
        if (y === 2) { im(); if (io[0x4d] & 1) { fast ^= 1; io[0x4d] = 0 } }
        return 1
      case 1: if (y & 1) { const v = hl(), w = G(y >> 1), r = v + w; fl(fz, 0, (v & 4095) + (w & 4095) > 4095, r > 65535); S(2, r); return 2 } S(y >> 1, im2()); return 3
      case 2: { const p = y < 2 ? G(0) : y < 4 ? G(1) : hl(); if (y & 1) a = rd(p); else wr(p, a); if (y >= 4) S(2, y >= 6 ? p - 1 : p + 1); return 2 }
      case 3: S(y >> 1, G(y >> 1) + (y & 1 ? -1 : 1)); return 2
      case 4: { const v = R(y) + 1 & 255; W(y, v); fl(!v, 0, !(v & 15), fc); return y === 6 ? 3 : 1 }
      case 5: { const v = R(y) - 1 & 255; W(y, v); fl(!v, 1, (v & 15) === 15, fc); return y === 6 ? 3 : 1 }
      case 6: W(y, im()); return y === 6 ? 3 : 2
      default:
        if (y < 4) { a = rot(y, a); fz = 0 }
        else if (y === 4) { let j = 0, k = fc; if (fn) { if (fh) j = 6; if (k) j |= 0x60; a = a - j & 255 } else { if (fh || (a & 15) > 9) j = 6; if (k || a > 0x99) { j |= 0x60; k = 1 } a = a + j & 255 } fl(!a, fn, 0, k) }
        else if (y === 5) { a ^= 255; fn = fh = 1 }
        else fl(fz, 0, 0, y === 6 ? 1 : !fc)
        return 1
    }
    switch (z) {
      case 0:
        if (y < 4) { if (cc(y)) { pc = pop(); return 5 } return 2 }
        if (y === 4) { wr(0xff00 | im(), a); return 3 }
        if (y === 6) { a = rd(0xff00 | im()); return 3 }
        { const n = im(), r = sp + (n << 24 >> 24) & 65535; fl(0, 0, (sp & 15) + (n & 15) > 15, (sp & 255) + n > 255); if (y === 5) { sp = r; return 4 } S(2, r); return 3 }
      case 1:
        if (!(y & 1)) { const v = pop(); if (y === 6) { a = v >> 8; fz = v >> 7 & 1; fn = v >> 6 & 1; fh = v >> 5 & 1; fc = v >> 4 & 1 } else S(y >> 1, v); return 3 }
        if (y === 1) { pc = pop(); return 4 }
        if (y === 3) { pc = pop(); ime = 1; return 4 }
        if (y === 5) { pc = hl(); return 1 }
        sp = hl(); return 2
      case 2:
        if (y < 4) { const n = im2(); if (cc(y)) { pc = n; return 4 } return 3 }
        if (y === 4) wr(0xff00 | c, a); else if (y === 6) a = rd(0xff00 | c); else if (y === 5) { wr(im2(), a); return 4 } else { a = rd(im2()); return 4 }
        return 2
      case 3:
        if (y === 0) { pc = im2(); return 4 }
        if (y === 6) { ime = soon = 0; return 1 }
        if (y === 7) { soon = 1; return 1 }
        if (y === 1) {
          const o = im(), k = o >> 6, i = o >> 3 & 7, r = o & 7, m = r === 6, v = R(r)
          if (k === 0) W(r, rot(i, v)); else if (k === 1) { fz = v >> i & 1 ^ 1; fn = 0; fh = 1; return m ? 3 : 2 } else W(r, k === 2 ? v & ~(1 << i) : v | 1 << i)
          return m ? 4 : 2
        }
        break
      case 4: if (y < 4) { const n = im2(); if (cc(y)) { push(pc); pc = n; return 6 } return 3 } break
      case 5:
        if (!(y & 1)) { push(y === 6 ? a << 8 | fz << 7 | fn << 6 | fh << 5 | fc << 4 : G(y >> 1)); return 4 }
        if (y === 1) { const n = im2(); push(pc); pc = n; return 6 }
        break
      case 6: alu(y, im()); return 2
      case 7: push(pc); pc = y * 8; return 4
    }
    throw new Error(`unknown instruction ${op.toString(16)}`)
  }
  return {
    picture,
    /** Runs to the end of this frame, with these buttons down: 1 right, 2 left, 4 up, 8 down, 16 A, 32 B. */
    frame(down) { keys = down; const was = frames; while (frames === was) tick(step()) },
    /** Runs for so many machine cycles, with no button down. About 2,100 are a millisecond at the double speed that the signer uses. */
    run(n) { keys = 0; while (n > 0) { const m = step(); tick(m); n -= m } },
    /** The other side of the link cable gives the clock for one byte, and gets one. Nothing comes back if the Game Boy isn't waiting for it. */
    swap(byte) { if (!(high[2] & 128) || high[2] & 1) return -1; const back = high[1]; high[1] = byte; high[2] &= 127; return back },
    read: (p, n) => Uint8Array.from({ length: n }, (_, i) => rd(p + i)),
  }
}
