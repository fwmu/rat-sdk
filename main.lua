local REAL = require("lib.real")
local function cut(a, s) if not a then return nil end local from, n = s.offset, s.length -- base64 of a slice whose start is a multiple of 3
  local part = a[2]:sub(from // 3 * 4 + 1, (from + n) // 3 * 4); return { owner = a[1], data = { part, "base64" } } end
rpc = { call = function(m, p, cb) timer.after(300, function() if m == "getAccountInfo" then cb(true, { value = cut(REAL[p[1]], p[2].dataSlice) }) else local v = {} for i, w in ipairs(p[1]) do v[i] = cut(REAL[w], p[2].dataSlice) end cb(true, { value = v }) end end) end }
storage.set("multisig", "CvBsM2RYvxRgfSsohFXr4gqmUC45aHNKSAn3F4At7Q4w")
-- Second screen: what a Squads proposal really does, read from the chain by the badge itself.
-- A multisig vote is only as good as the screen it was read on. This one isn't on your laptop.
-- It only reads. Nothing is signed here and no key comes near it. Permission: rpc. Needs Solana OS 2.1.0.
local R = require("lib.read")
local DEMO = "EuAGrG7VTy4hqbivKgjVpy9fQRW6Svg9hyXnvEQKJLgH"
local CHUNK, SHOWN = 2400, 8 -- bytes per read (an answer holds about 3.5 KB), and how many proposals are listed

ui.bg("bg")
if not (solana and solana.pda) then ui.label(8, 8, "Needs Solana OS 2.1.0 or later", { w = 304 }) ui.hint("CANCEL exit") return end
local SQUADS = solana.decode(R.SQUADS)
local address, squad = storage.get("multisig") or DEMO, nil
local round, page = 0, "list" -- an answer to an older question is dropped
local open, look              -- forward: show the list, and show one proposal

local B64 = {}
for i = 1, 64 do B64[("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"):byte(i)] = i - 1 end
local function unbase64(s)
  if type(s) ~= "string" or #s % 4 ~= 0 then error("The answer isn't base64.", 0) end
  local out, pad = {}, #s:match("=*$")
  if pad > 2 then error("The answer isn't base64.", 0) end
  for i = 1, #s, 4 do
    local a, b, c, d = s:byte(i, i + 3); local last = i + 3 == #s
    a, b, c, d = B64[a], B64[b], B64[c] or last and pad == 2 and 0, B64[d] or last and pad > 0 and 0
    if not (a and b and c and d) then error("The answer isn't base64.", 0) end
    out[#out + 1] = string.char(a << 2 | b >> 4, (b & 15) << 4 | c >> 2, (c & 3) << 6 | d)
  end
  local all = table.concat(out); return all:sub(1, #all - pad)
end
local function at(...) return solana.encode((solana.pda({ "multisig", ... }, SQUADS))) end
local function short(a) return a:sub(1, 4) .. ".." .. a:sub(-4) end

-- Runs f, and says what went wrong in place of an answer. Nothing half-read is ever shown.
local function try(mine, f) local ok, why = pcall(f) if not ok and mine == round then look(nil, tostring(why)) end end

-- All bytes of an account, or those from `first` on. It has to belong to `owner`.
local function account(where, owner, mine, f, from, so_far)
  from, so_far = from or 0, so_far or {}
  rpc.call("getAccountInfo", { where, { encoding = "base64", commitment = "confirmed", dataSlice = { offset = from, length = CHUNK } } }, function(ok, r)
    if mine ~= round then return end
    try(mine, function()
      if not ok then error(r, 0) end
      if not r.value then error("There is no account at " .. short(where) .. ".", 0) end
      if r.value.owner ~= owner then error(short(where) .. " belongs to another program.", 0) end
      local part = unbase64(r.value.data[1]); so_far[#so_far + 1] = part
      if #part == CHUNK then
        if #so_far >= 8 then error("This account is too big for a badge.", 0) end
        return account(where, owner, mine, f, from + CHUNK, so_far)
      end
      f(table.concat(so_far))
    end)
  end)
end

-- The addresses that the steps point at. Those in lookup tables come from the chain, writable ones first.
local function addresses(t, mine, f)
  local found, n = {}, 0
  local function all()
    local out = {}; for i, k in ipairs(t.keys) do out[i] = k end
    for _, part in ipairs { "writes", "reads" } do
      for i, table_ in ipairs(t.tables) do
        for _, k in ipairs(table_[part]) do
          local key = found[i]:sub(57 + k * 32, 88 + k * 32)
          if #key ~= 32 then error("A lookup table is too short.", 0) end
          out[#out + 1] = solana.encode(key)
        end
      end
    end
    f(out)
  end
  local function next_()
    n = n + 1; if not t.tables[n] then return all() end
    account(t.tables[n].at, "AddressLookupTab1e1111111111111111111111111", mine, function(data) found[n] = data; next_() end)
  end
  next_()
end

-- One step fills the screen. The last page says what you have seen, and what nobody could read.
local function steps(n, status, lines)
  local i, unknown = 1, 0
  for _, l in ipairs(lines) do if l.unknown then unknown = unknown + 1 end end
  local function draw()
    ui.clear(); page = "steps"
    ui.label(8, 6, "#" .. n .. "  " .. status, { color = "dim" })
    ui.label(8, 6, i > #lines and "end" or i .. " of " .. #lines, { color = "dim", w = 304, align = "right" })
    local l = lines[i]
    if l then
      local color = (l.care or l.unknown) and "orange" or "text"
      ui.rect(0, 28, 4, 46, { color = color == "text" and "green" or color })
      ui.label(14, 28, l.say, { size = 20, w = 296, color = color })
      local y = 84
      for _, p in ipairs { { "from", l.from }, { "to", l.to }, { "token", l.mint } } do
        if p[2] then
          ui.label(14, y, p[1], { size = 12, color = "dim" })
          ui.label(64, y, p[2]:sub(1, 22) .. "\n" .. p[2]:sub(23), { size = 12 }); y = y + 33
        end
      end
      local more = l.unknown and "The badge can't read this step. Don't approve what you can't read." or l.more
      if more and y < 190 then ui.label(14, y, #more > 120 and more:sub(1, 117) .. "..." or more, { size = 12, color = "dim", w = 296 }) end
    else
      ui.label(14, 40, unknown > 0 and unknown .. (unknown == 1 and " step" or " steps") .. " could not be read" or "That is everything it does", { size = 20, w = 296, color = unknown > 0 and "orange" or "green" })
      ui.label(14, 100, "You saw " .. #lines .. (#lines == 1 and " step." or " steps.") .. " Does your computer show the same?", { w = 296 })
    end
    ui.hint("LEFT RIGHT steps   CANCEL back")
  end
  function on_key(key)
    if key == "right" or key == "select" then i = math.min(i + 1, #lines + 1) draw() return true end
    if key == "left" then i = math.max(i - 1, 1) draw() return true end
    if key == "back" then open() return true end
  end
  draw()
end

local function ask()
  ui.input("Multisig address", 44, function(text)
    if not text then return end
    local key = solana.decode(text)
    if not key or #key ~= 32 then ui.toast("That isn't an address") return end
    address = text; storage.set("multisig", text); open()
  end)
end

function look(n, problem)
  ui.clear(); page = "wait"
  ui.label(8, 6, n and "#" .. n or short(address), { color = "dim" })
  ui.label(14, 60, problem or "Reading it from the chain...", { size = 20, w = 296, color = problem and "orange" or "text" })
  ui.hint(problem and "SELECT again   RIGHT address   CANCEL exit" or "CANCEL back")
  function on_key(key)
    if key == "back" and not problem then open() return true end
    if key == "select" and problem then open() return true end
    if key == "right" and problem then ask() return true end
  end
  if problem then round = round + 1 return end
  round = round + 1; local mine = round
  local number = string.pack("<I4I4", n, 0)
  account(at(solana.decode(address), "transaction", number), R.SQUADS, mine, function(data)
    local t = R.read(data)
    if not t or t.kind == "batch" then error("The badge can't read this kind of proposal.", 0) end
    -- The address already follows from both, and the account has to say so too.
    if t.multisig ~= address or t.number ~= tostring(n) then error("This proposal is for something else.", 0) end
    local status = squad.status[n] or "No vote yet"
    if t.kind == "settings" then return steps(n, status, t.lines) end
    if t.kind ~= "transfers" then error("This isn't a proposal.", 0) end
    addresses(t, mine, function(all) steps(n, status, R.explain(t, all)) end)
  end)
end

local function list()
  ui.clear(); page = "list"
  ui.label(8, 4, short(address), { size = 14 })
  ui.label(8, 4, squad.need .. " of " .. #squad.members .. " must approve", { w = 304, align = "right", color = "dim" })
  local rows = {}
  for _, n in ipairs(squad.numbers) do rows[#rows + 1] = { title = "Proposal " .. n, sub = squad.status[n] or "No vote yet", right = squad.votes[n] or "" } end
  ui.list(0, 26, ui.W, ui.H - 42, #rows > 0 and rows or { "No proposals yet" }, { on_select = function(i) if squad.numbers[i] then look(squad.numbers[i]) end end })
  ui.hint("SELECT read it   RIGHT address   CANCEL exit")
  function on_key(key) if key == "right" then ask() return true end end
end

function open()
  ui.clear(); page = "wait"; round = round + 1; local mine = round
  ui.label(8, 6, short(address), { color = "dim" }); ui.label(14, 60, "Reading it from the chain...", { size = 20, w = 296 }); ui.hint("CANCEL exit")
  function on_key() end
  account(address, R.SQUADS, mine, function(data)
    local m = R.read(data); if not m or m.kind ~= "multisig" then error("This isn't a Squads multisig.", 0) end
    squad = m; m.numbers, m.status, m.votes = {}, {}, {}
    local last = math.tointeger(tonumber(m.last)); if not last or #m.last > 9 then error("Too many proposals for a badge.", 0) end
    for n = last, math.max(1, last - SHOWN + 1), -1 do m.numbers[#m.numbers + 1] = n end
    local from = 1
    local function some()
      local where = {}
      for i = from, math.min(from + 3, #m.numbers) do where[#where + 1] = at(solana.decode(address), "transaction", string.pack("<I4I4", m.numbers[i], 0), "proposal") end
      if #where == 0 then return list() end
      rpc.call("getMultipleAccounts", { where, { encoding = "base64", commitment = "confirmed", dataSlice = { offset = 0, length = 420 } } }, function(ok, r)
        if mine ~= round then return end
        try(mine, function()
          if not ok then error(r, 0) end
          for i = 1, #where do
            local a, n = r.value[i], m.numbers[from + i - 1]
            if a and a.owner == R.SQUADS then
              local ok_, p = pcall(R.read, unbase64(a.data[1]))
              if ok_ and p and p.kind == "proposal" and p.number == tostring(n) and p.multisig == address then m.status[n] = p.status; m.votes[n] = #p.yes .. " yes" else m.status[n] = "Can't read the votes" end
            end
          end
          from = from + 4; some()
        end)
      end)
    end
    some()
  end)
end
open()
