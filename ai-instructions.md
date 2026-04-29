# wagmi v1 to v2 manual follow-up

This codemod is intentionally conservative. Any `TODO: wagmi-v2-migration` comment means the automatic pass found a pattern that was not safe to rewrite without risking a false positive.

## 1. usePrepareContractWrite + useContractWrite -> useSimulateContract + useWriteContract

Use this when you previously prepared a config object and then passed that config into `useContractWrite`.

Before:

```tsx
const { config } = usePrepareContractWrite({
  address,
  abi,
  functionName: 'mint',
  args,
})

const { write } = useContractWrite(config)

return <button onClick={() => write?.()}>Mint</button>
```

After:

```tsx
const { data } = useSimulateContract({
  address,
  abi,
  functionName: 'mint',
  args,
})

const { writeContract } = useWriteContract()

return <button onClick={() => data?.request && writeContract(data.request)}>Mint</button>
```

Gotchas:
- `data.request` replaces the old prepared `config` object.
- `useWriteContract()` no longer receives the config during hook setup.
- `writeContract()` now receives the request or arguments directly at call time.

## 2. Mutation hook argument restructuring

In wagmi v2, several mutation hooks take their arguments in the mutation function instead of the hook initializer. This affects hooks like `useSignMessage`, `useSendTransaction`, and `useWriteContract`.

Before:

```tsx
const { signMessage } = useSignMessage({
  message: 'Hello from wagmi v1',
})

return <button onClick={() => signMessage?.()}>Sign</button>
```

After:

```tsx
const { signMessage } = useSignMessage()

return <button onClick={() => signMessage({ message: 'Hello from wagmi v1' })}>Sign</button>
```

Gotchas:
- Move per-call data into the mutation function invocation.
- If the old hook setup mixed static and dynamic values, decide which ones should stay in component state and which should move to the click handler.

## 3. useNetwork with both chain and chains destructured

When a component uses both `chain` and `chains`, split the logic into two hooks.

Before:

```tsx
const { chain, chains } = useNetwork()
```

After:

```tsx
const chainId = useChainId()
const chains = useChains()
```

Gotchas:
- `useChainId()` returns a numeric chain id, not the old `chain` object.
- If you still need the full chain object, look it up from your configured chains list with the returned chain id.
- `useChains()` returns the configured chains list directly.

## 4. configureChains with custom providers (Alchemy, Infura, etc.)

If your v1 config used `configureChains()` with custom providers, replace that setup manually with viem transports.

Before:

```tsx
const { chains, publicClient, webSocketPublicClient } = configureChains(
  [mainnet],
  [
    alchemyProvider({ apiKey: process.env.NEXT_PUBLIC_ALCHEMY_ID! }),
    publicProvider(),
  ],
)
```

After:

```tsx
const config = createConfig({
  chains: [mainnet],
  transports: {
    [mainnet.id]: http(process.env.NEXT_PUBLIC_MAINNET_RPC_URL),
  },
})
```

Gotchas:
- Move provider-specific configuration to explicit RPC URLs or transport factories.
- If you previously relied on provider fallback ordering, recreate that behavior intentionally in your transport setup.

## 5. Custom connector options that could not be mapped automatically

The codemod only rewrites connector constructors when it can confidently map the old constructor input to the new function call. Any TODO left near a connector means the old options were custom or structurally unclear.

Before:

```tsx
const connector = new WalletConnectConnector({
  chains,
  options: walletConnectOptions,
  qrcode: true,
})
```

After:

```tsx
const connector = walletConnect({
  projectId: 'your-project-id',
})
```

Gotchas:
- Remove `chains`; chains now belong in global config.
- Flatten old `options` into the direct function-call argument when the new connector expects that shape.
- Re-check any custom keys such as QR code flags, storage adapters, or app metadata against the wagmi v2 connector API.
