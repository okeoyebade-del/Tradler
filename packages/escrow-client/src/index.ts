import { Buffer } from "buffer";
import { Address } from "@stellar/stellar-sdk";
import {
  AssembledTransaction,
  Client as ContractClient,
  ClientOptions as ContractClientOptions,
  MethodOptions,
  Result,
  Spec as ContractSpec,
} from "@stellar/stellar-sdk/contract";
import type {
  u32,
  i32,
  u64,
  i64,
  u128,
  i128,
  u256,
  i256,
  Option,
  Timepoint,
  Duration,
} from "@stellar/stellar-sdk/contract";
export * from "@stellar/stellar-sdk";
export * as contract from "@stellar/stellar-sdk/contract";
export * as rpc from "@stellar/stellar-sdk/rpc";

if (typeof window !== "undefined") {
  //@ts-ignore Buffer exists
  window.Buffer = window.Buffer || Buffer;
}


export const networks = {
  testnet: {
    networkPassphrase: "Test SDF Network ; September 2015",
    contractId: "CACYMFHPJ2B5FHKOYCQ2S3U4LMLAV74JSBVYLU32P6EESK3MXVSEQS76",
  }
} as const


export interface Order {
  /**
 * Agreed price in the token's smallest unit.
 */
amount: i128;
  buyer: string;
  cancelled_by: Option<string>;
  confirmed_at: Option<u64>;
  created_at: u64;
  delivered_at: Option<u64>;
  /**
 * Ledger timestamp (seconds) by which the supplier should deliver.
 */
delivery_deadline: u64;
  /**
 * Supplier's delivery confirmation, 1–256 bytes.
 */
delivery_note: Option<string>;
  /**
 * Amount currently held for this order: always 0 or `amount`.
 */
escrowed: i128;
  funded_at: Option<u64>;
  id: u64;
  /**
 * Buyer-supplied reference, unique per buyer, 1–64 bytes.
 */
reference: string;
  /**
 * Seconds the buyer has to confirm after `Delivered` before the
 * order may be released without confirmation.
 */
review_period: u64;
  /**
 * Time of release, refund, or unfunded cancellation.
 */
settled_at: Option<u64>;
  /**
 * Optional tracking number, ≤ 64 bytes.
 */
shipment_ref: Option<string>;
  shipped_at: Option<u64>;
  status: OrderStatus;
  supplier: string;
  /**
 * Payment asset (Stellar Asset Contract). Fixed at creation.
 */
token: string;
}


export interface Config {
  admin: string;
  max_review: u64;
  min_review: u64;
  tokens: Array<string>;
}

/**
 * Lifecycle of an order. `Released`, `Cancelled` and `Refunded` are terminal.
 */
export type OrderStatus = {tag: "Created", values: void} | {tag: "Funded", values: void} | {tag: "Processing", values: void} | {tag: "Shipped", values: void} | {tag: "Delivered", values: void} | {tag: "Confirmed", values: void} | {tag: "Released", values: void} | {tag: "Cancelled", values: void} | {tag: "Refunded", values: void};

/**
 * Every way an escrow call can be rejected. Codes are stable: the dApp maps
 * them to user-facing messages, so never renumber an existing variant.
 */
export const EscrowError = {
  /**
   * Caller is not a permitted party for this action.
   */
  1: {message:"Unauthorized"},
  2: {message:"OrderNotFound"},
  /**
   * Action not allowed from the order's current status (also covers repeats).
   */
  3: {message:"InvalidState"},
  4: {message:"InvalidAmount"},
  5: {message:"UnsupportedToken"},
  6: {message:"DuplicateReference"},
  7: {message:"InvalidReference"},
  8: {message:"InvalidDeadline"},
  9: {message:"InvalidReviewPeriod"},
  10: {message:"SameParty"},
  /**
   * Buyer's token balance can't cover the order amount.
   */
  11: {message:"InsufficientBalance"},
  /**
   * Escrowed amount doesn't match the order at settlement (should be unreachable).
   */
  12: {message:"InsufficientEscrow"},
  /**
   * Buyer tried to cancel an in-progress order before the delivery deadline.
   */
  13: {message:"DeadlineNotPassed"},
  /**
   * Timeout release attempted before the buyer's review period ended.
   */
  14: {message:"ReviewPeriodActive"},
  /**
   * Empty or too-long delivery note / shipment reference.
   */
  15: {message:"InvalidNote"}
}











export interface Client {
  /**
   * Construct and simulate a add_token transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Allow a new payment asset for future orders.
   */
  add_token: ({token}: {token: string}, options?: MethodOptions) => Promise<AssembledTransaction<null>>

  /**
   * Construct and simulate a get_order transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  get_order: ({order_id}: {order_id: u64}, options?: MethodOptions) => Promise<AssembledTransaction<Result<Order>>>

  /**
   * Construct and simulate a fund_order transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Lock the full order amount in escrow. Buyer only, from `Created`.
   */
  fund_order: ({buyer, order_id}: {buyer: string, order_id: u64}, options?: MethodOptions) => Promise<AssembledTransaction<Result<void>>>

  /**
   * Construct and simulate a get_config transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  get_config: (options?: MethodOptions) => Promise<AssembledTransaction<Config>>

  /**
   * Construct and simulate a order_count transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Total number of orders ever created (ids run from 1 to this value).
   */
  order_count: (options?: MethodOptions) => Promise<AssembledTransaction<u64>>

