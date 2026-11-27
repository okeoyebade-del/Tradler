//! # Tradler supplier escrow
//!
//! Holds a buyer's payment in escrow until delivery is confirmed, then pays
//! the supplier. Eligible cancellations refund the buyer in the same
//! transaction.
//!
//! ```text
//! Created ─fund─▶ Funded ─▶ Processing ─▶ Shipped ─▶ Delivered ─confirm─▶ Confirmed ─release─▶ Released
//!    │              │           │            │           │                     (or release after review period)
//!    └─cancel─▶ Cancelled       └────────────┴───cancel──┴──────────────▶ Refunded
//! ```
//!
//! Guarantees:
//! - Escrowed funds can only go to the order's stored `supplier` (release)
//!   or its stored `buyer` (refund), always for the full `amount`.
//! - Every settlement flips the status to a terminal state and zeroes
//!   `escrowed` *before* the token transfer, so an order settles at most once.
//! - The admin can only manage the token allowlist. There is no upgrade
//!   function and no admin path to orders or funds.
#![no_std]
// Order creation takes 7 business arguments by design (see contracts-architecture.md §4.1).
#![allow(clippy::too_many_arguments)]

mod errors;
mod events;
mod storage;
mod types;

#[cfg(test)]
mod test;

pub use errors::EscrowError;
pub use types::{Config, Order, OrderStatus};

use soroban_sdk::{
    contract, contractimpl, panic_with_error, token, Address, Env, Map, String, Symbol, Vec,
};

use events::{
    AdminChanged, DeliveryConfirmed, OrderCancelled, OrderCreated, OrderFunded, OrderRefunded,
    PaymentReleased, StatusUpdated, TokenAdded, TokenRemoved,
};

pub const MAX_REFERENCE_LEN: u32 = 64;
pub const MAX_SHIPMENT_REF_LEN: u32 = 64;
pub const MAX_NOTE_LEN: u32 = 256;
/// Upper bound on items returned by one paginated view call.
pub const MAX_PAGE_SIZE: u32 = 50;

#[contract]
pub struct EscrowContract;

#[contractimpl]
impl EscrowContract {
    // ═════════════════════════════ setup ═════════════════════════════

    /// Runs once at deploy time.
    ///
    /// - `admin`: may manage the token allowlist (nothing else).
    /// - `tokens`: initially supported payment assets (SAC addresses).
    /// - `min_review` / `max_review`: bounds, in seconds, for each order's review period.
    pub fn __constructor(
        env: Env,
        admin: Address,
        tokens: Vec<Address>,
        min_review: u64,
        max_review: u64,
    ) {
        if min_review > max_review {
            panic_with_error!(&env, EscrowError::InvalidReviewPeriod);
        }
        storage::set_admin(&env, &admin);
        let mut allow: Map<Address, bool> = Map::new(&env);
        for t in tokens.iter() {
            allow.set(t, true);
        }
        storage::set_tokens(&env, &allow);
        storage::set_review_bounds(&env, min_review, max_review);
        storage::set_next_id(&env, 1);
        storage::bump_instance(&env);
    }

    // ═══════════════════════════ buyer: create ═══════════════════════════

    /// Create an unfunded order. Returns the new order id.
    pub fn create_order(
        env: Env,
        buyer: Address,
        supplier: Address,
        token: Address,
        amount: i128,
        reference: String,
        delivery_deadline: u64,
        review_period: u64,
    ) -> Result<u64, EscrowError> {
        buyer.require_auth();
        storage::bump_instance(&env);
        let order = Self::new_order(
            &env,
            buyer,
            supplier,
            token,
            amount,
            reference,
            delivery_deadline,
            review_period,
        )?;
        Ok(order.id)
    }

    /// Create an order and lock its full amount in escrow, with one signature.
    pub fn create_and_fund(
        env: Env,
        buyer: Address,
        supplier: Address,
        token: Address,
        amount: i128,
        reference: String,
        delivery_deadline: u64,
        review_period: u64,
    ) -> Result<u64, EscrowError> {
        buyer.require_auth();
        storage::bump_instance(&env);
        let mut order = Self::new_order(
            &env,
            buyer,
            supplier,
            token,
            amount,
            reference,
            delivery_deadline,
            review_period,
        )?;
        Self::fund_internal(&env, &mut order)?;
        Ok(order.id)
    }

