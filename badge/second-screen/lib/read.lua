-- Reads a Squads v4 account byte by byte and says in plain words what it does. What it doesn't know, it says so.
-- It never skips a byte: if something is left over or cut short, it raises an error. The same rules as site/seen/read.js.
local M = {}
M.SQUADS = "SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf"
local PROGRAMS = {
  ["11111111111111111111111111111111"] = "System", TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA = "Token", TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb = "Token-2022",
  ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL = "Token accounts", ComputeBudget111111111111111111111111111111 = "Compute budget", MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr = "Memo",
  BPFLoaderUpgradeab1e11111111111111111111111 = "Program loader", Stake11111111111111111111111111111111111111 = "Stake", Vote111111111111111111111111111111111111111 = "Vote", [M.SQUADS] = "Squads",
}
local TOKENS = { EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v = "USDC", Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB = "USDT", So11111111111111111111111111111111111111112 = "wrapped SOL" }
local KINDS = { ["1a5ebdbb74883521"] = "proposal", a8faa264510ea2cf = "transfers", ["5e080423718b8b70"] = "settings", e07479ba44a14fec = "multisig", ["9cc2462c1658892c"] = "batch" }

local function hex(s) return (s:gsub(".", function(c) return ("%02x"):format(c:byte()) end)) end

-- Little-endian bytes as decimal digits. The badge's numbers have 32 bits, so this divides by hand.
local function decimal(s)
  local digits = { 0 }
  for i = #s, 1, -1 do
    local carry = s:byte(i)
    for j = 1, #digits do local v = digits[j] * 256 + carry; digits[j] = v % 10000; carry = v // 10000 end
    while carry > 0 do digits[#digits + 1] = carry % 10000; carry = carry // 10000 end
  end
  local out = { tostring(digits[#digits]) }
  for j = #digits - 1, 1, -1 do out[#out + 1] = ("%04d"):format(digits[j]) end
  return table.concat(out)
end
M.decimal = decimal

-- Takes bytes from the front. Raises an error when they run out.
local Bytes = {}; Bytes.__index = Bytes
local function bytes(data) return setmetatable({ data = data, at = 1 }, Bytes) end
function Bytes:take(n)
  if n < 0 or n > #self.data - self.at + 1 then error("It ends too early.", 0) end
  local s = self.data:sub(self.at, self.at + n - 1); self.at = self.at + n; return s
end
function Bytes:u8() return self:take(1):byte() end
function Bytes:number(size) return decimal(self:take(size)) end
function Bytes:size() local n = string.unpack("<i4", self:take(4)); if n < 0 or n > #self.data then error("A list that is too long.", 0) end return n end
function Bytes:what() return (string.unpack("<i4", self:take(4))) end
function Bytes:flag() local b = self:u8(); if b > 1 then error("A yes or no that is neither.", 0) end return b == 1 end
function Bytes:key() return solana.encode(self:take(32)) end
function Bytes:list(f) local n, out = self:size(), {}; for i = 1, n do out[i] = f(self) end return out end
function Bytes:done(pad)
  local rest = self.data:sub(self.at)
  if pad and rest:find("[^\0]") or not pad and rest ~= "" then error("There are bytes left over.", 0) end
end
local function indexes(b) return { b:take(b:size()):byte(1, -1) } end

local function coin(n, digits)
  local s = ("0"):rep(digits + 1 - #n) .. n
  local whole, rest = s:sub(1, #s - digits), digits > 0 and s:sub(-digits):gsub("0+$", "") or ""
  whole = whole:reverse():gsub("(%d%d%d)", "%1,"):reverse():gsub("^,", "")
  return whole .. (rest ~= "" and "." .. rest or "")
end
M.coin = coin

local STATUS = { [0] = "Draft", "Open for votes", "Rejected", "Approved", "Executing", "Done", "Cancelled" }
local read = {}
function read.proposal(b)
  local p = { kind = "proposal", multisig = b:key(), number = b:number(8) }
  local s = b:u8(); p.status = STATUS[s] or error("A status that Squads doesn't have.", 0)
  if s ~= 4 then b:take(8) end
  b:u8(); p.yes = b:list(Bytes.key); p.no = b:list(Bytes.key); b:list(Bytes.key)
  return p -- Squads keeps room for more votes after this, so the rest is not ours to judge.
end
function read.multisig(b)
  b:key(); local control = b:key(); local need, wait = b:number(2), b:number(4)
  local last, stale = b:number(8), b:number(8); if b:flag() then b:key() end b:u8()
  return { kind = "multisig", control = control ~= ("1"):rep(32) and control or nil, need = need, wait = wait, last = last, stale = stale,
    members = b:list(function() local key = b:key(); b:u8(); return key end) }
end
function read.transfers(b)
  local t = { kind = "transfers", multisig = b:key(), by = b:key(), number = b:number(8) }
  b:u8(); t.vault = b:u8(); b:u8(); b:take(b:size()); b:take(3)
  t.keys = b:list(Bytes.key)
  t.steps = b:list(function() return { program = b:u8(), accounts = indexes(b), data = b:take(b:size()) } end)
  t.tables = b:list(function() return { at = b:key(), writes = indexes(b), reads = indexes(b) } end)
  b:done(); return t
end
local PERIOD = { [0] = "once", "a day", "a week", "a month" }
function read.settings(b)
  local t = { kind = "settings", multisig = b:key(), by = b:key(), number = b:number(8) }; b:u8()
  t.lines = b:list(function()
    local what = b:u8()
    if what == 0 then
      local key, mask, may = b:key(), b:u8(), {}
      for i, name in ipairs { "propose", "vote", "execute" } do if mask >> (i - 1) & 1 == 1 then may[#may + 1] = name end end
      return { say = "Add a member", to = key, more = "They may " .. (may[1] and table.concat(may, ", ") or "nothing") .. ".", care = true }
    end
    if what == 1 then return { say = "Remove a member", to = b:key(), care = true } end
    if what == 2 then return { say = "Change the votes needed to " .. b:number(2), care = true } end
    if what == 3 then return { say = "Wait " .. b:number(4) .. " seconds between the vote and the payment", care = true } end
    if what == 4 then
      b:key(); local vault, mint, amount, period = b:u8(), b:key(), b:number(8), PERIOD[b:u8()]
      local members, to = b:list(Bytes.key), b:list(Bytes.key)
      if not period then error("A period that Squads doesn't have.", 0) end
      local sol = mint == ("1"):rep(32)
      return { say = "Let members spend without a vote: " .. (sol and coin(amount, 9) .. " SOL" or amount .. " units of a token") .. " " .. period,
        more = ("From vault %d. %d %s, to %s."):format(vault, #members, #members == 1 and "member" or "members", #to > 0 and #to .. " addresses" or "any address"), care = true }
    end
    if what == 5 then return { say = "Remove a spending limit", to = b:key() } end
    if what == 6 then if b:flag() then return { say = "Change who gets rent back", to = b:key() } end return { say = "Nobody gets rent back" } end
    error("A change that we don't know.", 0)
  end)
  b:done(true); return t
end

--- What an account of Squads says. Nil if it isn't one that we know.
function M.read(data)
  if #data < 8 then return nil end
  local kind = KINDS[hex(data:sub(1, 8))]
  if kind == "batch" then return { kind = kind } end
  if not kind then return nil end
  local b = bytes(data); b:take(8); return read[kind](b)
end

local function known(name, d, at, need, step)
  if name == "System" then
    local what = d:what()
    if what == 2 then local amount = d:number(8); d:done(); need(2); return { say = "Send " .. coin(amount, 9) .. " SOL", from = at(0), to = at(1) } end
    if what == 0 then local amount, size, owner = d:number(8), d:number(8), d:key(); d:done(); need(2); return { say = "Make an account with " .. coin(amount, 9) .. " SOL", to = at(1), more = size .. " bytes, owned by " .. owner } end
    if what == 1 then local owner = d:key(); d:done(); need(1); return { say = "Hand an account over to another program", from = at(0), to = owner, care = true } end
    if what == 4 then d:done(); need(3); return { say = "Use up a durable nonce", to = at(0) } end
  elseif name == "Token" or name == "Token-2022" then
    local what = d:u8()
    if what == 3 then local n = d:number(8); d:done(); need(3); return { say = "Send tokens", from = at(0), to = at(1), care = true, more = n .. " units. This kind of transfer doesn't say which token." } end
    if what == 12 then local n, digits = d:number(8), d:u8(); d:done(); need(4); return { say = "Send " .. coin(n, digits) .. " " .. (TOKENS[at(1)] or "tokens"), from = at(0), mint = at(1), to = at(2) } end
    if what == 4 then local n = d:number(8); d:done(); need(3); return { say = "Let someone else spend " .. n .. " units of a token", from = at(0), to = at(1), care = true } end
    if what == 13 then local n, digits = d:number(8), d:u8(); d:done(); need(4); return { say = "Let someone else spend " .. coin(n, digits) .. " tokens", from = at(0), mint = at(1), to = at(2), care = true } end
    if what == 5 then d:done(); need(2); return { say = "Stop someone else from spending tokens", to = at(0) } end
    if what == 6 then
      local which, to = d:u8(), nil; if d:flag() then to = d:key() end d:done(); need(2)
      local s = ({ [0] = "who can mint", "who can freeze", "who owns the account", "who can close the account" })[which]
      if s then return { say = (to and "Change " or "Give up forever ") .. s, from = at(0), to = to, care = true } end
    end
    if what == 7 then local n = d:number(8); d:done(); need(3); return { say = "Mint new tokens", more = n .. " units", mint = at(0), to = at(1), care = true } end
    if what == 14 then local n, digits = d:number(8), d:u8(); d:done(); need(3); return { say = "Mint " .. coin(n, digits) .. " new tokens", mint = at(0), to = at(1), care = true } end
    if what == 8 then local n = d:number(8); d:done(); need(3); return { say = "Burn tokens", more = n .. " units", mint = at(1), from = at(0), care = true } end
    if what == 15 then local n, digits = d:number(8), d:u8(); d:done(); need(3); return { say = "Burn " .. coin(n, digits) .. " tokens", mint = at(1), from = at(0), care = true } end
    if what == 17 then d:done(); need(1); return { say = "Count the wrapped SOL in an account again", to = at(0) } end
    if what == 9 then d:done(); need(3); return { say = "Close a token account", from = at(0), to = at(1), more = "What is left in SOL goes to the address above." } end
  elseif name == "Vote" then
    if d:what() == 3 then local n = d:number(8); d:done(); need(3); return { say = "Take " .. coin(n, 9) .. " SOL out of a vote account", from = at(0), to = at(1) } end
  elseif name == "Token accounts" then
    if step.data == "" or step.data == "\0" or step.data == "\1" then need(4); return { say = "Make a token account", to = at(1), mint = at(3), more = "For " .. tostring(at(2)) } end
  elseif name == "Program loader" then
    local what = d:what()
    if what == 3 then need(7); return { say = "Replace a program's code", to = at(1), from = at(2), more = "Check that the new code is the code you were promised.", care = true } end
    if what == 4 then d:done(); need(2); return { say = at(2) and "Change who can replace a program's code" or "Make a program's code final", from = at(0), to = at(2), care = true } end
    if what == 7 then d:done(); need(3); return { say = "Change who can replace a program's code", from = at(0), to = at(2), care = true } end
    if what == 5 then need(2); return { say = "Close a program and take its SOL", from = at(0), to = at(1), care = true } end
  elseif name == "Stake" then
    local what = d:what()
    if what == 2 then d:done(); need(2); return { say = "Stake with a validator", from = at(0), to = at(1) } end
    if what == 3 then local n = d:number(8); d:done(); need(2); return { say = "Split off " .. coin(n, 9) .. " staked SOL", from = at(0), to = at(1) } end
    if what == 4 then local n = d:number(8); d:done(); need(2); return { say = "Take " .. coin(n, 9) .. " SOL out of staking", from = at(0), to = at(1) } end
    if what == 5 then d:done(); need(1); return { say = "Stop staking", from = at(0) } end
  elseif name == "Memo" then if utf8.len(step.data) then return { say = "Leave a note", more = step.data } end
  elseif name == "Compute budget" then return { say = "Set what the payment may cost to run" } end
end

--- One line for each step. `all` holds the addresses in the order that the steps point at them, lookup tables included.
function M.explain(t, all)
  local lines = {}
  for i, step in ipairs(t.steps) do
    local function at(n) local k = step.accounts[n + 1]; return k and all[k + 1] end
    local function need(n) if #step.accounts < n then error("Too few accounts.", 0) end end
    local program = all[step.program + 1]; local name = PROGRAMS[program]
    local ok, line = pcall(known, name, bytes(step.data), at, need, step)
    if not (ok and line) then
      line = { say = program and "Call " .. (name or "a program that we can't read") or "Call a program from a lookup table", to = program, raw = hex(step.data), unknown = true }
    end
    lines[i] = line
  end
  return lines
end
return M
