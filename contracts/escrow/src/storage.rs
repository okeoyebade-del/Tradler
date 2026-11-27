//! Storage keys, typed accessors and TTL management.

use soroban_sdk::{contracttype, Address, Env, Map, String, Vec};

use crate::errors::EscrowError;
use crate::types::Order;

/// ~5s ledgers → 17,280 ledgers per day.
const DAY_IN_LEDGERS: u32 = 17_280;
/// When an entry's remaining TTL drops below this, extend it…
const TTL_THRESHOLD: u32 = 30 * DAY_IN_LEDGERS;
/// …back up to this.
const TTL_EXTEND_TO: u32 = 90 * DAY_IN_LEDGERS;

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    // ── instance ──
    Admin,
    Tokens,
    ReviewBounds,
    NextId,
    // ── persistent ──
    Locked(Address),
    Order(u64),
    Ref(Address, String),
    BuyerOrders(Address),
    SupplierOrders(Address),
}

// ─────────────────────────── instance ───────────────────────────

pub fn bump_instance(env: &Env) {
    env.storage()
        .instance()
        .extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
}

pub fn get_admin(env: &Env) -> Address {
    env.storage().instance().get(&DataKey::Admin).unwrap()
}

pub fn set_admin(env: &Env, admin: &Address) {
    env.storage().instance().set(&DataKey::Admin, admin);
}

pub fn get_tokens(env: &Env) -> Map<Address, bool> {
    env.storage()
        .instance()
        .get(&DataKey::Tokens)
        .unwrap_or_else(|| Map::new(env))
}

pub fn set_tokens(env: &Env, tokens: &Map<Address, bool>) {
    env.storage().instance().set(&DataKey::Tokens, tokens);
}

pub fn is_supported_token(env: &Env, token: &Address) -> bool {
    get_tokens(env).get(token.clone()).unwrap_or(false)
}

pub fn get_review_bounds(env: &Env) -> (u64, u64) {
    env.storage()
        .instance()
        .get(&DataKey::ReviewBounds)
        .unwrap()
}

pub fn set_review_bounds(env: &Env, min: u64, max: u64) {
    env.storage()
        .instance()
        .set(&DataKey::ReviewBounds, &(min, max));
}

pub fn get_next_id(env: &Env) -> u64 {
    env.storage().instance().get(&DataKey::NextId).unwrap_or(1)
}

pub fn set_next_id(env: &Env, id: u64) {
    env.storage().instance().set(&DataKey::NextId, &id);
}

// ────────────────────────── persistent ──────────────────────────

fn bump_persistent(env: &Env, key: &DataKey) {
    env.storage()
        .persistent()
        .extend_ttl(key, TTL_THRESHOLD, TTL_EXTEND_TO);
}

pub fn get_order(env: &Env, id: u64) -> Option<Order> {
    env.storage().persistent().get(&DataKey::Order(id))
}

pub fn load_order(env: &Env, id: u64) -> Result<Order, EscrowError> {
    get_order(env, id).ok_or(EscrowError::OrderNotFound)
}

pub fn save_order(env: &Env, order: &Order) {
    let key = DataKey::Order(order.id);
    env.storage().persistent().set(&key, order);
    bump_persistent(env, &key);
}

pub fn get_ref(env: &Env, buyer: &Address, reference: &String) -> Option<u64> {
    env.storage()
        .persistent()
        .get(&DataKey::Ref(buyer.clone(), reference.clone()))
}

pub fn set_ref(env: &Env, buyer: &Address, reference: &String, id: u64) {
    let key = DataKey::Ref(buyer.clone(), reference.clone());
    env.storage().persistent().set(&key, &id);
    bump_persistent(env, &key);
}

fn push_index(env: &Env, key: DataKey, id: u64) {
    let mut ids: Vec<u64> = env
        .storage()
        .persistent()
        .get(&key)
        .unwrap_or_else(|| Vec::new(env));
    ids.push_back(id);
    env.storage().persistent().set(&key, &ids);
    bump_persistent(env, &key);
}

pub fn index_order(env: &Env, order: &Order) {
    push_index(env, DataKey::BuyerOrders(order.buyer.clone()), order.id);
    push_index(
        env,
        DataKey::SupplierOrders(order.supplier.clone()),
        order.id,
    );
}

pub fn buyer_order_ids(env: &Env, buyer: &Address) -> Vec<u64> {
    env.storage()
        .persistent()
        .get(&DataKey::BuyerOrders(buyer.clone()))
        .unwrap_or_else(|| Vec::new(env))
}

pub fn supplier_order_ids(env: &Env, supplier: &Address) -> Vec<u64> {
    env.storage()
        .persistent()
        .get(&DataKey::SupplierOrders(supplier.clone()))
        .unwrap_or_else(|| Vec::new(env))
}

pub fn get_locked(env: &Env, token: &Address) -> i128 {
    env.storage()
        .persistent()
        .get(&DataKey::Locked(token.clone()))
        .unwrap_or(0)
}

fn set_locked(env: &Env, token: &Address, value: i128) {
    let key = DataKey::Locked(token.clone());
    env.storage().persistent().set(&key, &value);
    bump_persistent(env, &key);
}

pub fn add_locked(env: &Env, token: &Address, amount: i128) -> Result<(), EscrowError> {
    let next = get_locked(env, token)
        .checked_add(amount)
        .ok_or(EscrowError::InvalidAmount)?;
    set_locked(env, token, next);
    Ok(())
}

pub fn sub_locked(env: &Env, token: &Address, amount: i128) -> Result<(), EscrowError> {
    let next = get_locked(env, token)
        .checked_sub(amount)
        .filter(|v| *v >= 0)
        .ok_or(EscrowError::InsufficientEscrow)?;
    set_locked(env, token, next);
    Ok(())
}
