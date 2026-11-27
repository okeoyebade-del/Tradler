use soroban_sdk::{
    testutils::{MockAuth, MockAuthInvoke},
    Event, IntoVal,
};

use super::*;
use crate::events::{OrderCreated, OrderFunded};
use soroban_sdk::testutils::Events as _;

#[test]
fn c05_fund_order_locks_full_amount() {
    let s = Setup::new();
    let id = s.create("PO-001");
    s.advance(10);
    s.client.fund_order(&s.buyer, &id);

    let o = s.client.get_order(&id);
    assert_eq!(o.status, OrderStatus::Funded);
    assert_eq!(o.escrowed, PRICE);
    assert_eq!(o.funded_at, Some(START_TIME + 10));

    // E04 – funds are held by the contract, not the supplier.
    assert_eq!(s.balance(&s.buyer), START_BALANCE - PRICE);
    assert_eq!(s.balance(&s.contract), PRICE);
    assert_eq!(s.balance(&s.supplier), 0);
    assert_eq!(s.client.total_locked(&s.tusdc), PRICE);
    assert_eq!(s.client.total_locked(&s.xlm), 0);
}

#[test]
fn c06_fund_with_insufficient_balance_rejected() {
    let s = Setup::new();
    let id = s.client.create_order(
        &s.buyer,
        &s.supplier,
        &s.tusdc,
        &(START_BALANCE + 1),
        &s.str("BIG"),
        &DEADLINE,
        &REVIEW,
    );
    expect_err(
        s.client.try_fund_order(&s.buyer, &id),
        EscrowError::InsufficientBalance,
    );
    assert_eq!(s.status(id), OrderStatus::Created);
    assert_eq!(s.balance(&s.buyer), START_BALANCE);
    assert_eq!(s.balance(&s.contract), 0);
    assert_eq!(s.client.total_locked(&s.tusdc), 0);

    // Cannot proceed through fulfilment while unfunded.
    expect_err(
        s.client.try_mark_processing(&s.supplier, &id),
        EscrowError::InvalidState,
    );
}

#[test]
fn c06b_create_and_fund_insufficient_rolls_back_creation() {
    let s = Setup::new();
    expect_err(
        s.client.try_create_and_fund(
            &s.buyer,
            &s.supplier,
            &s.tusdc,
            &(START_BALANCE + 1),
            &s.str("BIG"),
            &DEADLINE,
            &REVIEW,
        ),
        EscrowError::InsufficientBalance,
    );
    // The whole call reverted: no order, no reference reserved.
    assert_eq!(s.client.order_count(), 0);
    expect_err(
        s.client.try_get_order_by_ref(&s.buyer, &s.str("BIG")),
        EscrowError::OrderNotFound,
    );
}

#[test]
fn c07_fund_twice_rejected() {
    let s = Setup::new();
    let id = s.create_funded("PO-001");
    expect_err(
        s.client.try_fund_order(&s.buyer, &id),
        EscrowError::InvalidState,
    );
    assert_eq!(s.balance(&s.contract), PRICE);
}

#[test]
fn c08_only_buyer_can_fund() {
    let s = Setup::new();
    let id = s.create("PO-001");

    // Someone else naming themselves as funder.
    expect_err(
        s.client.try_fund_order(&s.stranger, &id),
        EscrowError::Unauthorized,
    );
    expect_err(
        s.client.try_fund_order(&s.supplier, &id),
        EscrowError::Unauthorized,
    );

    // Someone else signing on the buyer's behalf.
    s.env.mock_auths(&[MockAuth {
        address: &s.stranger,
        invoke: &MockAuthInvoke {
            contract: &s.contract,
            fn_name: "fund_order",
            args: (&s.buyer, id).into_val(&s.env),
            sub_invokes: &[],
        },
    }]);
    expect_host_err(s.client.try_fund_order(&s.buyer, &id));
    assert_eq!(s.balance(&s.buyer), START_BALANCE);
}

#[test]
fn c09_create_and_fund_single_call() {
    let s = Setup::new();
    let id = s.create_funded("PO-001");

    // Signed by the buyer only.
    let auths = s.env.auths();
    assert_eq!(auths.len(), 1);
    assert_eq!(auths[0].0, s.buyer);

    assert_eq!(
        s.env.events().all().filter_by_contract(&s.contract),
        [
            OrderCreated {
                order_id: id,
                buyer: s.buyer.clone(),
                supplier: s.supplier.clone(),
                token: s.tusdc.clone(),
                amount: PRICE,
                reference: s.str("PO-001"),
                delivery_deadline: DEADLINE,
                review_period: REVIEW,
            }
            .to_xdr(&s.env, &s.contract),
            OrderFunded {
                order_id: id,
                buyer: s.buyer.clone(),
                token: s.tusdc.clone(),
                amount: PRICE
            }
            .to_xdr(&s.env, &s.contract),
        ]
    );

    let o = s.client.get_order(&id);
    assert_eq!(o.status, OrderStatus::Funded);
    assert_eq!(o.escrowed, PRICE);
    assert_eq!(s.balance(&s.contract), PRICE);
}

#[test]
fn xlm_orders_are_tracked_separately() {
    let s = Setup::new();
    s.create_funded("T-1");
    s.client.create_and_fund(
        &s.buyer,
        &s.supplier,
        &s.xlm,
        &(3 * UNIT),
        &s.str("X-1"),
        &DEADLINE,
        &REVIEW,
    );
    assert_eq!(s.client.total_locked(&s.tusdc), PRICE);
    assert_eq!(s.client.total_locked(&s.xlm), 3 * UNIT);
    assert_eq!(s.token(&s.xlm).balance(&s.contract), 3 * UNIT);
}
