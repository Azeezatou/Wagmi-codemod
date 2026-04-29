import React from 'react'
import { WagmiProvider, createConfig, http } from 'wagmi'
import { mainnet, polygon } from 'viem/chains'
import { publicProvider } from 'wagmi/providers/public'
import { alchemyProvider } from 'wagmi/providers/alchemy'


const connectors = []

export const client = createConfig({
  chains: [mainnet, polygon],
  transports: { [mainnet.id]: http(), [polygon.id]: http() },
  autoConnect: true,
  connectors
})

export function Providers({ children }: { children: React.ReactNode }) {
  return <WagmiProvider config={client}>{children}</WagmiProvider>
}
