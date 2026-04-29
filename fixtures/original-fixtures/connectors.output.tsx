import { injected } from 'wagmi/connectors'
import { coinbaseWallet } from 'wagmi/connectors'
import { safe } from 'wagmi/connectors'
import { injected as MetaMaskConnector } from 'wagmi/connectors'
import { WalletConnectConnector } from 'wagmi/connectors'
import { injected as existingInjected } from 'wagmi/connectors'

const chains = [1, 10]
const walletConnectOptions = { projectId: 'abc123' }

export const connectors = [
  injected(),
  coinbaseWallet({ appName: 'My App' }),
  safe(),
  MetaMaskConnector({ target: 'metaMask' }),
  /* TODO: wagmi-v2-migration — review custom WalletConnectConnector options and migrate this connector manually See ai-instructions.md section 5 for manual steps. */ new WalletConnectConnector({ chains, options: walletConnectOptions, qrcode: true }),
  existingInjected(),
]
