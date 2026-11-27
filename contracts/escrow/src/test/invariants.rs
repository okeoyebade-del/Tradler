//! C30 – randomised multi-party, multi-token run. After every step we check
//! the escrow invariants from contracts-architecture.md §8 and compare every
//! balance against an independent model of where money should be.

// `Address` is a host handle; its ordering never changes while used as a key.
#![allow(clippy::mutable_key_type)]

use std::collections::BTreeMap;

use soroban_sdk::{testutils::Address as _, token::StellarAssetClient, Address, Symbol};

use super::*;

/// Small deterministic PRNG (xorshift64) so failures are reproducible.
struct Rng(u64);
impl Rng {
    fn next(&mut self) -> u64 {
        let mut x = self.0;
        x ^= x << 13;
        x ^= x >> 7;
        x ^= x << 17;
        self.0 = x;
        x
    }
    fn below(&mut self, n: u64) -> u64 {
        self.next() % n
    }
    fn pick<'a, T>(&mut self, items: &'a [T]) -> &'a T {
        &items[self.below(items.len() as u64) as usize]
    }
}

#[test]
fn c30_invariants_hold_under_random_operations() {
    for seed in [0xC0FFEE_u64, 0xBADC0DE, 0x5EED_1234] {
        run(seed, 250);
    }
}

fn run(seed: u64, steps: usize) {
    let s = Setup::new();
    let env = &s.env;
    let mut rng = Rng(seed);

    let buyers: std::vec::Vec<Address> = (0..3).map(|_| Address::generate(env)).collect();
    let suppliers: std::vec::Vec<Address> = (0..3).map(|_| Address::generate(env)).collect();
    let tokens = [s.tusdc.clone(), s.xlm.clone()];
    let mut everyone = buyers.clone();
    everyone.extend(suppliers.iter().cloned());
    everyone.push(s.stranger.clone());

    // Model: expected balance per (token, holder).
    let mut model: BTreeMap<(Address, Address), i128> = BTreeMap::new();
    let per_buyer = 2_000 * UNIT;
    for t in &tokens {
        for b in &buyers {
            StellarAssetClient::new(env, t).mint(b, &per_buyer);
            model.insert((t.clone(), b.clone()), per_buyer);
        }
    }

    let reason = Symbol::new(env, "fuzz");
    let mut next_ref = 0u32;

    for _ in 0..steps {
        let count = s.client.order_count();
        let pick_order = |rng: &mut Rng| if count == 0 { 1 } else { 1 + rng.below(count) };
        let caller = rng.pick(&everyone).clone();

        match rng.below(10) {
            0 | 1 => {
                // create / create_and_fund
                let buyer = rng.pick(&buyers).clone();
                let supplier = rng.pick(&suppliers).clone();
                let token = rng.pick(&tokens).clone();
                let amount = (1 + rng.below(900) as i128) * UNIT;
                next_ref += 1;
                let reference = s.str(&std::format!("R-{next_ref}"));
                let deadline = s.now() + 1 + rng.below(5 * DAY);
                let review = MIN_REVIEW + rng.below(2 * DAY);
                if rng.below(2) == 0 {
                    let _ = s.client.try_create_order(
                        &buyer, &supplier, &token, &amount, &reference, &deadline, &review,
                    );
                } else if s
                    .client
                    .try_create_and_fund(
                        &buyer, &supplier, &token, &amount, &reference, &deadline, &review,
                    )
                    .is_ok()
                {
                    *model.get_mut(&(token.clone(), buyer.clone())).unwrap() -= amount;
                }
            }
            2 => {
                let id = pick_order(&mut rng);
                let before = s.client.try_get_order(&id);
                if s.client.try_fund_order(&caller, &id).is_ok() {
                    let o = before.unwrap().unwrap();
                    *model.get_mut(&(o.token.clone(), o.buyer.clone())).unwrap() -= o.amount;
                }
            }
            3 => {
                let _ = s.client.try_mark_processing(&caller, &pick_order(&mut rng));
            }
            4 => {
                let _ = s
                    .client
                    .try_mark_shipped(&caller, &pick_order(&mut rng), &None);
            }
            5 => {
                let _ = s
                    .client
                    .try_mark_delivered(&caller, &pick_order(&mut rng), &s.str("ok"));
            }
            6 => {
                let _ = s
                    .client
                    .try_confirm_delivery(&caller, &pick_order(&mut rng));
            }
            7 => {
                let id = pick_order(&mut rng);
                let before = s.client.try_get_order(&id);
                if s.client.try_release_payment(&caller, &id).is_ok() {
                    let o = before.unwrap().unwrap();
                    *model
                        .entry((o.token.clone(), o.supplier.clone()))
                        .or_insert(0) += o.amount;
                }
            }
            8 => {
                let id = pick_order(&mut rng);
                let before = s.client.try_get_order(&id);
                if s.client.try_cancel_order(&caller, &id, &reason).is_ok() {
                    let o = before.unwrap().unwrap();
                    if o.escrowed > 0 {
                        *model.get_mut(&(o.token.clone(), o.buyer.clone())).unwrap() += o.amount;
                    }
                }
            }
            _ => s.advance(rng.below(2 * DAY)),
        }

        check_invariants(&s, &tokens, &everyone, &model);
    }
}

fn check_invariants(
    s: &Setup,
    tokens: &[Address],
    holders: &[Address],
    model: &BTreeMap<(Address, Address), i128>,
) {
    let mut escrowed_by_token: BTreeMap<Address, i128> = BTreeMap::new();

    for id in 1..=s.client.order_count() {
        let o = s.client.get_order(&id);
        // 3. escrowed ∈ {0, amount}
        assert!(
            o.escrowed == 0 || o.escrowed == o.amount,
            "order {id}: bad escrowed {}",
            o.escrowed
        );
        // 4. escrowed > 0 ⇔ status holds funds
        assert_eq!(
            o.escrowed > 0,
            o.status.holds_funds(),
            "order {id}: {:?} escrowed {}",
            o.status,
            o.escrowed
        );
        // Terminal orders hold nothing.
        if o.status.is_terminal() {
            assert_eq!(o.escrowed, 0);
            assert!(o.settled_at.is_some());
        }
        *escrowed_by_token.entry(o.token.clone()).or_insert(0) += o.escrowed;
    }

    for t in tokens {
        let locked = s.client.total_locked(t);
        let held = s.token(t).balance(&s.contract);
        let sum = *escrowed_by_token.get(t).unwrap_or(&0);
        // 1 & 2. contract balance == Locked == Σ escrowed
        assert_eq!(held, locked, "token balance vs total_locked");
        assert_eq!(locked, sum, "total_locked vs sum of escrowed");

        // 6 & 7. every party holds exactly what the model says: releases paid
        // the right supplier once, refunds paid the right buyer once.
        for h in holders {
            let expected = *model.get(&(t.clone(), h.clone())).unwrap_or(&0);
            assert_eq!(
                s.token(t).balance(h),
                expected,
                "balance mismatch for holder"
            );
        }
    }
}
