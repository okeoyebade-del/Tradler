use soroban_sdk::Event;

use super::*;
use crate::events::{OrderCancelled, OrderRefunded};
use soroban_sdk::testutils::Events as _;

#[test]
fn c19_cancel_unfunded_order() {
    let s = Setup::new();

    let by_buyer = s.create("A");
    s.client.cancel_order(&s.buyer, &by_buyer, &s.reason());
    assert_eq!(
        s.env.events().all().filter_by_contract(&s.contract),
        [OrderCancelled {
            order_id: by_buyer,
            cancelled_by: s.buyer.clone(),
            reason: s.reason(),
            was_funded: false
        }
        .to_xdr(&s.env, &s.contract)]
    );
    let o = s.client.get_order(&by_buyer);
    assert_eq!(o.status, OrderStatus::Cancelled);
    assert_eq!(o.cancelled_by, Some(s.buyer.clone()));
    assert_eq!(o.settled_at, Some(START_TIME));

    let by_supplier = s.create("B");
    s.client.cancel_order(
        &s.supplier,
        &by_supplier,
        &Symbol::new(&s.env, "out_of_stock"),
    );
    assert_eq!(s.status(by_supplier), OrderStatus::Cancelled);

    // No money moved.
    assert_eq!(s.balance(&s.buyer), START_BALANCE);
    assert_eq!(s.balance(&s.contract), 0);

    // A cancelled order can't be funded afterwards.
    expect_err(
        s.client.try_fund_order(&s.buyer, &by_buyer),
        EscrowError::InvalidState,
    );
}

#[test]
fn c20_cancel_funded_order_refunds_buyer_atomically() {
    let s = Setup::new();
    let id = s.create_funded("PO-001");
    assert_eq!(s.balance(&s.buyer), START_BALANCE - PRICE);

    s.client.cancel_order(&s.buyer, &id, &s.reason());

    assert_eq!(
        s.env.events().all().filter_by_contract(&s.contract),
        [
            OrderCancelled {
                order_id: id,
                cancelled_by: s.buyer.clone(),
                reason: s.reason(),
                was_funded: true
            }
            .to_xdr(&s.env, &s.contract),
            OrderRefunded {
                order_id: id,
                buyer: s.buyer.clone(),
                token: s.tusdc.clone(),
                amount: PRICE
            }
            .to_xdr(&s.env, &s.contract),
        ]
    );

    let o = s.client.get_order(&id);
    assert_eq!(o.status, OrderStatus::Refunded);
    assert_eq!(o.escrowed, 0);
    assert_eq!(s.balance(&s.buyer), START_BALANCE);
    assert_eq!(s.balance(&s.contract), 0);
    assert_eq!(s.balance(&s.supplier), 0);
    assert_eq!(s.client.total_locked(&s.tusdc), 0);
}

#[test]
fn supplier_may_cancel_in_progress_orders_any_time() {
    let s = Setup::new();
    let funded = s.create_funded("A");
    let processing = s.processing("B");
    let shipped = s.shipped("C");
    for id in [funded, processing, shipped] {
        s.client
            .cancel_order(&s.supplier, &id, &Symbol::new(&s.env, "declined"));
        assert_eq!(s.status(id), OrderStatus::Refunded);
    }
    assert_eq!(s.balance(&s.buyer), START_BALANCE);
}

#[test]
fn c21_supplier_cancel_at_delivered_refunds_buyer() {
    let s = Setup::new();
    let id = s.delivered("PO-001");
    s.client
        .cancel_order(&s.supplier, &id, &Symbol::new(&s.env, "damaged"));
    assert_eq!(s.status(id), OrderStatus::Refunded);
    // Refund goes to the buyer, never to the caller.
    assert_eq!(s.balance(&s.buyer), START_BALANCE);
    assert_eq!(s.balance(&s.supplier), 0);
}

