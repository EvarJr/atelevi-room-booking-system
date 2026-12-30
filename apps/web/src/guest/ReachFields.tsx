import { t } from '../i18n'
import { patchSearch, reach, reachTried, contactProblem, search } from '../state'

/** "How can we reach you?" A mobile number or a Messenger name, so the team can follow up even if the guest never sends the message in the chat. */
export function ReachFields() {
  const s = search.use(), need = reach.use().required, tried = reachTried.use()
  const problem = contactProblem(s)
  const missing = need && tried && problem.reach
  return (
    <section className="panel reach-form" id="reach" data-tour="reach">
      <h2>{t('How can we reach you?')}</h2>
      <p className="muted-note">{need ? t('Please give a mobile number or your Messenger name. If your message does not reach us, we can still contact you. Only our team sees it.') : t('Optional. If your message does not reach us, we can still contact you. Only our team sees it.')}</p>
      <div className="bf-grid">
        <label className="input-label">{t('Messenger name')}<input name="messenger" value={s.contactMessenger ?? ''} onChange={(e) => patchSearch({ contactMessenger: e.target.value.slice(0, 80) })} placeholder={t('Your name on Facebook Messenger')} aria-invalid={Boolean(missing)} /></label>
        <label className="input-label">{t('CP# (mobile number)')}<input name="phone" type="tel" inputMode="tel" value={s.contactPhone} onChange={(e) => patchSearch({ contactPhone: e.target.value.slice(0, 30) })} placeholder="0917 123 4567" autoComplete="tel" aria-invalid={Boolean(problem.phone || missing)} />{problem.phone && <small className="field-error">{problem.phone}</small>}</label>
      </div>
      {missing && <small className="field-error" role="alert">{problem.reach}</small>}
    </section>
  )
}
