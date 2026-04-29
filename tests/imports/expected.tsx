import React from 'react'
import { WagmiProvider, useContractRead as useRead, useAccount } from 'wagmi'
import { mainnet, optimism } from 'viem/chains'
import { InjectedConnector } from 'wagmi/connectors'
import { walletConnect } from 'wagmi/connectors'
import { mainnet as viemMainnet } from 'viem/chains'

export function ImportsExample() {
  return (
    <WagmiConfig config={{} as any}>
      <div>{useAccount().address ?? useRead({} as any).data ?? mainnet.id + optimism.id + viemMainnet.id}</div>
      <span>{String(InjectedConnector && walletConnect)}</span>
    </WagmiConfig>
  )
}
