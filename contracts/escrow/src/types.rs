use soroban_sdk::{contracttype, Address, String, Vec};

/// Lifecycle of an order. `Released`, `Cancelled` and `Refunded` are terminal.
#[contracttype]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
pub enum OrderStatus {
    /// Order exists, no funds locked.
    Created,
    /// Full amount locked in escrow.
    Funded,
    /// Supplier accepted / preparing goods.
    Processing,
    /// Supplier dispatched goods.
    Shipped,
    /// Supplier submitted a delivery confirmation note.
    Delivered,
    /// Buyer confirmed delivery; release is unlocked.
    Confirmed,
    /// TERMINAL: funds paid to the supplier.
    Released,
    /// TERMINAL: cancelled before funding; nothing to return.
    Cancelled,
    /// TERMINAL: cancelled after funding; full amount returned to the buyer.
    Refunded,
}

impl OrderStatus {
    /// True while the order holds escrowed funds.
    pub fn holds_funds(&self) -> bool {
        matches!(
            self,
            OrderStatus::Funded
                | OrderStatus::Processing
                | OrderStatus::Shipped
                | OrderStatus::Delivered
                | OrderStatus::Confirmed
        )
    }

    pub fn is_terminal(&self) -> bool {
        matches!(
            self,
            OrderStatus::Released | OrderStatus::Cancelled | OrderStatus::Refunded
        )
    }
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Order {
    pub id: u64,
    /// Buyer-supplied reference, unique per buyer, 1–64 bytes.
    pub reference: String,
    pub buyer: Address,
    pub supplier: Address,
    /// Payment asset (Stellar Asset Contract). Fixed at creation.
    pub token: Address,
    /// Agreed price in the token's smallest unit.
    pub amount: i128,
    /// Amount currently held for this order: always 0 or `amount`.
    pub escrowed: i128,
    pub status: OrderStatus,
    /// Ledger timestamp (seconds) by which the supplier should deliver.
    pub delivery_deadline: u64,
    /// Seconds the buyer has to confirm after `Delivered` before the
    /// order may be released without confirmation.
    pub review_period: u64,
    pub created_at: u64,
    pub funded_at: Option<u64>,
    pub shipped_at: Option<u64>,
    pub delivered_at: Option<u64>,
    pub confirmed_at: Option<u64>,
    /// Time of release, refund, or unfunded cancellation.
    pub settled_at: Option<u64>,
    /// Optional tracking number, ≤ 64 bytes.
    pub shipment_ref: Option<String>,
    /// Supplier's delivery confirmation, 1–256 bytes.
    pub delivery_note: Option<String>,
    pub cancelled_by: Option<Address>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Config {
    pub admin: Address,
    pub tokens: Vec<Address>,
    pub min_review: u64,
    pub max_review: u64,
}