  /**
   * Construct and simulate a cancel_order transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Cancel an order. Unfunded orders become `Cancelled`; funded orders are
   * refunded to the buyer in full, in this same call, and become `Refunded`.
   * 
   * | status                | buyer                    | supplier |
   * |-----------------------|--------------------------|----------|
   * | Created, Funded       | yes                      | yes      |
   * | Processing, Shipped   | only after the deadline  | yes      |
   * | Delivered             | no                       | yes      |
   * | Confirmed or terminal | no                       | no       |
   */
  cancel_order: ({caller, order_id, reason}: {caller: string, order_id: u64, reason: string}, options?: MethodOptions) => Promise<AssembledTransaction<Result<void>>>

  /**
   * Construct and simulate a create_order transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Create an unfunded order. Returns the new order id.
   */
  create_order: ({buyer, supplier, token, amount, reference, delivery_deadline, review_period}: {buyer: string, supplier: string, token: string, amount: i128, reference: string, delivery_deadline: u64, review_period: u64}, options?: MethodOptions) => Promise<AssembledTransaction<Result<u64>>>

  /**
   * Construct and simulate a mark_shipped transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Supplier dispatches the goods, optionally with a tracking reference.
   */
  mark_shipped: ({supplier, order_id, shipment_ref}: {supplier: string, order_id: u64, shipment_ref: Option<string>}, options?: MethodOptions) => Promise<AssembledTransaction<Result<void>>>

  /**
   * Construct and simulate a remove_token transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Stop accepting an asset for new orders and new funding. Orders that
   * are already funded with it still release and refund normally.
   */
  remove_token: ({token}: {token: string}, options?: MethodOptions) => Promise<AssembledTransaction<null>>

  /**
   * Construct and simulate a total_locked transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Sum currently held in escrow for `token`, across all orders.
   */
  total_locked: ({token}: {token: string}, options?: MethodOptions) => Promise<AssembledTransaction<i128>>

  /**
   * Construct and simulate a mark_delivered transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Supplier's delivery confirmation. Starts the buyer's review period.
   */
  mark_delivered: ({supplier, order_id, note}: {supplier: string, order_id: u64, note: string}, options?: MethodOptions) => Promise<AssembledTransaction<Result<void>>>

  /**
   * Construct and simulate a transfer_admin transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Hand allowlist management to a new admin. Both parties must sign.
   */
  transfer_admin: ({new_admin}: {new_admin: string}, options?: MethodOptions) => Promise<AssembledTransaction<null>>

  /**
   * Construct and simulate a create_and_fund transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Create an order and lock its full amount in escrow, with one signature.
   */
  create_and_fund: ({buyer, supplier, token, amount, reference, delivery_deadline, review_period}: {buyer: string, supplier: string, token: string, amount: i128, reference: string, delivery_deadline: u64, review_period: u64}, options?: MethodOptions) => Promise<AssembledTransaction<Result<u64>>>

  /**
   * Construct and simulate a mark_processing transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Supplier accepts the funded order and starts preparing it.
   */
  mark_processing: ({supplier, order_id}: {supplier: string, order_id: u64}, options?: MethodOptions) => Promise<AssembledTransaction<Result<void>>>

  /**
   * Construct and simulate a release_payment transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Pay the escrowed amount to the supplier. Callable by the buyer or the
   * supplier once the order is `Confirmed`, or once it has been
   * `Delivered` for at least its review period.
   */
  release_payment: ({caller, order_id}: {caller: string, order_id: u64}, options?: MethodOptions) => Promise<AssembledTransaction<Result<void>>>

  /**
   * Construct and simulate a confirm_delivery transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Buyer accepts the delivery, unlocking release of payment.
   */
  confirm_delivery: ({buyer, order_id}: {buyer: string, order_id: u64}, options?: MethodOptions) => Promise<AssembledTransaction<Result<void>>>

  /**
   * Construct and simulate a get_buyer_orders transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Orders where `buyer` is the buyer, oldest first. `limit` is capped at `MAX_PAGE_SIZE`.
   */
  get_buyer_orders: ({buyer, start, limit}: {buyer: string, start: u32, limit: u32}, options?: MethodOptions) => Promise<AssembledTransaction<Array<Order>>>

  /**
   * Construct and simulate a get_order_by_ref transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  get_order_by_ref: ({buyer, reference}: {buyer: string, reference: string}, options?: MethodOptions) => Promise<AssembledTransaction<Result<Order>>>

  /**
   * Construct and simulate a buyer_order_count transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  buyer_order_count: ({buyer}: {buyer: string}, options?: MethodOptions) => Promise<AssembledTransaction<u32>>

  /**
   * Construct and simulate a is_supported_token transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  is_supported_token: ({token}: {token: string}, options?: MethodOptions) => Promise<AssembledTransaction<boolean>>

  /**
   * Construct and simulate a get_supplier_orders transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Orders where `supplier` is the supplier, oldest first. `limit` is capped at `MAX_PAGE_SIZE`.
   */
  get_supplier_orders: ({supplier, start, limit}: {supplier: string, start: u32, limit: u32}, options?: MethodOptions) => Promise<AssembledTransaction<Array<Order>>>

