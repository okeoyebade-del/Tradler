use soroban_sdk::{
    testutils::{Address as _, MockAuth, MockAuthInvoke},
    Address, Event, IntoVal,
};

use super::*;
use crate::events::OrderCreated;
use soroban_sdk::testutils::Events as _;

#[test]
fn c01_create_order_stores_indexes_and_emits() {
    let s = Setup::new();
    let id = s.create("PO-001");
    assert_eq!(id, 1);

    // events().all() reflects only the most recent invocation, so check first.
    assert_eq!(
        s.env.events().all().filter_by_contract(&s.contract),
        [OrderCreated {
            order_id: id,
            buyer: s.buyer.clone(),
            supplier: s.supplier.clone(),
            token: s.tusdc.clone(),
            amount: PRICE,
            reference: s.str("PO-001"),
            delivery_deadline: DEADLINE,
            review_period: REVIEW,
        }
        .to_xdr(&s.env, &s.contract)]
    );

    let o = s.client.get_order(&id);
    assert_eq!(o.status, OrderStatus::Created);
    assert_eq!(o.buyer, s.buyer);
    assert_eq!(o.supplier, s.supplier);
    assert_eq!(o.token, s.tusdc);
    assert_eq!(o.amount, PRICE);
    assert_eq!(o.escrowed, 0);
    assert_eq!(o.reference, s.str("PO-001"));
    assert_eq!(o.delivery_deadline, DEADLINE);
    assert_eq!(o.review_period, REVIEW);
    assert_eq!(o.created_at, START_TIME);
    assert_eq!(o.funded_at, None);

    assert_eq!(s.client.order_count(), 1);
    assert_eq!(s.client.get_order_by_ref(&s.buyer, &s.str("PO-001")).id, id);
    assert_eq!(s.client.get_buyer_orders(&s.buyer, &0, &10).len(), 1);
    assert_eq!(s.client.get_supplier_orders(&s.supplier, &0, &10).len(), 1);
    assert_eq!(s.client.buyer_order_count(&s.buyer), 1);
    assert_eq!(s.client.supplier_order_count(&s.supplier), 1);

    // No funds move on creation.
    assert_eq!(s.balance(&s.buyer), START_BALANCE);
    assert_eq!(s.balance(&s.contract), 0);
}

#[test]
fn c01b_create_requires_buyer_signature() {
    let s = Setup::new();
    let args = (
        &s.buyer,
        &s.supplier,
        &s.tusdc,
        PRICE,
        s.str("PO-001"),
        DEADLINE,
        REVIEW,
    )
        .into_val(&s.env);
    // Only the stranger signs, but the call names `buyer` as the buyer.
    s.env.mock_auths(&[MockAuth {
        address: &s.stranger,
        invoke: &MockAuthInvoke {
            contract: &s.contract,
            fn_name: "create_order",
            args,
            sub_invokes: &[],
        },
    }]);
    expect_host_err(s.client.try_create_order(
        &s.buyer,
        &s.supplier,
        &s.tusdc,
        &PRICE,
        &s.str("PO-001"),
        &DEADLINE,
        &REVIEW,
    ));
}

#[test]
fn c02_duplicate_reference_same_buyer_rejected() {
    let s = Setup::new();
    s.create("PO-001");
    expect_err(
        s.client.try_create_order(
            &s.buyer,
            &s.supplier,
            &s.tusdc,
            &PRICE,
            &s.str("PO-001"),
            &DEADLINE,
            &REVIEW,
        ),
        EscrowError::DuplicateReference,
    );
    assert_eq!(s.client.order_count(), 1);
}

#[test]
fn c03_same_reference_different_buyer_allowed() {
    let s = Setup::new();
    s.create("PO-001");
    let other_buyer = Address::generate(&s.env);
    let id = s.client.create_order(
        &other_buyer,
        &s.supplier,
        &s.tusdc,
        &PRICE,
        &s.str("PO-001"),
        &DEADLINE,
        &REVIEW,
    );
    assert_eq!(id, 2);
    assert_eq!(
        s.client.get_order_by_ref(&other_buyer, &s.str("PO-001")).id,
        2
    );
    assert_eq!(s.client.get_order_by_ref(&s.buyer, &s.str("PO-001")).id, 1);
}

