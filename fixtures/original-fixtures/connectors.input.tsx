import { InjectedConnector } from 'wagmi/connectors/injected'
import { CoinbaseWalletConnector } from 'wagmi/connectors/coinbaseWallet'
import { SafeConnector } from 'wagmi/connectors/safe'
import { MetaMaskConnector } from 'wagmi/connectors/metaMask'
import { WalletConnectConnector } from 'wagmi/connectors/walletConnect'
import { injected as existingInjected } from 'wagmi/connectors'

const chains = [1, 10]
const walletConnectOptions = { projectId: 'abc123' }

export const connectors = [
  new InjectedConnector({ chains }),
  new CoinbaseWalletConnector({ chains, options: { appName: 'My App' } }),
  new SafeConnector({ chains, options: {} }),
  new MetaMaskConnector({ chains }),
  new WalletConnectConnector({ chains, options: walletConnectOptions, qrcode: true }),
  existingInjected(),
]
