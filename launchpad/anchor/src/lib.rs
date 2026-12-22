//! The same launchpad on Anchor, written the usual way, but with one-byte discriminators.
use anchor_lang::{prelude::*, system_program};
use anchor_spl::token::{self, spl_token::instruction::AuthorityType, Mint, Token, TokenAccount};
#[path = "../../curve.rt"]
mod curve;
use curve::{DECIMALS, FEES, START_SOL, START_TOKENS, SUPPLY};

declare_id!("33333333333333333333333333333333333333333333");

fn e(code: u64) -> Error { ProgramError::Custom(code as u32).into() }

#[program]
pub mod launchpad_anchor {
    use super::*;

    #[instruction(discriminator = [0])]
    pub fn create(ctx: Context<Create>) -> Result<()> {
        let a = ctx.accounts;
        let mint_key = a.mint.key();
        let seeds: &[&[&[u8]]] = &[&[b"curve", mint_key.as_ref(), &[ctx.bumps.curve]]];
        a.curve.set_inner(Curve {
            sol: START_SOL,
            tokens: START_TOKENS,
            mint: mint_key,
            vault: a.vault.key(),
            creator: a.creator.key(),
            bump: ctx.bumps.curve,
        });
        let mint = token::MintTo { mint: a.mint.to_account_info(), to: a.vault.to_account_info(), authority: a.curve.to_account_info() };
        token::mint_to(CpiContext::new_with_signer(token::ID, mint, seeds), SUPPLY)?;
        let end = token::SetAuthority { account_or_mint: a.mint.to_account_info(), current_authority: a.curve.to_account_info() };
        token::set_authority(CpiContext::new_with_signer(token::ID, end, seeds), AuthorityType::MintTokens, None)
    }

    #[instruction(discriminator = [1])]
    pub fn buy(ctx: Context<Trade>, amount: u64, most: u64) -> Result<()> {
        let a = ctx.accounts;
        let t = curve::buy(a.curve.sol, a.curve.tokens, amount, most).map_err(e)?;
        (a.curve.sol, a.curve.tokens) = (t.sol, t.tokens);
        let pay = |to, lamports| {
            let accounts = system_program::Transfer { from: a.user.to_account_info(), to };
            system_program::transfer(CpiContext::new(system_program::ID, accounts), lamports)
        };
        pay(a.curve.to_account_info(), t.moved)?;
        pay(a.fees.to_account_info(), t.fee)?;
        let give = token::Transfer { from: a.vault.to_account_info(), to: a.tokens.to_account_info(), authority: a.curve.to_account_info() };
        let seeds: &[&[&[u8]]] = &[&[b"curve", a.curve.mint.as_ref(), &[a.curve.bump]]];
        token::transfer(CpiContext::new_with_signer(token::ID, give, seeds), amount)
    }

    #[instruction(discriminator = [2])]
    pub fn sell(ctx: Context<Trade>, amount: u64, least: u64) -> Result<()> {
        let a = ctx.accounts;
        let t = curve::sell(a.curve.sol, a.curve.tokens, amount, least).map_err(e)?;
        (a.curve.sol, a.curve.tokens) = (t.sol, t.tokens);
        let give = token::Transfer { from: a.tokens.to_account_info(), to: a.vault.to_account_info(), authority: a.user.to_account_info() };
        token::transfer(CpiContext::new(token::ID, give), amount)?;
        a.curve.sub_lamports(t.moved)?;
        a.user.add_lamports(t.moved - t.fee)?;
        a.fees.add_lamports(t.fee)?;
        Ok(())
    }
}

#[account(discriminator = [1])]
#[derive(InitSpace)]
pub struct Curve {
    pub sol: u64,
    pub tokens: u64,
    pub mint: Pubkey,
    pub vault: Pubkey,
    pub creator: Pubkey,
    pub bump: u8,
}

#[derive(Accounts)]
pub struct Create<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,
    #[account(init, payer = creator, mint::decimals = DECIMALS, mint::authority = curve)]
    pub mint: Account<'info, Mint>,
    #[account(init, payer = creator, space = 1 + Curve::INIT_SPACE, seeds = [b"curve", mint.key().as_ref()], bump)]
    pub curve: Account<'info, Curve>,
    #[account(init, payer = creator, token::mint = mint, token::authority = curve, seeds = [b"vault", mint.key().as_ref()], bump)]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Trade<'info> {
    #[account(mut)]
    pub user: Signer<'info>,
    #[account(mut, address = Pubkey::new_from_array(FEES))]
    pub fees: SystemAccount<'info>,
    #[account(mut, has_one = vault)]
    pub curve: Account<'info, Curve>,
    #[account(mut)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut)]
    pub tokens: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}
