use soroban_sdk::contracterror;

/// Every way an escrow call can be rejected. Codes are stable: the dApp maps
/// them to user-facing messages, so never renumber an existing variant.
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum EscrowError {
    /// Caller is not a permitted party for this action.
    Unauthorized = 1,
    OrderNotFound = 2,
    /// Action not allowed from the order's current status (also covers repeats).
    InvalidState = 3,
    InvalidAmount = 4,
    UnsupportedToken = 5,
    DuplicateReference = 6,
    InvalidReference = 7,
    InvalidDeadline = 8,
    InvalidReviewPeriod = 9,
    SameParty = 10,
    /// Buyer's token balance can't cover the order amount.
    InsufficientBalance = 11,
    /// Escrowed amount doesn't match the order at settlement (should be unreachable).
    InsufficientEscrow = 12,
    /// Buyer tried to cancel an in-progress order before the delivery deadline.
    DeadlineNotPassed = 13,
    /// Timeout release attempted before the buyer's review period ended.
    ReviewPeriodActive = 14,
    /// Empty or too-long delivery note / shipment reference.
    InvalidNote = 15,
}
