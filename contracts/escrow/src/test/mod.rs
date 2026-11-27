//! Contract test suite. Test ids (C01…) match contracts-architecture.md §10.
extern crate std;

mod admin;
mod cancel;
mod create;
mod fulfil;
mod fund;
mod invariants;
mod release;

use core::fmt::Debug;

use soroban_sdk::{
    testutils::{Address as _, Ledger},
    token::{StellarAssetClient, TokenClient},
    vec, Address, Env, InvokeError, String, Symbol,
};

use crate::{EscrowContract, EscrowContractClient, EscrowError, OrderStatus};

/// SAC tokens use 7 decimals.
pub const UNIT: i128 = 10_000_000;
pub const PRICE: i128 = 500 * UNIT;
pub const START_BALANCE: i128 = 10_000 * UNIT;

pub const START_TIME: u64 = 1_700_000_000;
pub const DAY: u64 = 86_400;
pub const MIN_REVIEW: u64 = 60;
pub const MAX_REVIEW: u64 = 30 * DAY;
pub const REVIEW: u64 = 3 * DAY;
pub const DEADLINE: u64 = START_TIME + 7 * DAY;

pub struct Setup {
    pub env: Env,
    pub client: EscrowContractClient<'static>,
    pub contract: Address,
    pub admin: Address,
    pub buyer: Address,
    pub supplier: Address,
    pub stranger: Address,
    pub tusdc: Address,
    pub xlm: Address,
}

impl Setup {
    /// Fresh env with the escrow deployed, TUSDC + XLM allowlisted, and the
    /// buyer holding `START_BALANCE` of each. All auths are mocked unless a
    /// test overrides them with `env.mock_auths(...)`.
    pub fn new() -> Self {
        let env = Env::default();
        env.mock_all_auths();
        env.ledger().set_timestamp(START_TIME);

        let admin = Address::generate(&env);
        let buyer = Address::generate(&env);
        let supplier = Address::generate(&env);
        let stranger = Address::generate(&env);

        let tusdc = env
            .register_stellar_asset_contract_v2(Address::generate(&env))
            .address();
        let xlm = env
            .register_stellar_asset_contract_v2(Address::generate(&env))
            .address();

        let contract = env.register(
            EscrowContract,
            (
                admin.clone(),
                vec![&env, tusdc.clone(), xlm.clone()],
                MIN_REVIEW,
                MAX_REVIEW,
            ),
        );
        let client = EscrowContractClient::new(&env, &contract);

        StellarAssetClient::new(&env, &tusdc).mint(&buyer, &START_BALANCE);
        StellarAssetClient::new(&env, &xlm).mint(&buyer, &START_BALANCE);

        Self {
            env,
            client,
            contract,
            admin,
            buyer,
            supplier,
            stranger,
            tusdc,
            xlm,
        }
    }

    pub fn token(&self, token: &Address) -> TokenClient<'static> {
        TokenClient::new(&self.env, token)
    }

    /// TUSDC balance.
    pub fn balance(&self, who: &Address) -> i128 {
        self.token(&self.tusdc).balance(who)
    }

    pub fn str(&self, v: &str) -> String {
        String::from_str(&self.env, v)
    }

    pub fn str_of_len(&self, n: usize) -> String {
        String::from_str(&self.env, &"a".repeat(n))
    }

    pub fn reason(&self) -> Symbol {
        Symbol::new(&self.env, "changed_mind")
    }

    pub fn now(&self) -> u64 {
        self.env.ledger().timestamp()
    }

    pub fn advance(&self, secs: u64) {
        self.env.ledger().set_timestamp(self.now() + secs);
    }

    pub fn set_time(&self, t: u64) {
        self.env.ledger().set_timestamp(t);
    }

    pub fn status(&self, id: u64) -> OrderStatus {
        self.client.get_order(&id).status
    }

    // ── order builders ──

    pub fn create(&self, reference: &str) -> u64 {
        self.client.create_order(
            &self.buyer,
            &self.supplier,
            &self.tusdc,
            &PRICE,
            &self.str(reference),
            &DEADLINE,
            &REVIEW,
        )
    }

    pub fn create_funded(&self, reference: &str) -> u64 {
        self.client.create_and_fund(
            &self.buyer,
            &self.supplier,
            &self.tusdc,
            &PRICE,
            &self.str(reference),
            &DEADLINE,
            &REVIEW,
        )
    }

    pub fn processing(&self, reference: &str) -> u64 {
        let id = self.create_funded(reference);
        self.client.mark_processing(&self.supplier, &id);
        id
    }

    pub fn shipped(&self, reference: &str) -> u64 {
        let id = self.create_funded(reference);
        self.client
            .mark_shipped(&self.supplier, &id, &Some(self.str("TRK-123")));
        id
    }

    pub fn delivered(&self, reference: &str) -> u64 {
        let id = self.shipped(reference);
        self.client
            .mark_delivered(&self.supplier, &id, &self.str("Received by J. Ade"));
        id
    }

    pub fn confirmed(&self, reference: &str) -> u64 {
        let id = self.delivered(reference);
        self.client.confirm_delivery(&self.buyer, &id);
        id
    }
}

/// Assert a `try_*` call failed with a specific contract error.
pub fn expect_err<T: Debug, C: Debug>(
    res: Result<Result<T, C>, Result<EscrowError, InvokeError>>,
    expected: EscrowError,
) {
    match res {
        Err(Ok(e)) => assert_eq!(e, expected),
        other => panic!("expected Err({:?}), got {:?}", expected, other),
    }
}

/// Assert a `try_*` call failed at the host level (e.g. missing authorization),
/// not with a contract error.
pub fn expect_host_err<T: Debug, C: Debug>(
    res: Result<Result<T, C>, Result<EscrowError, InvokeError>>,
) {
    match res {
        Err(Err(_)) => {}
        other => panic!("expected host error (auth failure), got {:?}", other),
    }
}
