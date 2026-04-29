import React from 'react'
import { WagmiConfig, configureChains, createClient } from 'wagmi'
import { mainnet, polygon } from 'viem/chains'
import { publicProvider } from 'wagmi/providers/public'
import { alchemyProvider } from 'wagmi/providers/alchemy'

const { chains, provider, webSocketPublicClient } = configureChains(
  [mainnet, polygon],
  [publicProvider(), alchemyProvider({ apiKey: 'demo' })],
)

const connectors = []

export const client = createClient({
  autoConnect: true,
  provider,
  webSocketPublicClient,
  connectors,
})

export function Providers({ children }: { children: React.ReactNode }) {
  return <WagmiConfig config={client}>{children}</WagmiConfig>
}
