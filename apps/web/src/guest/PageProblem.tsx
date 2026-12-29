import { Button } from '../ui'
import { t } from '../i18n'

/** What a guest sees if a page breaks, instead of a blank screen: how to carry on. A reload is what fixes a page that came from an older version of the site. */
export function PageProblem({ retry }: { retry: () => void }) {
  return (
    <main className="sent-page"><div className="sent-card" role="alert">
      <h1>{t('This page did not open')}</h1>
      <p>{t('Something went wrong on our side. Reload the page to carry on. If you already sent your inquiry, it was saved. You can also message us on Messenger.')}</p>
      <Button onClick={() => location.reload()}>{t('Reload the page')}</Button>
      <button className="text-button" onClick={retry}>{t('Try again')}</button>
    </div></main>
  )
}