    /// Lock the full order amount in escrow. Buyer only, from `Created`.
    pub fn fund_order(env: Env, buyer: Address, order_id: u64) -> Result<(), EscrowError> {
        buyer.require_auth();
        storage::bump_instance(&env);
        let mut order = storage::load_order(&env, order_id)?;
        if order.buyer != buyer {
            return Err(EscrowError::Unauthorized);
        }
        if order.status != OrderStatus::Created {
            return Err(EscrowError::InvalidState);
        }
        Self::fund_internal(&env, &mut order)
    }

    // ═════════════════════════ supplier: fulfilment ═════════════════════════

    /// Supplier accepts the funded order and starts preparing it.
    pub fn mark_processing(env: Env, supplier: Address, order_id: u64) -> Result<(), EscrowError> {
        supplier.require_auth();
        storage::bump_instance(&env);
        let mut order = Self::load_as_supplier(&env, &supplier, order_id)?;
        if order.status != OrderStatus::Funded {
            return Err(EscrowError::InvalidState);
        }
        order.status = OrderStatus::Processing;
        storage::save_order(&env, &order);
        StatusUpdated {
            order_id,
            supplier,
            status: order.status,
            detail: None,
        }
        .publish(&env);
        Ok(())
    }

    /// Supplier dispatches the goods, optionally with a tracking reference.
    pub fn mark_shipped(
        env: Env,
        supplier: Address,
        order_id: u64,
        shipment_ref: Option<String>,
    ) -> Result<(), EscrowError> {
        supplier.require_auth();
        storage::bump_instance(&env);
        let mut order = Self::load_as_supplier(&env, &supplier, order_id)?;
        if !matches!(order.status, OrderStatus::Funded | OrderStatus::Processing) {
            return Err(EscrowError::InvalidState);
        }
        if let Some(r) = &shipment_ref {
            if r.is_empty() || r.len() > MAX_SHIPMENT_REF_LEN {
                return Err(EscrowError::InvalidNote);
            }
        }
        order.status = OrderStatus::Shipped;
        order.shipped_at = Some(env.ledger().timestamp());
        order.shipment_ref = shipment_ref.clone();
        storage::save_order(&env, &order);
        StatusUpdated {
            order_id,
            supplier,
            status: order.status,
            detail: shipment_ref,
        }
        .publish(&env);
        Ok(())
    }

    /// Supplier's delivery confirmation. Starts the buyer's review period.
    pub fn mark_delivered(
        env: Env,
        supplier: Address,
        order_id: u64,
        note: String,
    ) -> Result<(), EscrowError> {
        supplier.require_auth();
        storage::bump_instance(&env);
        let mut order = Self::load_as_supplier(&env, &supplier, order_id)?;
        if order.status != OrderStatus::Shipped {
            return Err(EscrowError::InvalidState);
        }
        if note.is_empty() || note.len() > MAX_NOTE_LEN {
            return Err(EscrowError::InvalidNote);
        }
        order.status = OrderStatus::Delivered;
        order.delivered_at = Some(env.ledger().timestamp());
        order.delivery_note = Some(note.clone());
        storage::save_order(&env, &order);
        StatusUpdated {
            order_id,
            supplier,
            status: order.status,
            detail: Some(note),
        }
        .publish(&env);
        Ok(())
    }

    // ═════════════════════════ buyer: confirmation ═════════════════════════

    /// Buyer accepts the delivery, unlocking release of payment.
    pub fn confirm_delivery(env: Env, buyer: Address, order_id: u64) -> Result<(), EscrowError> {
        buyer.require_auth();
        storage::bump_instance(&env);
        let mut order = storage::load_order(&env, order_id)?;
        if order.buyer != buyer {
            return Err(EscrowError::Unauthorized);
        }
        if order.status != OrderStatus::Delivered {
            return Err(EscrowError::InvalidState);
        }
        order.status = OrderStatus::Confirmed;
        order.confirmed_at = Some(env.ledger().timestamp());
        storage::save_order(&env, &order);
        DeliveryConfirmed { order_id, buyer }.publish(&env);
        Ok(())
    }

