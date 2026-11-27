use soroban_sdk::{
    testutils::{MockAuth, MockAuthInvoke},
    Event, IntoVal,
};

use super::*;
use crate::events::PaymentReleased;
use soroban_sdk::testutils::Events as _;

#[test]
fn c14_confirmed_order_releases_exact_amount_to_supplier() {
    let s = Setup::new();
    let id = s.confirmed("PO-001");
    s.advance(50);

    s.client.release_payment(&s.supplier, &id);

    // Signed by the supplier.
    let auths = s.env.auths();
    assert_eq!(auths.len(), 1);
    assert_eq!(auths[0].0, s.supplier);

    assert_eq!(
        s.env.events().all().filter_by_contract(&s.contract),
        [PaymentReleased {
            order_id: id,
            supplier: s.supplier.clone(),
            token: s.tusdc.clone(),
            amount: PRICE,
            released_by: s.supplier.clone(),
            via_timeout: false,
        }
        .to_xdr(&s.env, &s.contract)]
    );

    let o = s.client.get_order(&id);
    assert_eq!(o.status, OrderStatus::Released);
    assert_eq!(o.escrowed, 0);
    assert_eq!(o.settled_at, Some(s.now()));

    assert_eq!(s.balance(&s.supplier), PRICE);
    assert_eq!(s.balance(&s.buyer), START_BALANCE - PRICE);
    assert_eq!(s.balance(&s.contract), 0);
    assert_eq!(s.client.total_locked(&s.tusdc), 0);
}

#[test]
fn c14b_buyer_may_also_release() {
    let s = Setup::new();
    let id = s.confirmed("PO-001");
    s.client.release_payment(&s.buyer, &id);
    assert_eq!(s.status(id), OrderStatus::Released);
    assert_eq!(s.balance(&s.supplier), PRICE);
}

#[test]
fn c15_stranger_cannot_release() {
    let s = Setup::new();
    let id = s.confirmed("PO-001");
    expect_err(
        s.client.try_release_payment(&s.stranger, &id),
        EscrowError::Unauthorized,
    );
    expect_err(
        s.client.try_release_payment(&s.admin, &id),
        EscrowError::Unauthorized,
    );
    assert_eq!(s.status(id), OrderStatus::Confirmed);
    assert_eq!(s.balance(&s.supplier), 0);
    assert_eq!(s.balance(&s.contract), PRICE);
}

#[test]
fn c15b_stranger_cannot_sign_as_supplier() {
    let s = Setup::new();
    let id = s.confirmed("PO-001");
    s.env.mock_auths(&[MockAuth {
        address: &s.stranger,
        invoke: &MockAuthInvoke {
            contract: &s.contract,
            fn_name: "release_payment",
            args: (&s.supplier, id).into_val(&s.env),
            sub_invokes: &[],
        },
    }]);
    expect_host_err(s.client.try_release_payment(&s.supplier, &id));
    assert_eq!(s.balance(&s.supplier), 0);
    assert_eq!(s.balance(&s.contract), PRICE);
}

#[test]
fn c16_release_before_confirmation_rejected() {
    let s = Setup::new();

    let created = s.create("A");
    expect_err(
        s.client.try_release_payment(&s.supplier, &created),
        EscrowError::InvalidState,
    );

    let funded = s.create_funded("B");
    expect_err(
        s.client.try_release_payment(&s.supplier, &funded),
        EscrowError::InvalidState,
    );

    let processing = s.processing("C");
    expect_err(
        s.client.try_release_payment(&s.supplier, &processing),
        EscrowError::InvalidState,
    );

    let shipped = s.shipped("D");
    expect_err(
        s.client.try_release_payment(&s.supplier, &shipped),
        EscrowError::InvalidState,
    );

    let delivered = s.delivered("E");
    expect_err(
        s.client.try_release_payment(&s.supplier, &delivered),
        EscrowError::ReviewPeriodActive,
    );

    assert_eq!(s.balance(&s.supplier), 0);
    assert_eq!(s.balance(&s.contract), 4 * PRICE);
}

#[test]
fn c17_duplicate_release_rejected() {
    let s = Setup::new();
    let id = s.confirmed("PO-001");
    s.client.release_payment(&s.supplier, &id);
    expect_err(
        s.client.try_release_payment(&s.supplier, &id),
        EscrowError::InvalidState,
    );
    expect_err(
        s.client.try_release_payment(&s.buyer, &id),
        EscrowError::InvalidState,
    );
    assert_eq!(s.balance(&s.supplier), PRICE);
    assert_eq!(s.balance(&s.contract), 0);
}

#[test]
fn c18_release_after_review_period_without_confirmation() {
    let s = Setup::new();
    let id = s.delivered("PO-001");
    let delivered_at = s.client.get_order(&id).delivered_at.unwrap();

    s.set_time(delivered_at + REVIEW - 1);
    expect_err(
        s.client.try_release_payment(&s.supplier, &id),
        EscrowError::ReviewPeriodActive,
    );

    s.set_time(delivered_at + REVIEW);
    s.client.release_payment(&s.supplier, &id);
    assert_eq!(
        s.env.events().all().filter_by_contract(&s.contract),
        [PaymentReleased {
            order_id: id,
            supplier: s.supplier.clone(),
            token: s.tusdc.clone(),
            amount: PRICE,
            released_by: s.supplier.clone(),
            via_timeout: true,
        }
        .to_xdr(&s.env, &s.contract)]
    );
    let o = s.client.get_order(&id);
    assert_eq!(o.status, OrderStatus::Released);
    assert_eq!(o.confirmed_at, Some(delivered_at + REVIEW));
    assert_eq!(s.balance(&s.supplier), PRICE);
}

#[test]
fn short_demo_review_period() {
    let s = Setup::new();
    let id = s.client.create_and_fund(
        &s.buyer,
        &s.supplier,
        &s.tusdc,
        &PRICE,
        &s.str("DEMO"),
        &DEADLINE,
        &(5 * 60),
    );
    s.client.mark_shipped(&s.supplier, &id, &None);
    s.client
        .mark_delivered(&s.supplier, &id, &s.str("left at reception"));
    s.advance(5 * 60);
    s.client.release_payment(&s.supplier, &id);
    assert_eq!(s.balance(&s.supplier), PRICE);
}

#[test]
fn c26_cancelled_or_refunded_orders_cannot_be_released() {
    let s = Setup::new();
    let cancelled = s.create("A");
    s.client.cancel_order(&s.buyer, &cancelled, &s.reason());
    expect_err(
        s.client.try_release_payment(&s.supplier, &cancelled),
        EscrowError::InvalidState,
    );

    let refunded = s.delivered("B");
    s.client.cancel_order(&s.supplier, &refunded, &s.reason());
    s.advance(REVIEW + 1);
    expect_err(
        s.client.try_release_payment(&s.supplier, &refunded),
        EscrowError::InvalidState,
    );
    assert_eq!(s.balance(&s.supplier), 0);
}
