import { MessageCircle } from 'lucide-react'
import { PAY_ONLINE_SITE } from '@atelevi/domain/brand'
import { ACTIVITY_DAYS } from '@atelevi/domain/activity'
import { app } from '../state'
import { go } from '../ui'
import { isPlaceholderPage, messengerLink } from './message'
import { t } from '../i18n'

/** The date both documents were last changed. Change it whenever the wording changes. */
const UPDATED = 'Dec 29, 2026'

/** A page of headed sections with a contents list, used for the privacy policy and the terms. */
function DocPage({ title, intro, sections }: { title: string; intro: string; sections: [string, string[]][] }) {
  const st = app.use(), link = messengerLink(st.hotel.messengerPage)
  return (
    <main className="doc-page">
      <div className="container doc-grid">
        <nav className="doc-toc" aria-label={t('On this page')}>{sections.map(([h], i) => <a key={i} href={`#p-${i}`}>{h}</a>)}</nav>
        <article>
          <h1>{title}</h1><p className="muted-note">{t('Last updated {date}.', { date: UPDATED })}</p>
          <p>{intro}</p>
          {sections.map(([h, body], i) => <section key={i} id={`p-${i}`}><h2>{h}</h2>{body.map((p, j) => <p key={j}>{p}</p>)}</section>)}
          <div className="doc-links">
            <a className="button button--secondary" href={link} target="_blank" rel="noreferrer" onClick={(e) => { if (isPlaceholderPage(st.hotel.messengerPage)) e.preventDefault() }}><MessageCircle size={17} /> {t('Contact us on Messenger')}</a>
            <button type="button" className="link-btn" onClick={() => go(title === t('Privacy policy') ? '/terms' : '/privacy')}>{title === t('Privacy policy') ? t('Terms of use and booking') : t('Privacy policy')}</button>
          </div>
        </article>
      </div>
    </main>
  )
}

export function PrivacyPage() {
  const st = app.use()
  return (
    <DocPage title={t('Privacy policy')} intro={t('{name} runs this website. This page explains what information we collect, why, who sees it, how long we keep it and what you can ask us to do. We follow the Philippine Data Privacy Act of 2012 (Republic Act 10173).', { name: st.hotel.name })} sections={[
      [t('Who we are'), [t('{name}, {address}. For anything about your data, message us on Messenger and quote your reference code if you have one.', { name: st.hotel.name, address: st.hotel.address })]],
      [t('What we collect when you send an inquiry'), [t('The dates, rooms or services, number of guests, the ages of children (used only for the price), any promo code, the price we showed you and a reference code. If you choose to fill them in: your name, mobile number, email and a short note. Everything on that form is optional except what you need to get a price.')]],
      [t('What we collect while you browse'), [t('Without your name or any contact detail, we note the dates and number of guests you search, which rooms and packages you open or choose, and which pages you visit. A random code kept in your browser links these steps together so we can see how people use the page. We keep this for {days} days and use it to learn which dates guests want and how to make the page easier. If your browser sends “Do Not Track” or “Global Privacy Control”, we do not record it.', { days: ACTIVITY_DAYS })]],
      [t('Messenger and WhatsApp'), [t('When you press Send, the site opens Messenger or WhatsApp with your message ready. The chat happens there and follows their own privacy policies. We receive what you write to us, and your chat name, which our staff can see.')]],
      [t('Why we use it'), [t('To answer your inquiry, avoid double bookings, prepare your stay and understand how many people use the page. We do not sell your information and we do not use it for advertising.')]],
      [t('Who can see it'), [t('Only our staff and owners, after they sign in, and only the parts their job needs. Every change they make is written to a log. Guests never see other guests’ names or details.')]],
      [t('Companies that help us run the site'), [t('Cloudflare hosts the site, protects it from abuse and runs the security check shown when you send an inquiry, so it handles your internet address. Supabase stores our database. Messenger belongs to Meta and WhatsApp to WhatsApp LLC. Maps come from OpenStreetMap and room videos from the video service they were posted on, so those services can see your internet address when you open them. We do not control their policies.')]],
      [t('How long we keep it'), [t('Inquiry details are kept for 12 months, then moved to a private archive and deleted after 24 months. Browsing records are deleted after {days} days. Visit counts are anonymous totals.', { days: ACTIVITY_DAYS })]],
      [t('Cookies and storage'), [t('We keep your search, your language choice and the random browsing code in your browser so you do not lose your place. We do not use advertising or tracking cookies. The security check may set a small cookie of its own to tell people from robots.')]],
      [t('How we protect it'), [t('The site uses an encrypted connection, staff sign in with their own accounts and only reach what their job allows, and we check the site regularly. No website can promise perfect security, so please do not put payment card numbers or passwords in your note.')]],
      [t('Children'), [t('This site is for adults planning a stay. We only ask for the ages of children to work out the price.')]],
      [t('Your choices and rights'), [t('You may ask to see, correct, delete or stop us using your information, and you may object to how we use it. Message us on Messenger with your reference code and we will answer. If you are not satisfied, you may complain to the National Privacy Commission at privacy.gov.ph.')]],
      [t('Other websites'), [t('Links to other sites, such as our developer’s portfolio or {site}, lead to places with their own policies.', { site: PAY_ONLINE_SITE.host })]],
      [t('Changes'), [t('If we change how we use information, we update this page and its date. Please check it from time to time.')]],
    ]} />
  )
}