#[test]
fn c04_invalid_inputs_rejected() {
    let s = Setup::new();
    let try_create = |supplier: &Address,
                      token: &Address,
                      amount: i128,
                      reference: &str,
                      deadline: u64,
                      review: u64| {
        s.client.try_create_order(
            &s.buyer,
            supplier,
            token,
            &amount,
            &s.str(reference),
            &deadline,
            &review,
        )
    };

    // Amount
    expect_err(
        try_create(&s.supplier, &s.tusdc, 0, "A", DEADLINE, REVIEW),
        EscrowError::InvalidAmount,
    );
    expect_err(
        try_create(&s.supplier, &s.tusdc, -1, "A", DEADLINE, REVIEW),
        EscrowError::InvalidAmount,
    );

    // Token not on the allowlist
    let rogue = s
        .env
        .register_stellar_asset_contract_v2(Address::generate(&s.env))
        .address();
    expect_err(
        try_create(&s.supplier, &rogue, PRICE, "A", DEADLINE, REVIEW),
        EscrowError::UnsupportedToken,
    );

    // Buyer cannot be their own supplier
    expect_err(
        try_create(&s.buyer, &s.tusdc, PRICE, "A", DEADLINE, REVIEW),
        EscrowError::SameParty,
    );

    // Deadline must be in the future
    expect_err(
        try_create(&s.supplier, &s.tusdc, PRICE, "A", START_TIME, REVIEW),
        EscrowError::InvalidDeadline,
    );
    expect_err(
        try_create(&s.supplier, &s.tusdc, PRICE, "A", START_TIME - 1, REVIEW),
        EscrowError::InvalidDeadline,
    );

    // Review period bounds
    expect_err(
        try_create(&s.supplier, &s.tusdc, PRICE, "A", DEADLINE, MIN_REVIEW - 1),
        EscrowError::InvalidReviewPeriod,
    );
    expect_err(
        try_create(&s.supplier, &s.tusdc, PRICE, "A", DEADLINE, MAX_REVIEW + 1),
        EscrowError::InvalidReviewPeriod,
    );

    // Reference length
    expect_err(
        try_create(&s.supplier, &s.tusdc, PRICE, "", DEADLINE, REVIEW),
        EscrowError::InvalidReference,
    );
    let long = "a".repeat(65);
    expect_err(
        try_create(&s.supplier, &s.tusdc, PRICE, &long, DEADLINE, REVIEW),
        EscrowError::InvalidReference,
    );

    assert_eq!(s.client.order_count(), 0);

    // Boundary values are accepted.
    let max_ref = "a".repeat(64);
    assert!(try_create(
        &s.supplier,
        &s.tusdc,
        1,
        &max_ref,
        START_TIME + 1,
        MIN_REVIEW
    )
    .is_ok());
    assert!(try_create(&s.supplier, &s.xlm, PRICE, "B", DEADLINE, MAX_REVIEW).is_ok());
    assert_eq!(s.client.order_count(), 2);
}

#[test]
fn unknown_order_not_found() {
    let s = Setup::new();
    expect_err(s.client.try_get_order(&99), EscrowError::OrderNotFound);
    expect_err(
        s.client.try_fund_order(&s.buyer, &99),
        EscrowError::OrderNotFound,
    );
    expect_err(
        s.client.try_release_payment(&s.buyer, &99),
        EscrowError::OrderNotFound,
    );
    expect_err(
        s.client.try_get_order_by_ref(&s.buyer, &s.str("nope")),
        EscrowError::OrderNotFound,
    );
}

#[test]
fn c31_pagination_of_party_views() {
    let s = Setup::new();
    for i in 0..55u32 {
        s.create(&std::format!("PO-{i}"));
    }
    let ids =
        |v: soroban_sdk::Vec<crate::Order>| v.iter().map(|o| o.id).collect::<std::vec::Vec<_>>();

    assert_eq!(ids(s.client.get_buyer_orders(&s.buyer, &0, &3)), [1, 2, 3]);
    assert_eq!(ids(s.client.get_buyer_orders(&s.buyer, &3, &3)), [4, 5, 6]);
    assert_eq!(
        ids(s.client.get_supplier_orders(&s.supplier, &53, &10)),
        [54, 55]
    );
    assert_eq!(s.client.get_buyer_orders(&s.buyer, &60, &10).len(), 0);
    // Limit is capped at MAX_PAGE_SIZE.
    assert_eq!(
        s.client.get_buyer_orders(&s.buyer, &0, &1000).len(),
        crate::MAX_PAGE_SIZE
    );
    // Other addresses see nothing.
    assert_eq!(s.client.get_buyer_orders(&s.stranger, &0, &10).len(), 0);
    assert_eq!(s.client.buyer_order_count(&s.buyer), 55);
}