    // ═══════════════════════════ settlement ═══════════════════════════

    /// Pay the escrowed amount to the supplier. Callable by the buyer or the
    /// supplier once the order is `Confirmed`, or once it has been
    /// `Delivered` for at least its review period.
    pub fn release_payment(env: Env, caller: Address, order_id: u64) -> Result<(), EscrowError> {
        caller.require_auth();
        storage::bump_instance(&env);
        let mut order = storage::load_order(&env, order_id)?;
        if caller != order.buyer && caller != order.supplier {
            return Err(EscrowError::Unauthorized);
        }

        let now = env.ledger().timestamp();
        let via_timeout = match order.status {
            OrderStatus::Confirmed => false,
            OrderStatus::Delivered => {
                let delivered_at = order.delivered_at.unwrap_or(now);
                if now < delivered_at.saturating_add(order.review_period) {
                    return Err(EscrowError::ReviewPeriodActive);
                }
                true
            }
            _ => return Err(EscrowError::InvalidState),
        };
        if order.escrowed != order.amount {
            return Err(EscrowError::InsufficientEscrow);
        }

        // Effects before interaction: the order is terminal before any money moves.
        let amount = order.escrowed;
        order.status = OrderStatus::Released;
        order.escrowed = 0;
        order.settled_at = Some(now);
        if via_timeout {
            order.confirmed_at = Some(now);
        }
        storage::sub_locked(&env, &order.token, amount)?;
        storage::save_order(&env, &order);

        token::TokenClient::new(&env, &order.token).transfer(
            &env.current_contract_address(),
            &order.supplier,
            &amount,
        );

        PaymentReleased {
            order_id,
            supplier: order.supplier,
            token: order.token,
            amount,
            released_by: caller,
            via_timeout,
        }
        .publish(&env);
        Ok(())
    }

    /// Cancel an order. Unfunded orders become `Cancelled`; funded orders are
    /// refunded to the buyer in full, in this same call, and become `Refunded`.
    ///
    /// | status                | buyer                    | supplier |
    /// |-----------------------|--------------------------|----------|
    /// | Created, Funded       | yes                      | yes      |
    /// | Processing, Shipped   | only after the deadline  | yes      |
    /// | Delivered             | no                       | yes      |
    /// | Confirmed or terminal | no                       | no       |
    pub fn cancel_order(
        env: Env,
        caller: Address,
        order_id: u64,
        reason: Symbol,
    ) -> Result<(), EscrowError> {
        caller.require_auth();
        storage::bump_instance(&env);
        let mut order = storage::load_order(&env, order_id)?;
        let is_buyer = caller == order.buyer;
        let is_supplier = caller == order.supplier;
        if !is_buyer && !is_supplier {
            return Err(EscrowError::Unauthorized);
        }

        let now = env.ledger().timestamp();
        match order.status {
            OrderStatus::Created | OrderStatus::Funded => {}
            OrderStatus::Processing | OrderStatus::Shipped => {
                if is_buyer && now <= order.delivery_deadline {
                    return Err(EscrowError::DeadlineNotPassed);
                }
            }
            OrderStatus::Delivered => {
                if is_buyer {
                    return Err(EscrowError::InvalidState);
                }
            }
            OrderStatus::Confirmed
            | OrderStatus::Released
            | OrderStatus::Cancelled
            | OrderStatus::Refunded => return Err(EscrowError::InvalidState),
        }

        order.cancelled_by = Some(caller.clone());
        order.settled_at = Some(now);

        if order.escrowed == 0 {
            order.status = OrderStatus::Cancelled;
            storage::save_order(&env, &order);
            OrderCancelled {
                order_id,
                cancelled_by: caller,
                reason,
                was_funded: false,
            }
            .publish(&env);
            return Ok(());
        }

        if order.escrowed != order.amount {
            return Err(EscrowError::InsufficientEscrow);
        }
        let amount = order.escrowed;
        order.status = OrderStatus::Refunded;
        order.escrowed = 0;
        storage::sub_locked(&env, &order.token, amount)?;
        storage::save_order(&env, &order);

        token::TokenClient::new(&env, &order.token).transfer(
            &env.current_contract_address(),
            &order.buyer,
            &amount,
        );

        OrderCancelled {
            order_id,
            cancelled_by: caller,
            reason,
            was_funded: true,
        }
        .publish(&env);
        OrderRefunded {
            order_id,
            buyer: order.buyer,
            token: order.token,
            amount,
        }
        .publish(&env);
        Ok(())
    }