export function TermsPage() {
  const st = app.use()
  return (
    <DocPage title={t('Terms of use and booking')} intro={t('By using this website you agree to these terms. They are short and in plain words. If something is unclear, message us before you book.')} sections={[
      [t('Who we are'), [t('This website belongs to {name}, {address}. It shows our rooms, tours, transfers and activities, works out a price for the dates and guests you choose, and helps you send us your request.', { name: st.hotel.name, address: st.hotel.address })]],
      [t('An inquiry is not a booking'), [t('Sending an inquiry does not reserve anything and nothing is charged on this site. A booking exists only when our staff confirm it to you in Messenger or WhatsApp. Until then rooms and services can still be taken by someone else.')]],
      [t('Prices'), [t('Prices are in Philippine pesos and come from our current rates for the dates and guests you chose. Our staff confirm the final price when they reply. If our rates change while you are on the page, we show you the new total before you send. Promo codes and package savings apply only as shown on the page.')]],
      [t('Availability'), [t('Availability comes from our own calendar and is checked again when we reply. Showing a date as open is not a promise to hold it.')]],
      [t('Payment, changes and cancellation'), [t('We tell you how to pay and the payment, change and cancellation terms for your stay in the chat before you pay. Please read them there and ask if anything is unclear. Anything we write to you in that chat about your booking is part of your agreement with us.')]],
      [t('Your information'), [t('Please give correct details. How we handle them is explained in our privacy policy.')]],
      [t('Photos and descriptions'), [t('We try to keep photos, descriptions and prices accurate and up to date. Small differences can happen, for example in decoration or view. Tell us if you see a mistake and we will correct it. Photos, text and the design of this website belong to us or the people who gave us permission, and may not be copied for other uses without asking.')]],
      [t('Using the website'), [t('Please use the website only to plan a stay with us. Do not try to break into it, overload it, collect its content automatically or send false inquiries.')]],
      [t('Other websites'), [t('Tours and transfers that you pay for online are handled on {site}, which is a separate business with its own terms.', { site: PAY_ONLINE_SITE.host })]],
      [t('Our responsibility'), [t('We do our best to keep the website working and correct, but it is provided as it is and may be unavailable from time to time. Nothing in these terms limits any right you have under Philippine law.')]],
      [t('Changes and the law'), [t('We may update these terms and show the date above. Using the website after a change means you accept it. These terms follow the laws of the Philippines.')]],
    ]} />
  )
}
