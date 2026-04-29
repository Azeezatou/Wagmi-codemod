import { useBalance, useReadContract } from 'wagmi'

const abi = []

export function QueryParamsExample() {
  const balance = useBalance({ address: '0x1', query: { enabled: false, staleTime: 5_000 } })

  const read = useReadContract({ address: '0x2', abi, functionName: 'balanceOf', query: { retry: 2, select: (value) => value } })

  const alreadyMigrated = useBalance({
    address: '0x3',
    query: {
      enabled: true,
    },
  })

  return <div>{balance.data?.formatted ?? read.data ?? alreadyMigrated.data?.formatted}</div>
}
