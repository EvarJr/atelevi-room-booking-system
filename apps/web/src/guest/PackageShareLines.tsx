import type { PackageShare } from '../state'
import { peso } from '../ui'
import { t } from '../i18n'

/** Children with the same charge are listed together. */
function kidGroups(share: PackageShare): { amount: number; ages: number[] }[] {
  const by = new Map<number, number[]>()
  for (const k of share.kids) by.set(k.amount, [...(by.get(k.amount) ?? []), k.age])
  return [...by].map(([amount, ages]) => ({ amount, ages })).sort((a, b) => a.amount - b.amount)
}

/** The per-person rate on one line: what each adult pays, and what children pay (or that they are free). */
export function PerHead({ share }: { share: PackageShare }) {
  const kids = kidGroups(share)
  return (
    <span className="package-perhead">
      <b>{peso(share.adults.each)}</b> {share.adults.count > 1 ? t('per adult') : t('for 1 adult')}
      {kids.map((k) => <span key={`${k.amount}-${k.ages.join()}`}> · {k.ages.length === 1 ? t('child') : t('children')} {k.amount ? peso(k.amount) : t('free')}</span>)}
    </span>
  )
}

/** A package in the price breakdown: the price per adult and per child, and the saving. The rooms and services inside it are not priced one by one. */
export function PackageShareLines({ name, share, saving, percent }: { name?: string; share: PackageShare; saving: number; percent: number }) {
  return (
    <>
      <div className="price-line"><span>{name}<small>{t('Package price per person')}</small></span><strong /></div>
      <div className="price-line"><span>{share.adults.count === 1 ? t('1 adult') : t('{n} adults', { n: share.adults.count })}<small>{peso(share.adults.each)} {t('per adult')}</small></span><strong>{peso(share.adults.amount)}</strong></div>
      {kidGroups(share).map((k) => (
        <div className="price-line" key={`${k.amount}-${k.ages.join()}`}>
          <span>{k.ages.length === 1 ? t('1 child') : t('{n} children', { n: k.ages.length })}<small>{t('Age')} {k.ages.join(', ')}{k.amount === 0 ? `: ${t('included in the package')}` : k.ages.length > 1 ? `: ${peso(k.amount / k.ages.length)} ${t('per child')}` : ''}</small></span>
          <strong>{k.amount ? peso(k.amount) : t('Free')}</strong>
        </div>
      ))}
      {saving > 0 && <div className="price-line discount"><span>{t('Package saving included')}<small>{t('You save {amount} ({percent}%)', { amount: peso(saving), percent })}</small></span><strong>−{peso(saving)}</strong></div>}
    </>
  )
}
