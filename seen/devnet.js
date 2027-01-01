// The whole story on devnet, with the real Squads program and the real Seen: node devnet.js KEYFILE
// It makes a multisig of three where two have to agree, and a proposal to send SOL. Then it tries to vote with a proposal that
// was changed on the way to the screen, and after that with the true one. KEYFILE is a devnet key with about 0.01 test SOL.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import {
  AccountRole, address, appendTransactionMessageInstructions, createKeyPairSignerFromBytes, createSolanaRpc, createTransactionMessage, generateKeyPairSigner,
  getAddressDecoder, getAddressEncoder, getBase64EncodedWireTransaction, getProgramDerivedAddress, getSignatureFromTransaction, pipe, setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash, signTransactionMessageWithSigners,
} from "@solana/kit";

const SQUADS = address("SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf"), SEEN = address("A6zkTwVGEXBqKLJujrPyKfkMkrjnuNSTEPzuQxAJwBqv"), SYSTEM = address("11111111111111111111111111111111");
const rpc = createSolanaRpc(process.env.RPC ?? "https://api.devnet.solana.com");
if ((await rpc.getGenesisHash().send()) !== "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG") throw Error("This is only for devnet");
const me = await createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(readFileSync(process.argv[2])))), key = await generateKeyPairSigner();
const raw = (a) => getAddressEncoder().encode(a), join = (...p) => Uint8Array.from(p.flatMap((x) => [...x]));
const number = (v, size) => Uint8Array.from({ length: size }, (_, i) => Number((BigInt(v) >> BigInt(8 * i)) & 255n));
const call = (name) => createHash("sha256").update(`global:${name}`).digest().subarray(0, 8);
const find = async (...seeds) => (await getProgramDerivedAddress({ programAddress: SQUADS, seeds: ["multisig", ...seeds] }))[0];
const { READONLY, WRITABLE, READONLY_SIGNER, WRITABLE_SIGNER } = AccountRole;
const on = (a, role) => a.address ? { address: a.address, role, signer: a } : { address: a, role };
const read = async (a) => { const v = (await rpc.getAccountInfo(a, { encoding: "base64", commitment: "confirmed" }).send()).value; return v && new Uint8Array(Buffer.from(v.data[0], "base64")) };

async function send(instructions, { refused = false } = {}) {
  const { value: life } = await rpc.getLatestBlockhash({ commitment: "confirmed" }).send();
  const tx = await signTransactionMessageWithSigners(pipe(createTransactionMessage({ version: 0 }), (m) => setTransactionMessageFeePayerSigner(me, m), (m) => setTransactionMessageLifetimeUsingBlockhash(life, m), (m) => appendTransactionMessageInstructions(instructions, m)));
  const wire = getBase64EncodedWireTransaction(tx), id = getSignatureFromTransaction(tx);
  // With `refused` it is sent even though it is going to fail, so that the refusal is on chain for everybody to see.
  await rpc.sendTransaction(wire, { encoding: "base64", preflightCommitment: "confirmed", skipPreflight: refused }).send();
  for (let i = 0; i < 40; i++) { await new Promise((r) => setTimeout(r, 1000)); const s = (await rpc.getSignatureStatuses([id]).send()).value[0]; if (s?.err && !refused) throw Error(JSON.stringify(s.err)); if (s && s.confirmationStatus !== "processed") { if (refused && !s.err) throw Error(`Seen let a changed proposal through: ${id}`); return refused ? [id, JSON.stringify(s.err, (_, v) => typeof v === "bigint" ? Number(v) : v)] : id } }
  throw Error(`not confirmed: ${id}`);
}

const multisig = await find("multisig", raw(key.address)), config = await find("program_config"), settings = await read(config);
const fee = new DataView(settings.buffer).getBigUint64(40, true), treasury = getAddressDecoder().decode(settings.slice(48, 80));
if (fee > 1_000_000n) throw Error(`Squads asks ${fee} lamports for a new multisig here`);
const other = async () => raw((await generateKeyPairSigner()).address), friend = (await generateKeyPairSigner()).address;
const members = [raw(me.address), await other(), await other()], vault = await find(raw(multisig), "vault", [0]), n = number(1, 8);
const content = await find(raw(multisig), "transaction", n), proposal = await find(raw(multisig), "transaction", n, "proposal");
console.log("multisig", await send([{ programAddress: SQUADS, accounts: [on(config, READONLY), on(treasury, WRITABLE), on(multisig, WRITABLE), on(key, READONLY_SIGNER), on(me, WRITABLE_SIGNER), on(SYSTEM, READONLY)],
  data: join(call("multisig_create_v2"), [0], number(2, 2), number(3, 4), ...members.map((m) => join(m, [7])), number(0, 4), [0], [0]) }]), multisig);
const pay = join([1, 1, 1], [3], raw(vault), raw(friend), raw(SYSTEM), [1], [2], [2, 0, 1], number(12, 2), number(2, 4), number(5_000_000_000, 8), [0]);
console.log("proposal", await send([
  { programAddress: SQUADS, accounts: [on(multisig, WRITABLE), on(content, WRITABLE), on(me, READONLY_SIGNER), on(me, WRITABLE_SIGNER), on(SYSTEM, READONLY)], data: join(call("vault_transaction_create"), [0, 0], number(pay.length, 4), pay, [0]) },
  { programAddress: SQUADS, accounts: [on(multisig, READONLY), on(proposal, WRITABLE), on(me, READONLY_SIGNER), on(me, WRITABLE_SIGNER), on(SYSTEM, READONLY)], data: join(call("proposal_create"), n, [0]) }]), proposal);

const truth = await read(content), vote = { programAddress: SQUADS, accounts: [on(multisig, READONLY), on(me, WRITABLE_SIGNER), on(proposal, WRITABLE)], data: join(call("proposal_approve"), [0]) };
const check = (shown) => ({ programAddress: SEEN, accounts: [on(proposal, READONLY), on(content, READONLY)], data: shown });
console.log("content", content, truth.length, "bytes");
const lie = truth.slice(); lie.set(await other(), 126);
const votes = async () => new DataView((await read(proposal)).buffer).getUint32(58, true);
console.log("the screen showed someone else:", ...await send([check(lie), vote], { refused: true }));
if (await votes() !== 0) throw Error("there is a vote");
console.log("votes: 0 of 2");
console.log("the screen showed the truth:", await send([check(truth), vote]));
if (await votes() !== 1) throw Error("there is no vote");
console.log("votes: 1 of 2");