  /**
   * Construct and simulate a supplier_order_count transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  supplier_order_count: ({supplier}: {supplier: string}, options?: MethodOptions) => Promise<AssembledTransaction<u32>>

}
export class Client extends ContractClient {
  static async deploy<T = Client>(
        /** Constructor/Initialization Args for the contract's `__constructor` method */
        {admin, tokens, min_review, max_review}: {admin: string, tokens: Array<string>, min_review: u64, max_review: u64},
    /** Options for initializing a Client as well as for calling a method, with extras specific to deploying. */
    options: MethodOptions &
      Omit<ContractClientOptions, "contractId"> & {
        /** The hash of the Wasm blob, which must already be installed on-chain. */
        wasmHash: Buffer | string;
        /** Salt used to generate the contract's ID. Passed through to {@link Operation.createCustomContract}. Default: random. */
        salt?: Buffer | Uint8Array;
        /** The format used to decode `wasmHash`, if it's provided as a string. */
        format?: "hex" | "base64";
      }
  ): Promise<AssembledTransaction<T>> {
    return ContractClient.deploy({admin, tokens, min_review, max_review}, options)
  }
  constructor(public readonly options: ContractClientOptions) {
    super(
      new ContractSpec([ "AAAAAAAAACxBbGxvdyBhIG5ldyBwYXltZW50IGFzc2V0IGZvciBmdXR1cmUgb3JkZXJzLgAAAAlhZGRfdG9rZW4AAAAAAAABAAAAAAAAAAV0b2tlbgAAAAAAABMAAAAA",
        "AAAAAAAAAAAAAAAJZ2V0X29yZGVyAAAAAAAAAQAAAAAAAAAIb3JkZXJfaWQAAAAGAAAAAQAAA+kAAAfQAAAABU9yZGVyAAAAAAAH0AAAAAtFc2Nyb3dFcnJvcgA=",
        "AAAAAAAAAEFMb2NrIHRoZSBmdWxsIG9yZGVyIGFtb3VudCBpbiBlc2Nyb3cuIEJ1eWVyIG9ubHksIGZyb20gYENyZWF0ZWRgLgAAAAAAAApmdW5kX29yZGVyAAAAAAACAAAAAAAAAAVidXllcgAAAAAAABMAAAAAAAAACG9yZGVyX2lkAAAABgAAAAEAAAPpAAAAAgAAB9AAAAALRXNjcm93RXJyb3IA",
        "AAAAAAAAAAAAAAAKZ2V0X2NvbmZpZwAAAAAAAAAAAAEAAAfQAAAABkNvbmZpZwAA",
        "AAAAAAAAAENUb3RhbCBudW1iZXIgb2Ygb3JkZXJzIGV2ZXIgY3JlYXRlZCAoaWRzIHJ1biBmcm9tIDEgdG8gdGhpcyB2YWx1ZSkuAAAAAAtvcmRlcl9jb3VudAAAAAAAAAAAAQAAAAY=",
        "AAAAAAAAAhBDYW5jZWwgYW4gb3JkZXIuIFVuZnVuZGVkIG9yZGVycyBiZWNvbWUgYENhbmNlbGxlZGA7IGZ1bmRlZCBvcmRlcnMgYXJlCnJlZnVuZGVkIHRvIHRoZSBidXllciBpbiBmdWxsLCBpbiB0aGlzIHNhbWUgY2FsbCwgYW5kIGJlY29tZSBgUmVmdW5kZWRgLgoKfCBzdGF0dXMgICAgICAgICAgICAgICAgfCBidXllciAgICAgICAgICAgICAgICAgICAgfCBzdXBwbGllciB8CnwtLS0tLS0tLS0tLS0tLS0tLS0tLS0tLXwtLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLXwtLS0tLS0tLS0tfAp8IENyZWF0ZWQsIEZ1bmRlZCAgICAgICB8IHllcyAgICAgICAgICAgICAgICAgICAgICB8IHllcyAgICAgIHwKfCBQcm9jZXNzaW5nLCBTaGlwcGVkICAgfCBvbmx5IGFmdGVyIHRoZSBkZWFkbGluZSAgfCB5ZXMgICAgICB8CnwgRGVsaXZlcmVkICAgICAgICAgICAgIHwgbm8gICAgICAgICAgICAgICAgICAgICAgIHwgeWVzICAgICAgfAp8IENvbmZpcm1lZCBvciB0ZXJtaW5hbCB8IG5vICAgICAgICAgICAgICAgICAgICAgICB8IG5vICAgICAgIHwAAAAMY2FuY2VsX29yZGVyAAAAAwAAAAAAAAAGY2FsbGVyAAAAAAATAAAAAAAAAAhvcmRlcl9pZAAAAAYAAAAAAAAABnJlYXNvbgAAAAAAEQAAAAEAAAPpAAAAAgAAB9AAAAALRXNjcm93RXJyb3IA",
        "AAAAAAAAADNDcmVhdGUgYW4gdW5mdW5kZWQgb3JkZXIuIFJldHVybnMgdGhlIG5ldyBvcmRlciBpZC4AAAAADGNyZWF0ZV9vcmRlcgAAAAcAAAAAAAAABWJ1eWVyAAAAAAAAEwAAAAAAAAAIc3VwcGxpZXIAAAATAAAAAAAAAAV0b2tlbgAAAAAAABMAAAAAAAAABmFtb3VudAAAAAAACwAAAAAAAAAJcmVmZXJlbmNlAAAAAAAAEAAAAAAAAAARZGVsaXZlcnlfZGVhZGxpbmUAAAAAAAAGAAAAAAAAAA1yZXZpZXdfcGVyaW9kAAAAAAAABgAAAAEAAAPpAAAABgAAB9AAAAALRXNjcm93RXJyb3IA",
        "AAAAAAAAAERTdXBwbGllciBkaXNwYXRjaGVzIHRoZSBnb29kcywgb3B0aW9uYWxseSB3aXRoIGEgdHJhY2tpbmcgcmVmZXJlbmNlLgAAAAxtYXJrX3NoaXBwZWQAAAADAAAAAAAAAAhzdXBwbGllcgAAABMAAAAAAAAACG9yZGVyX2lkAAAABgAAAAAAAAAMc2hpcG1lbnRfcmVmAAAD6AAAABAAAAABAAAD6QAAAAIAAAfQAAAAC0VzY3Jvd0Vycm9yAA==",
        "AAAAAAAAAIFTdG9wIGFjY2VwdGluZyBhbiBhc3NldCBmb3IgbmV3IG9yZGVycyBhbmQgbmV3IGZ1bmRpbmcuIE9yZGVycyB0aGF0CmFyZSBhbHJlYWR5IGZ1bmRlZCB3aXRoIGl0IHN0aWxsIHJlbGVhc2UgYW5kIHJlZnVuZCBub3JtYWxseS4AAAAAAAAMcmVtb3ZlX3Rva2VuAAAAAQAAAAAAAAAFdG9rZW4AAAAAAAATAAAAAA==",
        "AAAAAAAAADxTdW0gY3VycmVudGx5IGhlbGQgaW4gZXNjcm93IGZvciBgdG9rZW5gLCBhY3Jvc3MgYWxsIG9yZGVycy4AAAAMdG90YWxfbG9ja2VkAAAAAQAAAAAAAAAFdG9rZW4AAAAAAAATAAAAAQAAAAs=",
        "AAAAAAAAAOdSdW5zIG9uY2UgYXQgZGVwbG95IHRpbWUuCgotIGBhZG1pbmA6IG1heSBtYW5hZ2UgdGhlIHRva2VuIGFsbG93bGlzdCAobm90aGluZyBlbHNlKS4KLSBgdG9rZW5zYDogaW5pdGlhbGx5IHN1cHBvcnRlZCBwYXltZW50IGFzc2V0cyAoU0FDIGFkZHJlc3NlcykuCi0gYG1pbl9yZXZpZXdgIC8gYG1heF9yZXZpZXdgOiBib3VuZHMsIGluIHNlY29uZHMsIGZvciBlYWNoIG9yZGVyJ3MgcmV2aWV3IHBlcmlvZC4AAAAADV9fY29uc3RydWN0b3IAAAAAAAAEAAAAAAAAAAVhZG1pbgAAAAAAABMAAAAAAAAABnRva2VucwAAAAAD6gAAABMAAAAAAAAACm1pbl9yZXZpZXcAAAAAAAYAAAAAAAAACm1heF9yZXZpZXcAAAAAAAYAAAAA",
        "AAAAAAAAAENTdXBwbGllcidzIGRlbGl2ZXJ5IGNvbmZpcm1hdGlvbi4gU3RhcnRzIHRoZSBidXllcidzIHJldmlldyBwZXJpb2QuAAAAAA5tYXJrX2RlbGl2ZXJlZAAAAAAAAwAAAAAAAAAIc3VwcGxpZXIAAAATAAAAAAAAAAhvcmRlcl9pZAAAAAYAAAAAAAAABG5vdGUAAAAQAAAAAQAAA+kAAAACAAAH0AAAAAtFc2Nyb3dFcnJvcgA=",
        "AAAAAAAAAEFIYW5kIGFsbG93bGlzdCBtYW5hZ2VtZW50IHRvIGEgbmV3IGFkbWluLiBCb3RoIHBhcnRpZXMgbXVzdCBzaWduLgAAAAAAAA50cmFuc2Zlcl9hZG1pbgAAAAAAAQAAAAAAAAAJbmV3X2FkbWluAAAAAAAAEwAAAAA=",
        "AAAAAAAAAEdDcmVhdGUgYW4gb3JkZXIgYW5kIGxvY2sgaXRzIGZ1bGwgYW1vdW50IGluIGVzY3Jvdywgd2l0aCBvbmUgc2lnbmF0dXJlLgAAAAAPY3JlYXRlX2FuZF9mdW5kAAAAAAcAAAAAAAAABWJ1eWVyAAAAAAAAEwAAAAAAAAAIc3VwcGxpZXIAAAATAAAAAAAAAAV0b2tlbgAAAAAAABMAAAAAAAAABmFtb3VudAAAAAAACwAAAAAAAAAJcmVmZXJlbmNlAAAAAAAAEAAAAAAAAAARZGVsaXZlcnlfZGVhZGxpbmUAAAAAAAAGAAAAAAAAAA1yZXZpZXdfcGVyaW9kAAAAAAAABgAAAAEAAAPpAAAABgAAB9AAAAALRXNjcm93RXJyb3IA",
        "AAAAAAAAADpTdXBwbGllciBhY2NlcHRzIHRoZSBmdW5kZWQgb3JkZXIgYW5kIHN0YXJ0cyBwcmVwYXJpbmcgaXQuAAAAAAAPbWFya19wcm9jZXNzaW5nAAAAAAIAAAAAAAAACHN1cHBsaWVyAAAAEwAAAAAAAAAIb3JkZXJfaWQAAAAGAAAAAQAAA+kAAAACAAAH0AAAAAtFc2Nyb3dFcnJvcgA=",
        "AAAAAAAAAK1QYXkgdGhlIGVzY3Jvd2VkIGFtb3VudCB0byB0aGUgc3VwcGxpZXIuIENhbGxhYmxlIGJ5IHRoZSBidXllciBvciB0aGUKc3VwcGxpZXIgb25jZSB0aGUgb3JkZXIgaXMgYENvbmZpcm1lZGAsIG9yIG9uY2UgaXQgaGFzIGJlZW4KYERlbGl2ZXJlZGAgZm9yIGF0IGxlYXN0IGl0cyByZXZpZXcgcGVyaW9kLgAAAAAAAA9yZWxlYXNlX3BheW1lbnQAAAAAAgAAAAAAAAAGY2FsbGVyAAAAAAATAAAAAAAAAAhvcmRlcl9pZAAAAAYAAAABAAAD6QAAAAIAAAfQAAAAC0VzY3Jvd0Vycm9yAA==",
        "AAAAAAAAADlCdXllciBhY2NlcHRzIHRoZSBkZWxpdmVyeSwgdW5sb2NraW5nIHJlbGVhc2Ugb2YgcGF5bWVudC4AAAAAAAAQY29uZmlybV9kZWxpdmVyeQAAAAIAAAAAAAAABWJ1eWVyAAAAAAAAEwAAAAAAAAAIb3JkZXJfaWQAAAAGAAAAAQAAA+kAAAACAAAH0AAAAAtFc2Nyb3dFcnJvcgA=",
        "AAAAAAAAAFZPcmRlcnMgd2hlcmUgYGJ1eWVyYCBpcyB0aGUgYnV5ZXIsIG9sZGVzdCBmaXJzdC4gYGxpbWl0YCBpcyBjYXBwZWQgYXQgYE1BWF9QQUdFX1NJWkVgLgAAAAAAEGdldF9idXllcl9vcmRlcnMAAAADAAAAAAAAAAVidXllcgAAAAAAABMAAAAAAAAABXN0YXJ0AAAAAAAABAAAAAAAAAAFbGltaXQAAAAAAAAEAAAAAQAAA+oAAAfQAAAABU9yZGVyAAAA",
        "AAAAAAAAAAAAAAAQZ2V0X29yZGVyX2J5X3JlZgAAAAIAAAAAAAAABWJ1eWVyAAAAAAAAEwAAAAAAAAAJcmVmZXJlbmNlAAAAAAAAEAAAAAEAAAPpAAAH0AAAAAVPcmRlcgAAAAAAB9AAAAALRXNjcm93RXJyb3IA",
        "AAAAAAAAAAAAAAARYnV5ZXJfb3JkZXJfY291bnQAAAAAAAABAAAAAAAAAAVidXllcgAAAAAAABMAAAABAAAABA==",
        "AAAAAAAAAAAAAAASaXNfc3VwcG9ydGVkX3Rva2VuAAAAAAABAAAAAAAAAAV0b2tlbgAAAAAAABMAAAABAAAAAQ==",
        "AAAAAAAAAFxPcmRlcnMgd2hlcmUgYHN1cHBsaWVyYCBpcyB0aGUgc3VwcGxpZXIsIG9sZGVzdCBmaXJzdC4gYGxpbWl0YCBpcyBjYXBwZWQgYXQgYE1BWF9QQUdFX1NJWkVgLgAAABNnZXRfc3VwcGxpZXJfb3JkZXJzAAAAAAMAAAAAAAAACHN1cHBsaWVyAAAAEwAAAAAAAAAFc3RhcnQAAAAAAAAEAAAAAAAAAAVsaW1pdAAAAAAAAAQAAAABAAAD6gAAB9AAAAAFT3JkZXIAAAA=",
        "AAAAAAAAAAAAAAAUc3VwcGxpZXJfb3JkZXJfY291bnQAAAABAAAAAAAAAAhzdXBwbGllcgAAABMAAAABAAAABA==",
        "AAAAAQAAAAAAAAAAAAAABU9yZGVyAAAAAAAAEwAAACpBZ3JlZWQgcHJpY2UgaW4gdGhlIHRva2VuJ3Mgc21hbGxlc3QgdW5pdC4AAAAAAAZhbW91bnQAAAAAAAsAAAAAAAAABWJ1eWVyAAAAAAAAEwAAAAAAAAAMY2FuY2VsbGVkX2J5AAAD6AAAABMAAAAAAAAADGNvbmZpcm1lZF9hdAAAA+gAAAAGAAAAAAAAAApjcmVhdGVkX2F0AAAAAAAGAAAAAAAAAAxkZWxpdmVyZWRfYXQAAAPoAAAABgAAAEBMZWRnZXIgdGltZXN0YW1wIChzZWNvbmRzKSBieSB3aGljaCB0aGUgc3VwcGxpZXIgc2hvdWxkIGRlbGl2ZXIuAAAAEWRlbGl2ZXJ5X2RlYWRsaW5lAAAAAAAABgAAADBTdXBwbGllcidzIGRlbGl2ZXJ5IGNvbmZpcm1hdGlvbiwgMeKAkzI1NiBieXRlcy4AAAANZGVsaXZlcnlfbm90ZQAAAAAAA+gAAAAQAAAAO0Ftb3VudCBjdXJyZW50bHkgaGVsZCBmb3IgdGhpcyBvcmRlcjogYWx3YXlzIDAgb3IgYGFtb3VudGAuAAAAAAhlc2Nyb3dlZAAAAAsAAAAAAAAACWZ1bmRlZF9hdAAAAAAAA+gAAAAGAAAAAAAAAAJpZAAAAAAABgAAADlCdXllci1zdXBwbGllZCByZWZlcmVuY2UsIHVuaXF1ZSBwZXIgYnV5ZXIsIDHigJM2NCBieXRlcy4AAAAAAAAJcmVmZXJlbmNlAAAAAAAAEAAAAGlTZWNvbmRzIHRoZSBidXllciBoYXMgdG8gY29uZmlybSBhZnRlciBgRGVsaXZlcmVkYCBiZWZvcmUgdGhlCm9yZGVyIG1heSBiZSByZWxlYXNlZCB3aXRob3V0IGNvbmZpcm1hdGlvbi4AAAAAAAANcmV2aWV3X3BlcmlvZAAAAAAAAAYAAAAyVGltZSBvZiByZWxlYXNlLCByZWZ1bmQsIG9yIHVuZnVuZGVkIGNhbmNlbGxhdGlvbi4AAAAAAApzZXR0bGVkX2F0AAAAAAPoAAAABgAAACdPcHRpb25hbCB0cmFja2luZyBudW1iZXIsIOKJpCA2NCBieXRlcy4AAAAADHNoaXBtZW50X3JlZgAAA+gAAAAQAAAAAAAAAApzaGlwcGVkX2F0AAAAAAPoAAAABgAAAAAAAAAGc3RhdHVzAAAAAAfQAAAAC09yZGVyU3RhdHVzAAAAAAAAAAAIc3VwcGxpZXIAAAATAAAAOlBheW1lbnQgYXNzZXQgKFN0ZWxsYXIgQXNzZXQgQ29udHJhY3QpLiBGaXhlZCBhdCBjcmVhdGlvbi4AAAAAAAV0b2tlbgAAAAAAABM=",
        "AAAAAQAAAAAAAAAAAAAABkNvbmZpZwAAAAAABAAAAAAAAAAFYWRtaW4AAAAAAAATAAAAAAAAAAptYXhfcmV2aWV3AAAAAAAGAAAAAAAAAAptaW5fcmV2aWV3AAAAAAAGAAAAAAAAAAZ0b2tlbnMAAAAAA+oAAAAT",
        "AAAAAgAAAEtMaWZlY3ljbGUgb2YgYW4gb3JkZXIuIGBSZWxlYXNlZGAsIGBDYW5jZWxsZWRgIGFuZCBgUmVmdW5kZWRgIGFyZSB0ZXJtaW5hbC4AAAAAAAAAAAtPcmRlclN0YXR1cwAAAAAJAAAAAAAAAB5PcmRlciBleGlzdHMsIG5vIGZ1bmRzIGxvY2tlZC4AAAAAAAdDcmVhdGVkAAAAAAAAAAAdRnVsbCBhbW91bnQgbG9ja2VkIGluIGVzY3Jvdy4AAAAAAAAGRnVuZGVkAAAAAAAAAAAAJFN1cHBsaWVyIGFjY2VwdGVkIC8gcHJlcGFyaW5nIGdvb2RzLgAAAApQcm9jZXNzaW5nAAAAAAAAAAAAGlN1cHBsaWVyIGRpc3BhdGNoZWQgZ29vZHMuAAAAAAAHU2hpcHBlZAAAAAAAAAAAMFN1cHBsaWVyIHN1Ym1pdHRlZCBhIGRlbGl2ZXJ5IGNvbmZpcm1hdGlvbiBub3RlLgAAAAlEZWxpdmVyZWQAAAAAAAAAAAAALkJ1eWVyIGNvbmZpcm1lZCBkZWxpdmVyeTsgcmVsZWFzZSBpcyB1bmxvY2tlZC4AAAAAAAlDb25maXJtZWQAAAAAAAAAAAAAJVRFUk1JTkFMOiBmdW5kcyBwYWlkIHRvIHRoZSBzdXBwbGllci4AAAAAAAAIUmVsZWFzZWQAAAAAAAAANlRFUk1JTkFMOiBjYW5jZWxsZWQgYmVmb3JlIGZ1bmRpbmc7IG5vdGhpbmcgdG8gcmV0dXJuLgAAAAAACUNhbmNlbGxlZAAAAAAAAAAAAABFVEVSTUlOQUw6IGNhbmNlbGxlZCBhZnRlciBmdW5kaW5nOyBmdWxsIGFtb3VudCByZXR1cm5lZCB0byB0aGUgYnV5ZXIuAAAAAAAACFJlZnVuZGVk",
        "AAAABAAAAI5FdmVyeSB3YXkgYW4gZXNjcm93IGNhbGwgY2FuIGJlIHJlamVjdGVkLiBDb2RlcyBhcmUgc3RhYmxlOiB0aGUgZEFwcCBtYXBzCnRoZW0gdG8gdXNlci1mYWNpbmcgbWVzc2FnZXMsIHNvIG5ldmVyIHJlbnVtYmVyIGFuIGV4aXN0aW5nIHZhcmlhbnQuAAAAAAAAAAAAC0VzY3Jvd0Vycm9yAAAAAA8AAAAwQ2FsbGVyIGlzIG5vdCBhIHBlcm1pdHRlZCBwYXJ0eSBmb3IgdGhpcyBhY3Rpb24uAAAADFVuYXV0aG9yaXplZAAAAAEAAAAAAAAADU9yZGVyTm90Rm91bmQAAAAAAAACAAAASUFjdGlvbiBub3QgYWxsb3dlZCBmcm9tIHRoZSBvcmRlcidzIGN1cnJlbnQgc3RhdHVzIChhbHNvIGNvdmVycyByZXBlYXRzKS4AAAAAAAAMSW52YWxpZFN0YXRlAAAAAwAAAAAAAAANSW52YWxpZEFtb3VudAAAAAAAAAQAAAAAAAAAEFVuc3VwcG9ydGVkVG9rZW4AAAAFAAAAAAAAABJEdXBsaWNhdGVSZWZlcmVuY2UAAAAAAAYAAAAAAAAAEEludmFsaWRSZWZlcmVuY2UAAAAHAAAAAAAAAA9JbnZhbGlkRGVhZGxpbmUAAAAACAAAAAAAAAATSW52YWxpZFJldmlld1BlcmlvZAAAAAAJAAAAAAAAAAlTYW1lUGFydHkAAAAAAAAKAAAAM0J1eWVyJ3MgdG9rZW4gYmFsYW5jZSBjYW4ndCBjb3ZlciB0aGUgb3JkZXIgYW1vdW50LgAAAAATSW5zdWZmaWNpZW50QmFsYW5jZQAAAAALAAAATkVzY3Jvd2VkIGFtb3VudCBkb2Vzbid0IG1hdGNoIHRoZSBvcmRlciBhdCBzZXR0bGVtZW50IChzaG91bGQgYmUgdW5yZWFjaGFibGUpLgAAAAAAEkluc3VmZmljaWVudEVzY3JvdwAAAAAADAAAAEhCdXllciB0cmllZCB0byBjYW5jZWwgYW4gaW4tcHJvZ3Jlc3Mgb3JkZXIgYmVmb3JlIHRoZSBkZWxpdmVyeSBkZWFkbGluZS4AAAARRGVhZGxpbmVOb3RQYXNzZWQAAAAAAAANAAAAQVRpbWVvdXQgcmVsZWFzZSBhdHRlbXB0ZWQgYmVmb3JlIHRoZSBidXllcidzIHJldmlldyBwZXJpb2QgZW5kZWQuAAAAAAAAElJldmlld1BlcmlvZEFjdGl2ZQAAAAAADgAAADVFbXB0eSBvciB0b28tbG9uZyBkZWxpdmVyeSBub3RlIC8gc2hpcG1lbnQgcmVmZXJlbmNlLgAAAAAAAAtJbnZhbGlkTm90ZQAAAAAP",
        "AAAABQAAAAAAAAAAAAAAClRva2VuQWRkZWQAAAAAAAEAAAALdG9rZW5fYWRkZWQAAAAAAQAAAAAAAAAFdG9rZW4AAAAAAAATAAAAAQAAAAI=",
        "AAAABQAAAAAAAAAAAAAAC09yZGVyRnVuZGVkAAAAAAEAAAAMb3JkZXJfZnVuZGVkAAAABAAAAAAAAAAIb3JkZXJfaWQAAAAGAAAAAQAAAAAAAAAFYnV5ZXIAAAAAAAATAAAAAAAAAAAAAAAFdG9rZW4AAAAAAAATAAAAAAAAAAAAAAAGYW1vdW50AAAAAAALAAAAAAAAAAI=",
        "AAAABQAAAAAAAAAAAAAADEFkbWluQ2hhbmdlZAAAAAEAAAANYWRtaW5fY2hhbmdlZAAAAAAAAAIAAAAAAAAACW9sZF9hZG1pbgAAAAAAABMAAAAAAAAAAAAAAAluZXdfYWRtaW4AAAAAAAATAAAAAAAAAAI=",
        "AAAABQAAAAAAAAAAAAAADE9yZGVyQ3JlYXRlZAAAAAEAAAANb3JkZXJfY3JlYXRlZAAAAAAAAAgAAAAAAAAACG9yZGVyX2lkAAAABgAAAAEAAAAAAAAABWJ1eWVyAAAAAAAAEwAAAAEAAAAAAAAACHN1cHBsaWVyAAAAEwAAAAEAAAAAAAAABXRva2VuAAAAAAAAEwAAAAAAAAAAAAAABmFtb3VudAAAAAAACwAAAAAAAAAAAAAACXJlZmVyZW5jZQAAAAAAABAAAAAAAAAAAAAAABFkZWxpdmVyeV9kZWFkbGluZQAAAAAAAAYAAAAAAAAAAAAAAA1yZXZpZXdfcGVyaW9kAAAAAAAABgAAAAAAAAAC",
        "AAAABQAAAAAAAAAAAAAADFRva2VuUmVtb3ZlZAAAAAEAAAANdG9rZW5fcmVtb3ZlZAAAAAAAAAEAAAAAAAAABXRva2VuAAAAAAAAEwAAAAEAAAAC",
        "AAAABQAAAE5FbWl0dGVkIGluIHRoZSBzYW1lIHRyYW5zYWN0aW9uIGFzIGBPcmRlckNhbmNlbGxlZGAgd2hlbiB0aGUgb3JkZXIgd2FzIGZ1bmRlZC4AAAAAAAAAAAANT3JkZXJSZWZ1bmRlZAAAAAAAAAEAAAAOb3JkZXJfcmVmdW5kZWQAAAAAAAQAAAAAAAAACG9yZGVyX2lkAAAABgAAAAEAAAAAAAAABWJ1eWVyAAAAAAAAEwAAAAAAAAAAAAAABXRva2VuAAAAAAAAEwAAAAAAAAAAAAAABmFtb3VudAAAAAAACwAAAAAAAAAC",
        "AAAABQAAADxTdXBwbGllciBmdWxmaWxtZW50IHVwZGF0ZXM6IFByb2Nlc3NpbmcsIFNoaXBwZWQsIERlbGl2ZXJlZC4AAAAAAAAADVN0YXR1c1VwZGF0ZWQAAAAAAAABAAAADnN0YXR1c191cGRhdGVkAAAAAAAEAAAAAAAAAAhvcmRlcl9pZAAAAAYAAAABAAAAAAAAAAhzdXBwbGllcgAAABMAAAAAAAAAAAAAAAZzdGF0dXMAAAAAB9AAAAALT3JkZXJTdGF0dXMAAAAAAAAAADpTaGlwbWVudCByZWZlcmVuY2UgKFNoaXBwZWQpIG9yIGRlbGl2ZXJ5IG5vdGUgKERlbGl2ZXJlZCkuAAAAAAAGZGV0YWlsAAAAAAPoAAAAEAAAAAAAAAAC",
        "AAAABQAAAAAAAAAAAAAADk9yZGVyQ2FuY2VsbGVkAAAAAAABAAAAD29yZGVyX2NhbmNlbGxlZAAAAAAEAAAAAAAAAAhvcmRlcl9pZAAAAAYAAAABAAAAAAAAAAxjYW5jZWxsZWRfYnkAAAATAAAAAAAAAAAAAAAGcmVhc29uAAAAAAARAAAAAAAAAAAAAAAKd2FzX2Z1bmRlZAAAAAAAAQAAAAAAAAAC",
        "AAAABQAAAAAAAAAAAAAAD1BheW1lbnRSZWxlYXNlZAAAAAABAAAAEHBheW1lbnRfcmVsZWFzZWQAAAAGAAAAAAAAAAhvcmRlcl9pZAAAAAYAAAABAAAAAAAAAAhzdXBwbGllcgAAABMAAAAAAAAAAAAAAAV0b2tlbgAAAAAAABMAAAAAAAAAAAAAAAZhbW91bnQAAAAAAAsAAAAAAAAAAAAAAAtyZWxlYXNlZF9ieQAAAAATAAAAAAAAAD1UcnVlIHdoZW4gcmVsZWFzZWQgYmVjYXVzZSB0aGUgYnV5ZXIncyByZXZpZXcgcGVyaW9kIHJhbiBvdXQuAAAAAAAAC3ZpYV90aW1lb3V0AAAAAAEAAAAAAAAAAg==",
        "AAAABQAAAAAAAAAAAAAAEURlbGl2ZXJ5Q29uZmlybWVkAAAAAAAAAQAAABJkZWxpdmVyeV9jb25maXJtZWQAAAAAAAIAAAAAAAAACG9yZGVyX2lkAAAABgAAAAEAAAAAAAAABWJ1eWVyAAAAAAAAEwAAAAAAAAAC" ]),
      options
    )
  }
  public readonly fromJSON = {
    add_token: this.txFromJSON<null>,
        get_order: this.txFromJSON<Result<Order>>,
        fund_order: this.txFromJSON<Result<void>>,
        get_config: this.txFromJSON<Config>,
        order_count: this.txFromJSON<u64>,
        cancel_order: this.txFromJSON<Result<void>>,
        create_order: this.txFromJSON<Result<u64>>,
        mark_shipped: this.txFromJSON<Result<void>>,
        remove_token: this.txFromJSON<null>,
        total_locked: this.txFromJSON<i128>,
        mark_delivered: this.txFromJSON<Result<void>>,
        transfer_admin: this.txFromJSON<null>,
        create_and_fund: this.txFromJSON<Result<u64>>,
        mark_processing: this.txFromJSON<Result<void>>,
        release_payment: this.txFromJSON<Result<void>>,
        confirm_delivery: this.txFromJSON<Result<void>>,
        get_buyer_orders: this.txFromJSON<Array<Order>>,
        get_order_by_ref: this.txFromJSON<Result<Order>>,
        buyer_order_count: this.txFromJSON<u32>,
        is_supported_token: this.txFromJSON<boolean>,
        get_supplier_orders: this.txFromJSON<Array<Order>>,
        supplier_order_count: this.txFromJSON<u32>
  }
}