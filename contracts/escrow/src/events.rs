//! Contract events. Each struct publishes with its snake_case name as the
//! first topic (e.g. `order_created`), followed by the `#[topic]` fields.
//! Indexers read these, together with the transaction hash, as the
//! verifiable record of every escrow action.

use soroban_sdk::{contractevent, Address, String, Symbol};

use crate::types::OrderStatus;

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct OrderCreated {
    #[topic]
    pub order_id: u64,
    #[topic]
    pub buyer: Address,
    #[topic]
    pub supplier: Address,
    pub token: Address,
    pub amount: i128,
    pub reference: String,
    pub delivery_deadline: u64,
    pub review_period: u64,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct OrderFunded {
    #[topic]
    pub order_id: u64,
    pub buyer: Address,
    pub token: Address,
    pub amount: i128,
}

/// Supplier fulfilment updates: Processing, Shipped, Delivered.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct StatusUpdated {
    #[topic]
    pub order_id: u64,
    pub supplier: Address,
    pub status: OrderStatus,
    /// Shipment reference (Shipped) or delivery note (Delivered).
    pub detail: Option<String>,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DeliveryConfirmed {
    #[topic]
    pub order_id: u64,
    pub buyer: Address,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PaymentReleased {
    #[topic]
    pub order_id: u64,
    pub supplier: Address,
    pub token: Address,
    pub amount: i128,
    pub released_by: Address,
    /// True when released because the buyer's review period ran out.
    pub via_timeout: bool,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct OrderCancelled {
    #[topic]
    pub order_id: u64,
    pub cancelled_by: Address,
    pub reason: Symbol,
    pub was_funded: bool,
}

/// Emitted in the same transaction as `OrderCancelled` when the order was funded.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct OrderRefunded {
    #[topic]
    pub order_id: u64,
    pub buyer: Address,
    pub token: Address,
    pub amount: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct TokenAdded {
    #[topic]
    pub token: Address,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct TokenRemoved {
    #[topic]
    pub token: Address,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AdminChanged {
    pub old_admin: Address,
    pub new_admin: Address,
}
