/**
 * Network + contract config. Values come from deployments/testnet.json
 * (written by scripts/deploy.sh). Override with NEXT_PUBLIC_* env vars
 * after a redeploy.
 */
export const NETWORK_PASSPHRASE =
  process.env.NEXT_PUBLIC_NETWORK_PASSPHRASE ?? "Test SDF Network ; September 2015";
export const RPC_URL = process.env.NEXT_PUBLIC_RPC_URL ?? "https://soroban-testnet.stellar.org";
export const HORIZON_URL = process.env.NEXT_PUBLIC_HORIZON_URL ?? "https://horizon-testnet.stellar.org";
export const ESCROW_CONTRACT_ID =
  process.env.NEXT_PUBLIC_ESCROW_ID ?? "CACYMFHPJ2B5FHKOYCQ2S3U4LMLAV74JSBVYLU32P6EESK3MXVSEQS76";
export const EXPLORER = "https://stellar.expert/explorer/testnet";

export type AssetCode = "TUSDC" | "XLM";

export const ASSETS: Record<AssetCode, { code: AssetCode; contractId: string; issuer: string | null; decimals: number }> = {
  TUSDC: {
    code: "TUSDC",
    contractId: process.env.NEXT_PUBLIC_TUSDC_SAC ?? "CB3W6NO66XZCKCHL2AJ4FQ7S55CSSUVHZSLDI6RZKYSQ3AXFMX2EDJDG",
    issuer: process.env.NEXT_PUBLIC_TUSDC_ISSUER ?? "GCHLVYX36OPYXM4DEKNORKRZGYOKAI4UIO3HJXYMFL3BPW562KGKRSII",
    decimals: 7,
  },
  XLM: {
    code: "XLM",
    contractId: process.env.NEXT_PUBLIC_XLM_SAC ?? "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
    issuer: null,
    decimals: 7,
  },
};

export function assetByContract(contractId: string): (typeof ASSETS)[AssetCode] | undefined {
  return Object.values(ASSETS).find((a) => a.contractId === contractId);
}

export const REVIEW_PRESETS = [
  { label: "24 hours", seconds: 24 * 3600 },
  { label: "72 hours", seconds: 72 * 3600 },
  { label: "5 minutes", seconds: 5 * 60 },
] as const;
