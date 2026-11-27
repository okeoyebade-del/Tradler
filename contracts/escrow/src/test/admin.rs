use soroban_sdk::{
    testutils::{Address as _, MockAuth, MockAuthInvoke},
    vec, Address, Env, IntoVal,
};

use super::*;

#[test]
fn config_reflects_constructor() {
    let s = Setup::new();
    let cfg = s.client.get_config();
    assert_eq!(cfg.admin, s.admin);
    assert_eq!(cfg.min_review, MIN_REVIEW);
    assert_eq!(cfg.max_review, MAX_REVIEW);
    assert_eq!(cfg.tokens.len(), 2);
    assert!(cfg.tokens.contains(&s.tusdc));
    assert!(cfg.tokens.contains(&s.xlm));
    assert!(s.client.is_supported_token(&s.tusdc));
    assert!(!s.client.is_supported_token(&s.stranger));
    assert_eq!(s.client.order_count(), 0);
}

#[test]
#[should_panic]
fn constructor_rejects_inverted_review_bounds() {
    let env = Env::default();
    let admin = Address::generate(&env);
    env.register(
        EscrowContract,
        (
            admin,
            vec![&env] as soroban_sdk::Vec<Address>,
            100u64,
            10u64,
        ),
    );
}

#[test]
fn c28_admin_has_no_power_over_orders() {
    let s = Setup::new();
    let id = s.confirmed("A");
    expect_err(
        s.client.try_release_payment(&s.admin, &id),
        EscrowError::Unauthorized,
    );
    expect_err(
        s.client.try_cancel_order(&s.admin, &id, &s.reason()),
        EscrowError::Unauthorized,
    );
    let funded = s.create_funded("B");
    expect_err(
        s.client.try_cancel_order(&s.admin, &funded, &s.reason()),
        EscrowError::Unauthorized,
    );
    expect_err(
        s.client.try_mark_shipped(&s.admin, &funded, &None),
        EscrowError::Unauthorized,
    );
    assert_eq!(s.balance(&s.contract), 2 * PRICE);
}

#[test]
fn c29_removing_a_token_blocks_new_orders_but_not_settlement() {
    let s = Setup::new();
    let funded = s.confirmed("A");
    let unfunded = s.create("B");

    s.client.remove_token(&s.tusdc);
    assert!(!s.client.is_supported_token(&s.tusdc));

    // New orders and new funding with the removed token are rejected.
    expect_err(
        s.client.try_create_order(
            &s.buyer,
            &s.supplier,
            &s.tusdc,
            &PRICE,
            &s.str("C"),
            &DEADLINE,
            &REVIEW,
        ),
        EscrowError::UnsupportedToken,
    );
    expect_err(
        s.client.try_fund_order(&s.buyer, &unfunded),
        EscrowError::UnsupportedToken,
    );

    // Existing escrow still settles normally.
    s.client.release_payment(&s.supplier, &funded);
    assert_eq!(s.balance(&s.supplier), PRICE);
    // Unfunded order can still be cancelled.
    s.client.cancel_order(&s.buyer, &unfunded, &s.reason());

    // Re-adding restores it.
    s.client.add_token(&s.tusdc);
    assert!(s.client.is_supported_token(&s.tusdc));
    s.create_funded("D");
}

#[test]
fn token_management_requires_admin_signature() {
    let s = Setup::new();
    let new_token = Address::generate(&s.env);
    s.env.mock_auths(&[MockAuth {
        address: &s.stranger,
        invoke: &MockAuthInvoke {
            contract: &s.contract,
            fn_name: "add_token",
            args: (&new_token,).into_val(&s.env),
            sub_invokes: &[],
        },
    }]);
    assert!(s.client.try_add_token(&new_token).is_err());
    assert!(!s.client.is_supported_token(&new_token));
}

#[test]
fn transfer_admin_hands_over_allowlist_control() {
    let s = Setup::new();
    let new_admin = Address::generate(&s.env);
    s.client.transfer_admin(&new_admin);
    let auths = s.env.auths();
    let signers: std::vec::Vec<_> = auths.iter().map(|(a, _)| a.clone()).collect();
    assert!(signers.contains(&s.admin));
    assert!(signers.contains(&new_admin));
    assert_eq!(s.client.get_config().admin, new_admin);
}
