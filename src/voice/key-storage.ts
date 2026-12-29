import { sealedRecord, vaultName } from './key-vault.ts'

// Missing or denied storage never makes temporary use depend on a cookie grant.
export const readVault = (): string | null | undefined => {
  try {
    return localStorage.getItem(vaultName)
  } catch {
    return undefined
  }
}

export function storeVault(record: string) {
  if (!sealedRecord(record) || readVault() !== null) throw Error('storage')
  localStorage.setItem(vaultName, record)
  if (readVault() !== record) throw Error('storage')
}
export function forgetVault(expected: string) {
  if (readVault() !== expected) throw Error('storage')
  localStorage.removeItem(vaultName)
  if (readVault() !== null) throw Error('storage')
}
