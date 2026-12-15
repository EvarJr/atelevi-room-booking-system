import { useEffect, useState } from 'react'
import { ExternalLink, Quote } from 'lucide-react'
import { monthText } from '@atelevi/domain/reviews'
import { getReviews } from '../lib/api'
import { app } from '../state'
import { t } from '../i18n'

/** What past guests said, copied from the hotel's Facebook page. Never shows a guest's name. Shows nothing until there is a review. */
export function ReviewsSection() {
  const [list, setList] = useState<{ text: string; label: string; month: string }[]>([])
  const page = app.use().hotel.messengerPage
  useEffect(() => { getReviews().then(setList).catch(() => setList([])) }, [])
  if (list.length === 0) return null
  return (
    <section className="band band--white reviews"><div className="section container">
      <div className="section-heading"><div><span className="eyebrow">{t('Guest reviews')}</span><h2>{t('What our guests say')}</h2></div>
        {page && <a className="reviews__all" href={`https://www.facebook.com/${encodeURIComponent(page)}/reviews`} target="_blank" rel="noreferrer">{t('Read all reviews on Facebook')} <ExternalLink size={15} /></a>}
      </div>
      <div className="reviews__grid">
        {list.slice(0, 6).map((r, i) => (
          <figure className="review" key={i}>
            <Quote size={20} aria-hidden="true" />
            <blockquote>{r.text}</blockquote>
            {(r.label || r.month) && <figcaption>{[r.label, monthText(r.month)].filter(Boolean).join(' · ')}</figcaption>}
          </figure>
        ))}
      </div>
    </div></section>
  )
}
