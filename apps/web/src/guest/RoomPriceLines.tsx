import { fmtRange } from '@atelevi/domain/dates'
import type { QuoteOk, RoomSelection } from '@atelevi/domain/types'
import { peso } from '../ui'
import { groupRoom } from '../lib/quotation'
import { extraText, nightsText, t } from '../i18n'

/** The room by room price lines of a quote: each room and its nightly rates, kids, the offer taken off, and the charges. Used by the review page and by the selection card, so both add up the same way. */
export function RoomPriceLines({ quote: q, selection, roomName }: { quote: QuoteOk; selection: RoomSelection[]; roomName: (id: string) => string }) {
  return (
    <>
            {selection.map((r, i) => {
        const g = groupRoom(q, r.roomId, r.slot != null ? i : undefined)
        return (
          <div key={`${r.roomId}-${r.from ?? ''}-${i}`}>
            <div className="price-line"><span>{roomName(r.roomId)}{r.slot != null ? ` · ${fmtRange(r.from!, r.to!)}` : ''}<small>{g.segs.map((x) => `${peso(x.amount)} × ${nightsText(x.n)}${x.season ? ` (${x.season})` : ''}`).join(', ')}</small>{g.extra > 0 && <small>{t('Includes {extra}', { extra: extraText(g.extra) })}</small>}</span><strong>{peso(g.roomTotal)}</strong></div>
            {r.kids && r.kids.length > 0 && <div className="price-line"><span>{t('Kids in {name}', { name: roomName(r.roomId) })}<small>{t('Age')} {r.kids.join(', ')}{g.kidTotal === 0 ? `: ${t('stay free')}` : ''}</small></span><strong>{g.kidTotal ? peso(g.kidTotal) : t('Free')}</strong></div>}
          </div>
        )
      })}
      {q.discount > 0 && <div className="price-line discount"><span>{q.promoName}<small>{t('Best single offer applied')}</small></span><strong>−{peso(q.discount)}</strong></div>}
      {q.charges.map((c) => <div className="price-line" key={c.id}><span>{c.name}{c.mode === 'included' && <small>{t('Already included in the price')}</small>}</span><strong>{c.mode === 'added' ? `+${peso(c.amount)}` : peso(c.amount)}</strong></div>)}
    </>
  )
}