#[test]
fn c22_buyer_cannot_cancel_in_progress_before_deadline() {
    let s = Setup::new();
    let processing = s.processing("A");
    let shipped = s.shipped("B");
    expect_err(
        s.client
            .try_cancel_order(&s.buyer, &processing, &s.reason()),
        EscrowError::DeadlineNotPassed,
    );
    expect_err(
        s.client.try_cancel_order(&s.buyer, &shipped, &s.reason()),
        EscrowError::DeadlineNotPassed,
    );

    // Exactly at the deadline is still too early.
    s.set_time(DEADLINE);
    expect_err(
        s.client.try_cancel_order(&s.buyer, &shipped, &s.reason()),
        EscrowError::DeadlineNotPassed,
    );
    assert_eq!(s.balance(&s.contract), 2 * PRICE);
}

#[test]
fn c23_buyer_can_cancel_after_missed_deadline() {
    let s = Setup::new();
    let processing = s.processing("A");
    let shipped = s.shipped("B");
    s.set_time(DEADLINE + 1);
    s.client
        .cancel_order(&s.buyer, &processing, &Symbol::new(&s.env, "late"));
    s.client
        .cancel_order(&s.buyer, &shipped, &Symbol::new(&s.env, "late"));
    assert_eq!(s.status(processing), OrderStatus::Refunded);
    assert_eq!(s.status(shipped), OrderStatus::Refunded);
    assert_eq!(s.balance(&s.buyer), START_BALANCE);
}

#[test]
fn c24_buyer_cannot_cancel_delivered_nobody_cancels_confirmed() {
    let s = Setup::new();
    // Build every order first: creation needs a deadline in the future.
    let delivered = s.delivered("A");
    let confirmed = s.confirmed("B");
    let released = s.confirmed("C");
    s.client.release_payment(&s.supplier, &released);

    s.set_time(DEADLINE + 1); // even after the deadline
    expect_err(
        s.client.try_cancel_order(&s.buyer, &delivered, &s.reason()),
        EscrowError::InvalidState,
    );
    expect_err(
        s.client.try_cancel_order(&s.buyer, &confirmed, &s.reason()),
        EscrowError::InvalidState,
    );
    expect_err(
        s.client
            .try_cancel_order(&s.supplier, &confirmed, &s.reason()),
        EscrowError::InvalidState,
    );
    expect_err(
        s.client
            .try_cancel_order(&s.supplier, &released, &s.reason()),
        EscrowError::InvalidState,
    );
}

#[test]
fn c25_cancel_twice_rejected() {
    let s = Setup::new();
    let unfunded = s.create("A");
    s.client.cancel_order(&s.buyer, &unfunded, &s.reason());
    expect_err(
        s.client.try_cancel_order(&s.buyer, &unfunded, &s.reason()),
        EscrowError::InvalidState,
    );
    expect_err(
        s.client
            .try_cancel_order(&s.supplier, &unfunded, &s.reason()),
        EscrowError::InvalidState,
    );

    let funded = s.create_funded("B");
    s.client.cancel_order(&s.buyer, &funded, &s.reason());
    expect_err(
        s.client.try_cancel_order(&s.buyer, &funded, &s.reason()),
        EscrowError::InvalidState,
    );
    expect_err(
        s.client.try_cancel_order(&s.supplier, &funded, &s.reason()),
        EscrowError::InvalidState,
    );

    // Buyer was refunded exactly once.
    assert_eq!(s.balance(&s.buyer), START_BALANCE);
    assert_eq!(s.balance(&s.contract), 0);
}

#[test]
fn c27_stranger_cannot_cancel() {
    let s = Setup::new();
    let id = s.create_funded("A");
    expect_err(
        s.client.try_cancel_order(&s.stranger, &id, &s.reason()),
        EscrowError::Unauthorized,
    );
    assert_eq!(s.status(id), OrderStatus::Funded);
    assert_eq!(s.balance(&s.contract), PRICE);
}
