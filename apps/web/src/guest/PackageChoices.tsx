import { Check, Sparkles } from 'lucide-react'
import { choicesOf, type Bundle } from '@atelevi/domain/bundles'
import { patchSearch, search, services } from '../state'
import { Photo } from '../ui'
import { KIND_ICON } from './Extras'
import { t } from '../i18n'

/** Whether the guest has chosen in every "choose one" of the package. */
export const choicesDone = (b: Bundle, chosen: Record<string, string>): boolean => choicesOf(b).every((c) => c.options.some((o) => chosen[c.id] === `${o.serviceId}/${o.optionId}`))

/** "Choose 1 free activity": one card for each option, the guest taps one. No prices are shown: what it costs is already worked out in the package. */
export function PackageChoices({ bundle }: { bundle: Bundle }) {
  const cat = services.use(), s = search.use(), list = choicesOf(bundle)
  if (!list.length) return null
  return (
    <div className="package-choices">
      {list.map((c) => {
        const opts = c.options.flatMap((o) => { const sv = cat.services.find((x) => x.id === o.serviceId), v = sv?.options.find((x) => x.id === o.optionId); return sv && v && sv.visible ? [{ key: `${o.serviceId}/${o.optionId}`, sv, v }] : [] })
        const chosen = s.bundleChoices[c.id]
        return (
          <fieldset className="package-choice" key={c.id}>
            <legend><Sparkles size={16} aria-hidden /> {t(c.label)}</legend>
            <div className="package-choice__grid" role="radiogroup" aria-label={t(c.label)}>
              {opts.map(({ key, sv, v }) => {
                const Icon = KIND_ICON[sv.kind], on = chosen === key
                return (
                  <button type="button" role="radio" aria-checked={on} key={key} className={`package-choice__opt${on ? ' is-on' : ''}`} onClick={() => patchSearch({ bundleChoices: { ...s.bundleChoices, [c.id]: key } })}>
                    <span className="package-choice__pic">{sv.photo ? <Photo src={sv.photo} alt="" focus={sv.photoFocus} /> : <Icon size={22} aria-hidden />}</span>
                    <span className="package-choice__text"><b>{t(v.name)}</b>{sv.name !== v.name && <small>{t(sv.name)}</small>}</span>
                    {on && <Check size={18} className="package-choice__tick" aria-hidden />}
                  </button>
                )
              })}
            </div>
            {!chosen && <small className="package-choice__need">{t('Choose one to continue.')}</small>}
          </fieldset>
        )
      })}
    </div>
  )
}
