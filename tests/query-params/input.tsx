import { useBalance, useReadContract } from 'wagmi'

const abi = []

export function QueryParamsExample() {
  const balance = useBalance({
    address: '0x1',
    enabled: false,
    staleTime: 5_000,
  })

  const read = useReadContract({
    address: '0x2',
    abi,
    functionName: 'balanceOf',
    query: { select: (value) => value },
    retry: 2,
  })

  const alreadyMigrated = useBalance({
    address: '0x3',
    query: {
      enabled: true,
    },
  })

  return <div>{balance.data?.formatted ?? read.data ?? alreadyMigrated.data?.formatted}</div>
}