    // ═════════════════════════════ admin ═════════════════════════════

    /// Allow a new payment asset for future orders.
    pub fn add_token(env: Env, token: Address) {
        storage::get_admin(&env).require_auth();
        storage::bump_instance(&env);
        let mut tokens = storage::get_tokens(&env);
        tokens.set(token.clone(), true);
        storage::set_tokens(&env, &tokens);
        TokenAdded { token }.publish(&env);
    }

    /// Stop accepting an asset for new orders and new funding. Orders that
    /// are already funded with it still release and refund normally.
    pub fn remove_token(env: Env, token: Address) {
        storage::get_admin(&env).require_auth();
        storage::bump_instance(&env);
        let mut tokens = storage::get_tokens(&env);
        tokens.remove(token.clone());
        storage::set_tokens(&env, &tokens);
        TokenRemoved { token }.publish(&env);
    }

    /// Hand allowlist management to a new admin. Both parties must sign.
    pub fn transfer_admin(env: Env, new_admin: Address) {
        let old_admin = storage::get_admin(&env);
        old_admin.require_auth();
        new_admin.require_auth();
        storage::bump_instance(&env);
        storage::set_admin(&env, &new_admin);
        AdminChanged {
            old_admin,
            new_admin,
        }
        .publish(&env);
    }

    // ═════════════════════════════ views ═════════════════════════════

    pub fn get_order(env: Env, order_id: u64) -> Result<Order, EscrowError> {
        storage::load_order(&env, order_id)
    }

    pub fn get_order_by_ref(
        env: Env,
        buyer: Address,
        reference: String,
    ) -> Result<Order, EscrowError> {
        let id = storage::get_ref(&env, &buyer, &reference).ok_or(EscrowError::OrderNotFound)?;
        storage::load_order(&env, id)
    }

    /// Orders where `buyer` is the buyer, oldest first. `limit` is capped at `MAX_PAGE_SIZE`.
    pub fn get_buyer_orders(env: Env, buyer: Address, start: u32, limit: u32) -> Vec<Order> {
        Self::page(&env, storage::buyer_order_ids(&env, &buyer), start, limit)
    }

    /// Orders where `supplier` is the supplier, oldest first. `limit` is capped at `MAX_PAGE_SIZE`.
    pub fn get_supplier_orders(env: Env, supplier: Address, start: u32, limit: u32) -> Vec<Order> {
        Self::page(
            &env,
            storage::supplier_order_ids(&env, &supplier),
            start,
            limit,
        )
    }

    pub fn buyer_order_count(env: Env, buyer: Address) -> u32 {
        storage::buyer_order_ids(&env, &buyer).len()
    }

    pub fn supplier_order_count(env: Env, supplier: Address) -> u32 {
        storage::supplier_order_ids(&env, &supplier).len()
    }

    /// Total number of orders ever created (ids run from 1 to this value).
    pub fn order_count(env: Env) -> u64 {
        storage::get_next_id(&env) - 1
    }

    pub fn is_supported_token(env: Env, token: Address) -> bool {
        storage::is_supported_token(&env, &token)
    }

    /// Sum currently held in escrow for `token`, across all orders.
    pub fn total_locked(env: Env, token: Address) -> i128 {
        storage::get_locked(&env, &token)
    }

    pub fn get_config(env: Env) -> Config {
        let (min_review, max_review) = storage::get_review_bounds(&env);
        Config {
            admin: storage::get_admin(&env),
            tokens: storage::get_tokens(&env).keys(),
            min_review,
            max_review,
        }
    }
}

