// The price rules that every launchpad here shares, so that they differ only in their framework.
//
// The price follows a constant product, `sol * tokens`, that starts from amounts that aren't
// really there. All rounding goes against the trader, so the curve can always pay everyone back.

/// Every coin has a billion tokens with six decimals.
pub const DECIMALS: u8 = 6;
pub const SUPPLY: u64 = 1_000_000_000_000_000;
/// Where `sol` and `tokens` start.
pub const START_SOL: u64 = 30_000_000_000;
pub const START_TOKENS: u64 = 1_073_000_000_000_000;
/// Trading stops for good when `tokens` gets down to this, after 793.1 million have sold.
pub const END_TOKENS: u64 = 279_900_000_000_000;
/// Where the fees go. It's only for tests: nobody has a key for it.
pub const FEES: [u8; 32] = [7; 32];

pub const BAD_DATA: u64 = 10;
pub const NOT_SIGNED: u64 = 11;
pub const NOT_OURS: u64 = 12;
pub const WRONG_ACCOUNT: u64 = 13;
pub const TOO_MUCH: u64 = 14;
pub const BAD_PRICE: u64 = 15;
pub const SOLD_OUT: u64 = 16;

/// What a trade does: the curve's new `sol` and `tokens`, the SOL that goes into or out of it,
/// and the fee.
pub struct Trade {
    pub sol: u64,
    pub tokens: u64,
    pub moved: u64,
    pub fee: u64,
}

/// One percent, rounded up.
#[inline(always)]
fn fee(amount: u64) -> u64 {
    amount / 100 + (amount % 100 != 0) as u64
}

/// Buys exactly `amount` tokens for at most `most` lamports, with the fee on top of the price.
#[inline(always)]
pub fn buy(sol: u64, tokens: u64, amount: u64, most: u64) -> Result<Trade, u64> {
    if amount == 0 { return Err(BAD_DATA); }
    if tokens <= END_TOKENS { return Err(SOLD_OUT); }
    if amount > tokens - END_TOKENS { return Err(TOO_MUCH); }
    let left = tokens - amount;
    let cost = amount as u128 * sol as u128 / left as u128 + 1;
    if cost > most as u128 { return Err(BAD_PRICE); }
    let cost = cost as u64;
    let fee = fee(cost);
    if fee > most - cost { return Err(BAD_PRICE); }
    Ok(Trade { sol: sol.checked_add(cost).ok_or(TOO_MUCH)?, tokens: left, moved: cost, fee })
}

/// Sells exactly `amount` tokens for at least `least` lamports, after the fee.
#[inline(always)]
pub fn sell(sol: u64, tokens: u64, amount: u64, least: u64) -> Result<Trade, u64> {
    if amount == 0 { return Err(BAD_DATA); }
    if tokens <= END_TOKENS { return Err(SOLD_OUT); }
    // No more than the curve has sold.
    if tokens > START_TOKENS || amount > START_TOKENS - tokens { return Err(TOO_MUCH); }
    let tokens = tokens + amount;
    let paid = (amount as u128 * sol as u128 / tokens as u128) as u64;
    // The rounding makes this impossible. It's here in case that is ever wrong.
    if sol < START_SOL || paid > sol - START_SOL { return Err(TOO_MUCH); }
    let fee = fee(paid);
    if paid - fee < least { return Err(BAD_PRICE); }
    Ok(Trade { sol: sol - paid, tokens, moved: paid, fee })
}
