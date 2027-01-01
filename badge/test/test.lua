-- Our Lua reader and the whole badge app, on the badge's own Lua, against real accounts from mainnet.
local APP = arg[1]; local real = compile(readfile("real.lua"), "real")(); local pass = 0
local function ok(v, why) if not v then error("FAIL " .. why, 0) end pass = pass + 1 end
local B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
local function conv(src, base, to) local out = { 0 } for i = 1, #src do local c = src[i] for j = 1, #out do c = c + out[j] * base; out[j] = c % to; c = c // to end while c > 0 do out[#out + 1] = c % to; c = c // to end end if #out == 1 and out[1] == 0 then out = {} end return out end
solana = {}
function solana.encode(b) local o, d = {}, conv({ b:byte(1, -1) }, 256, 58) for _ = 1, #b:match("^\0*") do o[#o + 1] = "1" end for j = #d, 1, -1 do o[#o + 1] = B58:sub(d[j] + 1, d[j] + 1) end return table.concat(o) end
function solana.decode(t) local s = {} for i = 1, #t do local p = B58:find(t:sub(i, i), 1, true) if not p then return nil, "not base58" end s[i] = p - 1 end local o, d = {}, conv(s, 58, 256) for _ = 1, #t:match("^1*") do o[#o + 1] = "\0" end for j = #d, 1, -1 do o[#o + 1] = string.char(d[j]) end return table.concat(o) end
local b64 = {} for i = 1, 64 do b64[("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"):sub(i, i)] = i - 1 end
local function from64(s) local o = {} s = s:gsub("=", "") local v, n = 0, 0 for ch in s:gmatch(".") do v = (v << 6 | b64[ch]) & 0xffffff; n = n + 6 if n >= 8 then n = n - 8; o[#o + 1] = string.char(v >> n & 255) end end return table.concat(o) end
local C = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
local function to64(s) local o = {} for i = 1, #s, 3 do local a, b, c = s:byte(i, i + 2) local v = a << 16 | (b or 0) << 8 | (c or 0) local function k(n) local x = v >> n & 63 return C:sub(x + 1, x + 1) end o[#o + 1] = k(18) .. k(12) .. (b and k(6) or "=") .. (c and k(0) or "=") end return table.concat(o) end
local R = compile(readfile(APP .. "/lib/read.lua"), "@read.lua")()

-- 1. The same words as the website, for every real account.
local got = {}
local function s(x) return x == nil and "" or tostring(x) end
for _, a in ipairs(real) do
  a.data = from64(a[2]); local r = R.read(a.data)
  got[#got + 1] = table.concat({ a[1], r.kind, r.multisig, r.number, s(r.status), table.concat(r.yes or {}, ","), table.concat(r.no or {}, ",") }, "|")
  local all = {} for i, k in ipairs(r.keys or {}) do all[i] = k end
  for _, p in ipairs { { "writes", "W" }, { "reads", "R" } } do for _, t in ipairs(r.tables or {}) do for _, i in ipairs(t[p[1]]) do all[#all + 1] = p[2] .. t.at .. ":" .. i end end end
  for _, l in ipairs(r.lines or r.steps and R.explain(r, all) or {}) do got[#got + 1] = "  " .. table.concat({ s(l.say), s(l.from), s(l.to), s(l.mint), s(l.more), s(l.care or false), s(l.unknown or false) }, "|") end
end
local i = 0 for want in readfile("gold.txt"):gmatch("([^\n]*)\n") do i = i + 1 ok(got[i] == want, "line " .. i .. "\n want " .. want .. "\n got  " .. s(got[i])) end ok(i == #got, "count")
-- 2. Cut short anywhere, or with a byte more: refused.
local cuts = 0
for _, a in ipairs(real) do if a[5] == "V" then for n = 8, #a.data - 1 do ok(not pcall(R.read, a.data:sub(1, n)), "cut " .. n) cuts = cuts + 1 end ok(not pcall(R.read, a.data .. "\0"), "longer") end end
ok(R.coin("1234567890123456789", 9) == "1,234,567,890.123456789" and R.coin("1", 9) == "0.000000001" and R.coin("0", 9) == "0" and R.decimal(("\255"):rep(8)) == "18446744073709551615" and R.coin("7", 0) == "7", "amounts")

-- A step with a byte too many or too few is never explained, and yes, no and cancelled votes don't mix.
local pay = "\2\0\0\0" .. ("\0\242\5\42\1\0\0\0")
local function one(data, accounts) return R.explain({ steps = { { program = 2, accounts = accounts or { 0, 1 }, data = data } } }, { "a", "b", "11111111111111111111111111111111" })[1] end
ok(one(pay).say == "Send 5 SOL" and one(pay).from == "a" and one(pay).to == "b", "pay")
for _, l in ipairs { one(pay .. "\0"), one(pay:sub(1, -2)), one(pay, { 0 }), one("\99\0\0\0") } do ok(l.unknown, "unknown step") end
local function key(n) return ("\0"):rep(31) .. string.char(n) end
local function who(...) local o = string.pack("<I4", select("#", ...)) for _, n in ipairs { ... } do o = o .. key(n) end return o end
local p = R.read("\x1a\x5e\xbd\xbb\x74\x88\x35\x21" .. key(9) .. string.pack("<I4I4", 7, 0) .. "\1" .. ("\0"):rep(8) .. "\255" .. who(1, 2) .. who(3) .. who(4, 5, 6) .. "\0\0")
ok(p.number == "7" and p.status == "Open for votes" and #p.yes == 2 and #p.no == 1 and p.no[1] == solana.encode(key(3)), "votes")

-- 3. The app itself, driven by keys, for every multisig in the sample.
local chain, keep, screen, queue, chosen, worst = {}, {}, {}, {}, nil, 0
for _, a in ipairs(real) do chain[a[1]] = { owner = R.SQUADS, data = a.data } end
local function thing(t) screen[#screen + 1] = t or "" return { text = function() end, remove = function() end } end
ui = { W = 320, H = 218, bg = function() end, clear = function() screen = {}; chosen = nil end, label = function(x, y, t, o) assert(#t <= 200, "label too long: " .. t) return thing(t) end, rect = function() return thing() end, hint = function(t) assert(#t <= 48, t) end, toast = function(t) thing(t) end,
  list = function(x, y, w, h, items, o) for _, it in ipairs(items) do thing(type(it) == "table" and it.title .. " / " .. it.sub .. " / " .. it.right or it) end chosen = o.on_select return {} end, input = function(_, _, f) ui.typed = f end }
storage = { get = function(k) return keep[k] end, set = function(k, v) keep[k] = v end }
solana.pda = function(seeds, program)
  assert(program == solana.decode(R.SQUADS) and seeds[1] == "multisig" and seeds[3] == "transaction" and #seeds[4] == 8)
  local ms, n = solana.encode(seeds[2]), tostring((string.unpack("<I4", seeds[4])))
  for _, a in ipairs(real) do if a[3] == ms and a[4] == n and (a[5] == "P") == (seeds[5] == "proposal") then return solana.decode(a[1]), 255 end end
  return ("\7"):rep(28) .. string.pack("<I4", tonumber(n) * 2 + (seeds[5] and 1 or 0)), 255
end
local mode, calls = nil, 0
local function answer(where, o) local a = chain[where] if not a then return nil end return { owner = mode == "stranger" and "11111111111111111111111111111111" or a.owner, space = #a.data, data = { mode == "junk" and "!!!!" or to64(a.data:sub(o.dataSlice.offset + 1, o.dataSlice.offset + o.dataSlice.length)), "base64" } } end
rpc = { call = function(m, p, cb) calls = calls + 1 queue[#queue + 1] = function()
  if mode == "offline" then return cb(false, "offline") end
  if m == "getAccountInfo" then assert(p[2].dataSlice.length <= 2400) return cb(true, { value = answer(p[1], p[2]) }) end
  assert(m == "getMultipleAccounts" and #p[1] <= 5); local v = {} for i, w in ipairs(p[1]) do v[i] = answer(w, p[2]) end cb(true, { value = v }) end end }
local function run() while #queue > 0 do local f = table.remove(queue, 1) spent() f() local n = spent() worst = math.max(worst, n) end end
local le = function(n, size) local o = {} for i = 1, size do o[i] = string.char(n & 255); n = n >> 8 end return table.concat(o) end
local unhex = function(h) return (h:gsub("..", function(x) return string.char(tonumber(x, 16)) end)) end
require = function() return R end
local function start(ms) keep.multisig = ms; screen, queue = {}, {}; compile(readfile(APP .. "/main.lua"), "@main.lua")() run() end
local has = function(t) return table.concat(screen, "\n"):find(t, 1, true) end
local seen, pages = 0, 0
for _, a in ipairs(real) do if a[5] ~= "P" then
  local r, key = R.read(a.data), solana.decode(a[3])
  chain[a[3]] = { owner = R.SQUADS, data = unhex("e07479ba44a14fec") .. key .. ("\0"):rep(32) .. le(2, 2) .. le(0, 4) .. le(tonumber(a[4]), 8) .. le(0, 8) .. "\0\255" .. le(3, 4) .. (key .. "\7"):rep(3) }
  for _, t in ipairs(r.tables or {}) do chain[t.at] = { owner = "AddressLookupTab1e1111111111111111111111111", data = ("\0"):rep(56) .. ("\9"):rep(32 * 256) } end
  mode = nil; start(a[3]); ok(has("2 of 3 must approve") and has("Proposal " .. a[4]), "list of " .. a[3] .. "\n" .. table.concat(screen, "\n"))
  chosen(1) run(); local lines, n = #(r.lines or r.steps), 0
  ok(has("1 of " .. lines) or lines == 0, "opens " .. a[1] .. "\n" .. table.concat(screen, "\n"))
  while not has("Does your computer") do spent() on_key("right", false) worst = math.max(worst, spent()); n = n + 1 pages = pages + 1 ok(n <= lines, "pages") end
  ok(n == lines, "sees every step"); seen = seen + 1
  -- 4. What a broken or lying answer does: an error on the screen, never steps.
  on_key("back") run(); for _, m in ipairs { "stranger", "junk", "offline" } do mode = m; if chosen then chosen(1) run() ok(not has(" of " .. lines .. "\n") and (has("belongs") or has("base64") or has("offline")), m .. "\n" .. table.concat(screen, "\n")) end mode = nil; on_key("select") run() end
  -- A proposal that says it is for another multisig.
  local good = chain[a[1]]; chain[a[1]] = { owner = R.SQUADS, data = a.data:sub(1, 8) .. ("\5"):rep(32) .. a.data:sub(41) }; chosen(1) run() ok(has("something else"), "other multisig"); chain[a[1]] = good
end end
-- 5. Leaving while an answer is on its way, and typing an address.
on_key("select") run() chosen(1) on_key("back") run() ok(has("must approve"), "late answer is dropped")
on_key("right") ui.typed("nonsense0") ok(has("isn't an address"), "typo") ui.typed(nil)
ok(worst < 200000, "budget " .. worst)
print(("%d checks: %d lines as on the website, %d cuts refused, %d proposals and %d pages in the app, %d calls. Most work in one go: %d of 200000"):format(pass, #got, cuts, seen, pages, calls, worst))
