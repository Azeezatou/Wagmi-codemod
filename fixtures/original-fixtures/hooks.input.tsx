import React from 'react'
import {
  useContractRead,
  useContractReads,
  useWaitForTransaction,
  useSwitchNetwork,
  useFeeData,
  useContractEvent as useEvent,
  usePrepareContractWrite,
  useContractWrite,
  useNetwork,
} from 'wagmi'

export function HooksExample() {
  const { data: profile } = useContractRead({ address: '0x1', abi: [], functionName: 'balanceOf', args: ['0x2'] })
  const reads = useContractReads({ contracts: [] })
  const wait = useWaitForTransaction({ hash: '0x123' })
  const switchNetwork = useSwitchNetwork()
  const feeData = useFeeData()
  useEvent({ address: '0x1', abi: [], eventName: 'Transfer', listener() {} })
  const { config } = usePrepareContractWrite({ address: '0x1', abi: [], functionName: 'mint' })
  const write = useContractWrite(config)
  const { chain } = useNetwork()
  const { chain: currentChain, chains } = useNetwork()

  return (
    <button onClick={() => switchNetwork.switchNetwork?.(10)}>
      {String(profile ?? reads.data ?? wait.isLoading ?? feeData.data ?? write.write ?? chain?.id ?? currentChain?.id ?? chains.length)}
    </button>
  )
}
