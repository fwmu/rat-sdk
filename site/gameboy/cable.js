// What goes over the link cable: see src/cable.asm.
export function crc(bytes) {
  let c = 0xffff
  for (const b of bytes) { c ^= b << 8; for (let i = 0; i < 8; i++) c = (c << 1 ^ (c & 0x8000 ? 0x1021 : 0)) & 0xffff }
  return [c & 255, c >> 8]
}
/** A message, ready to send: one byte at a time, at least a millisecond apart. Each byte comes back with the next one. */
export function frame(message) {
  const body = [message.length & 255, message.length >> 8, ...message]
  return Uint8Array.from([82, 65, 84, 49, ...body, ...crc(body)])
}
/** Finds the signature in what the Game Boy sends. Check it with the public key as well. */
export class Signature {
  last = []
  take(byte) {
    this.last.push(byte); if (this.last.length > 70) this.last.shift()
    const l = this.last; if (l.length < 70 || l[0] !== 82 || l[1] !== 83 || l[2] !== 73 || l[3] !== 71) return
    const s = l.slice(4, 68), [lo, hi] = crc(s); if (l[68] === lo && l[69] === hi) this.done = Uint8Array.from(s)
  }
}

const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("")
/** A Pico with pico/main.py, on a port of the Web Serial API that is open already. */
export class Cable {
  constructor(port) { this.write = port.writable.getWriter(); this.read = port.readable.getReader(); this.text = "" }
  /** Sends a line and waits for the answer to it. */
  async ask(line, ms = 5000) {
    await this.write.write(new TextEncoder().encode(line + "\n"))
    let timer; const late = new Promise((_, no) => { timer = setTimeout(() => no(new Error("The Pico doesn’t answer.")), ms) })
    try {
      for (;;) {
        const end = this.text.indexOf("\n")
        if (end >= 0) { const l = this.text.slice(0, end).trim(); this.text = this.text.slice(end + 1); if (l && l !== line) return l; continue }   // some repeat what they get, and an answer never looks like a question
        const { value, done } = await Promise.race([this.read.read(), late])
        if (done) throw new Error("The Pico is gone.")
        this.text += new TextDecoder().decode(value)
      }
    } finally { clearTimeout(timer) }
  }
  async hello() { if (await this.ask("?") !== "pocket-signer 1") throw new Error("That isn’t a Pico with the signer’s program.") }
  async swap(bytes) {
    const a = await this.ask("x" + hex(bytes))
    if (a.length !== 1 + bytes.length * 2 || !/^=[0-9a-f]+$/.test(a)) throw new Error("The Pico answered something odd.")
    return Uint8Array.from(a.slice(1).match(/../g), h => parseInt(h, 16))
  }
  /** Gives a message to the Game Boy. It must be waiting for one. */
  async send(message) {
    const f = frame(message); let was
    for (let i = 0; i < f.length; i += 32) {
      const part = f.subarray(i, i + 32), back = await this.swap(part)
      for (let j = 0; j < part.length; j++) { if (was !== undefined && back[j] !== was) throw new Error("The Game Boy didn’t get it. Is it waiting for the cable?"); was = part[j] }
    }
  }
  /** Waits for the signature, for as long as `go()` says so. */
  async signature(go) {
    const s = new Signature()
    while (go()) { for (const b of await this.swap(new Uint8Array(35))) { s.take(b); if (s.done) return s.done } }
  }
}