// ═══════════════════════════ internals ═══════════════════════════

impl EscrowContract {
    /// Validate and store a new order. Caller must already have checked buyer auth.
    #[allow(clippy::too_many_arguments)]
    fn new_order(
        env: &Env,
        buyer: Address,
        supplier: Address,
        token: Address,
        amount: i128,
        reference: String,
        delivery_deadline: u64,
        review_period: u64,
    ) -> Result<Order, EscrowError> {
        if buyer == supplier {
            return Err(EscrowError::SameParty);
        }
        if amount <= 0 {
            return Err(EscrowError::InvalidAmount);
        }
        if !storage::is_supported_token(env, &token) {
            return Err(EscrowError::UnsupportedToken);
        }
        if reference.is_empty() || reference.len() > MAX_REFERENCE_LEN {
            return Err(EscrowError::InvalidReference);
        }
        if storage::get_ref(env, &buyer, &reference).is_some() {
            return Err(EscrowError::DuplicateReference);
        }
        let now = env.ledger().timestamp();
        if delivery_deadline <= now {
            return Err(EscrowError::InvalidDeadline);
        }
        let (min_review, max_review) = storage::get_review_bounds(env);
        if review_period < min_review || review_period > max_review {
            return Err(EscrowError::InvalidReviewPeriod);
        }

        let id = storage::get_next_id(env);
        storage::set_next_id(env, id + 1);

        let order = Order {
            id,
            reference: reference.clone(),
            buyer: buyer.clone(),
            supplier: supplier.clone(),
            token: token.clone(),
            amount,
            escrowed: 0,
            status: OrderStatus::Created,
            delivery_deadline,
            review_period,
            created_at: now,
            funded_at: None,
            shipped_at: None,
            delivered_at: None,
            confirmed_at: None,
            settled_at: None,
            shipment_ref: None,
            delivery_note: None,
            cancelled_by: None,
        };
        storage::save_order(env, &order);
        storage::set_ref(env, &buyer, &reference, id);
        storage::index_order(env, &order);

        OrderCreated {
            order_id: id,
            buyer,
            supplier,
            token,
            amount,
            reference,
            delivery_deadline,
            review_period,
        }
        .publish(env);
        Ok(order)
    }

    /// Move the full amount from buyer to contract. Caller must already have
    /// checked buyer auth and that the order is `Created`.
    fn fund_internal(env: &Env, order: &mut Order) -> Result<(), EscrowError> {
        // Funding must use a currently-supported asset (removal stops new money coming in).
        if !storage::is_supported_token(env, &order.token) {
            return Err(EscrowError::UnsupportedToken);
        }
        let token = token::TokenClient::new(env, &order.token);
        if token.balance(&order.buyer) < order.amount {
            return Err(EscrowError::InsufficientBalance);
        }

        order.status = OrderStatus::Funded;
        order.escrowed = order.amount;
        order.funded_at = Some(env.ledger().timestamp());
        storage::add_locked(env, &order.token, order.amount)?;
        storage::save_order(env, order);

        token.transfer(&order.buyer, env.current_contract_address(), &order.amount);

        OrderFunded {
            order_id: order.id,
            buyer: order.buyer.clone(),
            token: order.token.clone(),
            amount: order.amount,
        }
        .publish(env);
        Ok(())
    }

    fn load_as_supplier(
        env: &Env,
        supplier: &Address,
        order_id: u64,
    ) -> Result<Order, EscrowError> {
        let order = storage::load_order(env, order_id)?;
        if order.supplier != *supplier {
            return Err(EscrowError::Unauthorized);
        }
        Ok(order)
    }

    fn page(env: &Env, ids: Vec<u64>, start: u32, limit: u32) -> Vec<Order> {
        let mut out = Vec::new(env);
        let end = start
            .saturating_add(limit.min(MAX_PAGE_SIZE))
            .min(ids.len());
        let mut i = start;
        while i < end {
            if let Some(order) = storage::get_order(env, ids.get_unchecked(i)) {
                out.push_back(order);
            }
            i += 1;
        }
        out
    }
}
