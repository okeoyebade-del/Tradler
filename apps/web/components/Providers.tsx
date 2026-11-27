"use client";

import { MotionConfig } from "motion/react";
import { WalletProvider } from "@/lib/wallet";
import { TxProvider } from "@/lib/tx";
import { ConnectSheet } from "./ConnectSheet";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <WalletProvider>
        <TxProvider>
          {children}
          <ConnectSheet />
        </TxProvider>
      </WalletProvider>
    </MotionConfig>
  );
}
