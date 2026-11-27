use soroban_sdk::Event;

use super::*;
use crate::events::{DeliveryConfirmed, StatusUpdated};
use soroban_sdk::testutils::Events as _;

#[test]
fn c10_supplier_fulfilment_path() {
    let s = Setup::new();
    let id = s.create_funded("PO-001");

    s.advance(100);
    s.client.mark_processing(&s.supplier, &id);
    // events().all() reflects only the most recent invocation, so check first.
    assert_eq!(
        s.env.events().all().filter_by_contract(&s.contract),
        [StatusUpdated {
            order_id: id,
            supplier: s.supplier.clone(),
            status: OrderStatus::Processing,
            detail: None
        }
        .to_xdr(&s.env, &s.contract)]
    );
    assert_eq!(s.status(id), OrderStatus::Processing);

    s.advance(100);
    s.client
        .mark_shipped(&s.supplier, &id, &Some(s.str("DHL-777")));
    let o = s.client.get_order(&id);
    assert_eq!(o.status, OrderStatus::Shipped);
    assert_eq!(o.shipped_at, Some(START_TIME + 200));
    assert_eq!(o.shipment_ref, Some(s.str("DHL-777")));

    s.advance(100);
    s.client
        .mark_delivered(&s.supplier, &id, &s.str("Received by J. Ade, waybill 4411"));
    assert_eq!(
        s.env.events().all().filter_by_contract(&s.contract),
        [StatusUpdated {
            order_id: id,
            supplier: s.supplier.clone(),
            status: OrderStatus::Delivered,
            detail: Some(s.str("Received by J. Ade, waybill 4411")),
        }
        .to_xdr(&s.env, &s.contract)]
    );
    let o = s.client.get_order(&id);
    assert_eq!(o.status, OrderStatus::Delivered);
    assert_eq!(o.delivered_at, Some(START_TIME + 300));
    assert_eq!(
        o.delivery_note,
        Some(s.str("Received by J. Ade, waybill 4411"))
    );

    // Funds still locked; nothing paid yet.
    assert_eq!(s.balance(&s.contract), PRICE);
    assert_eq!(s.balance(&s.supplier), 0);

    s.advance(100);
    s.client.confirm_delivery(&s.buyer, &id);
    assert_eq!(
        s.env.events().all().filter_by_contract(&s.contract),
        [DeliveryConfirmed {
            order_id: id,
            buyer: s.buyer.clone()
        }
        .to_xdr(&s.env, &s.contract)]
    );
    let o = s.client.get_order(&id);
    assert_eq!(o.status, OrderStatus::Confirmed);
    assert_eq!(o.confirmed_at, Some(START_TIME + 400));
    // Confirmation alone does not move money.
    assert_eq!(s.balance(&s.contract), PRICE);
    assert_eq!(s.balance(&s.supplier), 0);
}

#[test]
fn ship_directly_from_funded_without_tracking() {
    let s = Setup::new();
    let id = s.create_funded("PO-001");
    s.client.mark_shipped(&s.supplier, &id, &None);
    let o = s.client.get_order(&id);
    assert_eq!(o.status, OrderStatus::Shipped);
    assert_eq!(o.shipment_ref, None);
}

#[test]
fn c11_delivery_note_and_shipment_ref_length_limits() {
    let s = Setup::new();
    let id = s.create_funded("PO-001");

    expect_err(
        s.client
            .try_mark_shipped(&s.supplier, &id, &Some(s.str(""))),
        EscrowError::InvalidNote,
    );
    expect_err(
        s.client
            .try_mark_shipped(&s.supplier, &id, &Some(s.str_of_len(65))),
        EscrowError::InvalidNote,
    );
    s.client
        .mark_shipped(&s.supplier, &id, &Some(s.str_of_len(64)));

    expect_err(
        s.client.try_mark_delivered(&s.supplier, &id, &s.str("")),
        EscrowError::InvalidNote,
    );
    expect_err(
        s.client
            .try_mark_delivered(&s.supplier, &id, &s.str_of_len(257)),
        EscrowError::InvalidNote,
    );
    assert_eq!(s.status(id), OrderStatus::Shipped);
    s.client
        .mark_delivered(&s.supplier, &id, &s.str_of_len(256));
    assert_eq!(s.status(id), OrderStatus::Delivered);
}

#[test]
fn c12_only_supplier_updates_fulfilment() {
    let s = Setup::new();
    let id = s.create_funded("PO-001");
    expect_err(
        s.client.try_mark_processing(&s.buyer, &id),
        EscrowError::Unauthorized,
    );
    expect_err(
        s.client.try_mark_processing(&s.stranger, &id),
        EscrowError::Unauthorized,
    );
    expect_err(
        s.client.try_mark_shipped(&s.buyer, &id, &None),
        EscrowError::Unauthorized,
    );

    s.client.mark_shipped(&s.supplier, &id, &None);
    expect_err(
        s.client.try_mark_delivered(&s.buyer, &id, &s.str("fake")),
        EscrowError::Unauthorized,
    );
    expect_err(
        s.client
            .try_mark_delivered(&s.stranger, &id, &s.str("fake")),
        EscrowError::Unauthorized,
    );
}

#[test]
fn c13_fulfilment_requires_correct_state() {
    let s = Setup::new();
    // Unfunded order cannot be fulfilled.
    let unfunded = s.create("PO-001");
    expect_err(
        s.client.try_mark_processing(&s.supplier, &unfunded),
        EscrowError::InvalidState,
    );
    expect_err(
        s.client.try_mark_shipped(&s.supplier, &unfunded, &None),
        EscrowError::InvalidState,
    );
    expect_err(
        s.client
            .try_mark_delivered(&s.supplier, &unfunded, &s.str("x")),
        EscrowError::InvalidState,
    );

    // Can't skip from Funded straight to Delivered, or repeat a step.
    let id = s.processing("PO-002");
    expect_err(
        s.client.try_mark_processing(&s.supplier, &id),
        EscrowError::InvalidState,
    );
    expect_err(
        s.client.try_mark_delivered(&s.supplier, &id, &s.str("x")),
        EscrowError::InvalidState,
    );
    s.client.mark_shipped(&s.supplier, &id, &None);
    expect_err(
        s.client.try_mark_shipped(&s.supplier, &id, &None),
        EscrowError::InvalidState,
    );
    expect_err(
        s.client.try_mark_processing(&s.supplier, &id),
        EscrowError::InvalidState,
    );
}

#[test]
fn confirm_delivery_rules() {
    let s = Setup::new();
    let id = s.shipped("PO-001");
    // Not yet delivered.
    expect_err(
        s.client.try_confirm_delivery(&s.buyer, &id),
        EscrowError::InvalidState,
    );

    s.client.mark_delivered(&s.supplier, &id, &s.str("done"));
    // Only the buyer can confirm.
    expect_err(
        s.client.try_confirm_delivery(&s.supplier, &id),
        EscrowError::Unauthorized,
    );
    expect_err(
        s.client.try_confirm_delivery(&s.stranger, &id),
        EscrowError::Unauthorized,
    );

    s.client.confirm_delivery(&s.buyer, &id);
    // Not twice.
    expect_err(
        s.client.try_confirm_delivery(&s.buyer, &id),
        EscrowError::InvalidState,
    );
    // Supplier can no longer change fulfilment state.
    expect_err(
        s.client
            .try_mark_delivered(&s.supplier, &id, &s.str("again")),
        EscrowError::InvalidState,
    );
}
