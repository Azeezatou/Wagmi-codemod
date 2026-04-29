import React from 'react'
import { useReadContract, useReadContracts, useWaitForTransactionReceipt, useSwitchChain, useEstimateFeesPerGas, useWatchContractEvent as useEvent, usePrepareContractWrite, useContractWrite, useChainId, useNetwork } from 'wagmi'

export function HooksExample() {
  const { data: profile } = useReadContract({ address: '0x1', abi: [], functionName: 'balanceOf', args: ['0x2'] })
  const reads = useReadContracts({ contracts: [] })
  const wait = useWaitForTransactionReceipt({ hash: '0x123' })
  const switchNetwork = useSwitchChain()
  const feeData = useEstimateFeesPerGas()
  useEvent({ address: '0x1', abi: [], eventName: 'Transfer', listener() {} })
  const { config } = /* TODO: wagmi-v2-migration — migrate usePrepareContractWrite() together with useContractWrite() to useSimulateContract() + useWriteContract() See ai-instructions.md section 1 for manual steps. */ usePrepareContractWrite({ address: '0x1', abi: [], functionName: 'mint' })
  const write = useContractWrite(config)
  const chain = useChainId()
  const { chain: currentChain, chains } = /* TODO: wagmi-v2-migration — split useNetwork() into useChainId() and useChains() manually See ai-instructions.md section 3 for manual steps. */ useNetwork()

  return (
    <button onClick={() => switchNetwork.switchNetwork?.(10)}>
      {String(profile ?? reads.data ?? wait.isLoading ?? feeData.data ?? write.write ?? chain?.id ?? currentChain?.id ?? chains.length)}
    </button>
  )
}
