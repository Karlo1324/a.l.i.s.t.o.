import { Fragment, useState, type ReactNode } from 'react'
import { ArrowDownToLine, ArrowRight, Building2, Camera, ChevronDown, CircleCheck, MapPin, MessageCircle, Send, ShieldCheck, Smartphone, Truck, type LucideIcon } from 'lucide-react'
import { LogoMark } from '../components/ui'
import { Mascot } from '../components/Mascot'
import { SafetyTips } from '../components/SafetyTips'
import { WaveLines } from '../components/WaveLines'
import { CATEGORIES, CATEGORY_KEYS } from '../data/meta'
import { cx } from '../lib/format'
import { usePointerFrame } from '../lib/usePointerFrame'
import { PhonePreview } from './PhonePreview'
import { StatusTracker } from './StatusTracker'
import { WelcomePhone } from './WelcomePhone'
import './landing.css'

const apkUrl = import.meta.env.BASE_URL + 'apk-releases/v33/alisto-v33.apk'
const WIDTH = 'mx-auto w-full max-w-6xl px-5 sm:px-8'

const STEPS: { icon: LucideIcon; title: string; text: string }[] = [
  { icon: Camera, title: 'Show what happened', text: 'Pick a category, describe it, and add up to six photos.' },
  { icon: MapPin, title: 'Pin the exact spot', text: 'Use your location or tap the map, so responders go to the right place.' },
  { icon: Send, title: 'Send and follow', text: 'Your barangay gets the report, and you get a tracking number.' },
]
const ROLES: { icon: LucideIcon; title: string; text: string; points: string[] }[] = [
  { icon: Smartphone, title: 'Residents', text: 'Report from the Android app.', points: ['Send photos and a location', 'Follow every status change', 'Get barangay broadcasts'] },
  { icon: Building2, title: 'Barangay officials', text: 'Coordinate from the web dashboard.', points: ['Verify incoming reports', 'See incidents on a live map', 'Assign responders'] },
  { icon: Truck, title: 'Responders', text: 'Work from assigned tasks.', points: ['Accept or decline a dispatch', 'Navigate to the location', 'Post updates until resolved'] },
]
const FAQ: { question: string; answer: string }[] = [
  { question: 'How do I install the app?', answer: 'Download the file on your Android phone and open it from Downloads. If Android asks, allow this browser or file manager to install the app, then tap Install. You can turn that permission off afterward.' },
  { question: 'Which phones does it work on?', answer: 'Android 7.0 or newer with an ARM64 processor, which covers most recent Android phones. There is no iPhone version right now.' },
  { question: 'Do I need an account?', answer: 'You need to sign in to send a report to your barangay. Without an account, you can look around and save a draft on your phone.' },
  { question: 'Is this for emergencies?', answer: 'If someone’s life is in danger, contact your local emergency service first. Use ALISTO to report the incident once you are safe.' },
]

function SectionTitle({ title, children, id }: { title: string; children: ReactNode; id: string }) {
  return <div className="landing-reveal mb-10 max-w-2xl">
    <h2 id={id} className="text-3xl leading-tight font-extrabold tracking-tight text-balance sm:text-[2.75rem]">{title}</h2>
    <p className="mt-3 text-lg leading-relaxed text-ink-2">{children}</p>
  </div>
}

function DownloadButton({ className }: { className?: string }) {
  return <a href={apkUrl} download="ALISTO-v33.apk" className={cx('inline-flex min-h-14 items-center justify-center gap-2.5 rounded-2xl bg-white px-6 text-base font-bold text-[#a30d1c] shadow-xl shadow-black/20 transition-transform hover:-translate-y-0.5 focus-visible:outline-white active:translate-y-0', className)}>
    <ArrowDownToLine size={20} aria-hidden="true" /> Download for Android
  </a>
}

export function Landing({ onAdmin, themeToggle }: { onAdmin: () => void; themeToggle: ReactNode }) {
  const [heroPokes, setHeroPokes] = useState(0)
  const [talking, setTalking] = useState(false)
  const [tips, setTips] = useState(0)
  const turn = usePointerFrame<HTMLElement>(({ currentTarget, clientX, clientY, pointerType }) => {
    if (pointerType !== 'mouse' || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const box = currentTarget.getBoundingClientRect()
    currentTarget.style.setProperty('--turn-x', String((clientX - box.left) / box.width * 2 - 1))
    currentTarget.style.setProperty('--turn-y', String((clientY - box.top) / box.height * 2 - 1))
  }, section => {
    section.style.removeProperty('--turn-x')
    section.style.removeProperty('--turn-y')
  })
  return <div className="landing min-h-full overflow-x-clip bg-bg text-ink">
    <a href="#landing-main" className="absolute -top-24 left-5 z-50 rounded-xl bg-surface px-4 py-3 font-semibold focus:top-3">Skip to content</a>
    <header className="sticky top-3 z-40 mx-auto -mb-[4.75rem] w-[calc(100%-1.5rem)] max-w-6xl">
      <div className="flex min-h-16 items-center gap-2 rounded-full border border-line bg-surface/92 py-2 pr-2 pl-3 shadow-float backdrop-blur-lg sm:pl-4">
        <a href="#" aria-label="ALISTO home" className="mr-auto flex min-h-11 items-center gap-2.5 font-extrabold tracking-[0.08em] text-head"><LogoMark size={38} /><span className="max-[359px]:sr-only">A.L.I.S.T.O.</span></a>
        <nav aria-label="Main navigation" className="flex items-center gap-1">
          {[['#report', 'What to report'], ['#how-it-works', 'How it works'], ['#questions', 'Questions']].map(([href, label]) =>
            <a key={href} href={href} className="hidden min-h-11 items-center rounded-full px-4 text-sm font-semibold text-ink-2 hover:bg-surface-2 hover:text-ink lg:flex">{label}</a>)}
          <button type="button" onClick={onAdmin} className="min-h-11 rounded-full bg-accent-soft px-4 text-sm font-bold whitespace-nowrap text-accent hover:brightness-95 dark:hover:brightness-125">Staff sign in</button>
          {themeToggle}
        </nav>
      </div>
    </header>

    <main id="landing-main">
      <section {...turn} className="relative isolate overflow-clip rounded-b-[2rem] bg-linear-to-br sm:rounded-b-[3rem] from-[#d8173f] via-[#a30f35] to-[#4a0a24] text-white">
        <WaveLines className="absolute inset-x-0 top-0 -z-10 h-[85%] w-full opacity-55" />
        <div className={cx(WIDTH, 'grid items-center gap-6 pt-32 lg:min-h-[min(54rem,100dvh)] lg:grid-cols-[1.05fr_1fr] lg:pt-24')}>
          <div className="lg:pb-16">
            <h1 className="text-[clamp(2.6rem,6.2vw,4.75rem)] leading-[1.02] font-extrabold tracking-[-0.045em] text-white">
              {'See it. Report it. Follow the response.'.split(' ').map((word, index) => <Fragment key={index}>
                <span className={cx('headline-word inline-block', index > 3 && 'text-rose-200')} style={{ animationDelay: `${150 + index * 90}ms` }}>{word}</span>{' '}
              </Fragment>)}
            </h1>
            <p className="mt-6 max-w-lg text-lg leading-relaxed text-rose-50 sm:text-xl">Send your barangay a report with photos and an exact location, then see what happens at every step.</p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <DownloadButton />
              <a href="#how-it-works" className="inline-flex min-h-14 items-center gap-2 rounded-2xl border border-white/40 px-5 font-bold text-white hover:bg-white/10 focus-visible:outline-white">How it works <ArrowRight size={18} aria-hidden="true" /></a>
            </div>
            <p className="mt-4 text-sm text-rose-100">55 MB APK · Android 7.0 or newer · ARM64</p>
          </div>
          <div className="relative mx-auto h-[29rem] w-full max-w-[36rem] self-end sm:h-[39rem] lg:h-[43rem]">
            <Mascot busy={false} upset={false} talking={false} onPoke={() => setHeroPokes(count => count + 1)} className="pointer-events-none absolute -bottom-12 -left-8 h-60 -rotate-[9deg] sm:-bottom-16 sm:left-0 sm:h-[22rem] lg:-left-20 lg:h-[21rem] xl:-left-32 xl:h-[22.5rem]" />
            {heroPokes > 0 && <p key={heroPokes} role="status" className="landing-hello absolute bottom-52 left-4 rounded-2xl bg-white px-4 py-2.5 text-sm font-bold text-[#141a45] shadow-xl sm:bottom-80 lg:bottom-72 lg:-left-6 xl:bottom-[20rem]">Hi, I’m Ali!</p>}
            <WelcomePhone className="landing-phone absolute top-2 right-2 w-[20rem] [zoom:.62] sm:right-10 sm:[zoom:.86] lg:top-4 lg:right-4 lg:[zoom:.84] xl:right-8 xl:[zoom:.94]" />
          </div>
        </div>
      </section>

      <section id="report" aria-labelledby="report-title" className={cx(WIDTH, 'scroll-mt-20 py-20 sm:py-28')}>
        <SectionTitle id="report-title" title="If it puts people at risk, report it">Choose the closest match. Your barangay takes it from there.</SectionTitle>
        <ul className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {CATEGORY_KEYS.map((key, index) => {
            const { icon: Icon, label, desc } = CATEGORIES[key]
            return <li key={key} className={cx('landing-reveal group rounded-[22px] p-5 transition-transform hover:-translate-y-1 sm:p-6',
              index === 0 ? 'col-span-2 bg-linear-to-br from-[#123f7d] to-[#1664b0] text-white' : 'border border-line bg-surface shadow-card')}>
              <span className={cx('grid size-12 place-items-center rounded-2xl transition-transform group-hover:-rotate-6', index === 0 ? 'bg-white/20' : 'bg-blue-soft text-blue')}><Icon size={24} aria-hidden="true" /></span>
              <h3 className={cx('mt-5 text-lg font-bold', index === 0 && 'text-2xl text-white')}>{label}</h3>
              <p className={cx('mt-1 text-sm leading-relaxed', index === 0 ? 'text-blue-50' : 'text-ink-2')}>{desc}</p>
            </li>
          })}
        </ul>
      </section>

      <section id="how-it-works" aria-labelledby="how-title" className="scroll-mt-10 border-y border-line bg-surface-2/60">
        <div className={cx(WIDTH, 'py-20 sm:py-28')}>
          <SectionTitle id="how-title" title="Three steps to send. Six stages to follow.">You always know where your report stands and what happens next.</SectionTitle>
          <ol className="mb-12 grid gap-8 md:grid-cols-3">
            {STEPS.map((step, index) => <li key={step.title} className="landing-reveal flex gap-4 md:block">
              <span className="relative grid size-14 shrink-0 place-items-center rounded-2xl bg-accent text-accent-ink"><step.icon size={26} aria-hidden="true" />
                <span className="absolute -top-2 -right-2 grid size-6 place-items-center rounded-full bg-head text-xs font-bold text-bg">{index + 1}</span></span>
              <div><h3 className="text-xl font-bold md:mt-5">{step.title}</h3><p className="mt-1 leading-relaxed text-ink-2">{step.text}</p></div>
            </li>)}
          </ol>
          <StatusTracker />
        </div>
      </section>

      <section aria-labelledby="roles-title" className={cx(WIDTH, 'py-20 sm:py-28')}>
        <SectionTitle id="roles-title" title="One report brings everyone together">Residents, officials, and responders all work from the same information.</SectionTitle>
        <div className="grid gap-4 md:grid-cols-3">
          {ROLES.map(role => <article key={role.title} className="landing-reveal rounded-[22px] border border-line bg-surface p-6 shadow-card">
            <span className="grid size-12 place-items-center rounded-2xl bg-accent-soft text-accent"><role.icon size={24} aria-hidden="true" /></span>
            <h3 className="mt-5 text-xl font-bold">{role.title}</h3><p className="mt-1 text-ink-2">{role.text}</p>
            <ul className="mt-5 space-y-2.5 border-t border-line pt-5">{role.points.map(point => <li key={point} className="flex items-start gap-2.5 text-[15px]"><CircleCheck size={18} className="mt-0.5 shrink-0 text-success" aria-hidden="true" />{point}</li>)}</ul>
          </article>)}
        </div>
      </section>

      <section data-mascot-scene aria-labelledby="ali-title" className="relative isolate overflow-clip bg-linear-to-br from-[#141a45] to-[#1b3a73] text-white">
        <WaveLines className="absolute inset-0 -z-10 size-full opacity-60" />
        <div className={cx(WIDTH, 'grid gap-8 pt-16 md:grid-cols-[1fr_1.35fr] md:items-center md:pt-0')}>
          <div className="md:py-24">
            <h2 id="ali-title" className="text-3xl leading-tight font-extrabold tracking-tight text-white sm:text-[2.75rem]">Meet Ali</h2>
            <p className="mt-3 max-w-md text-lg leading-relaxed text-blue-100">Ali shares quick safety tips, so you’re ready before anything happens.</p>
            <button type="button" onClick={() => setTips(count => count + 1)} className="mt-6 inline-flex min-h-12 items-center gap-2 rounded-2xl bg-white px-5 font-bold text-[#141a45] focus-visible:outline-white active:scale-95"><MessageCircle size={18} aria-hidden="true" /> Tell me a tip</button>
          </div>
          <div className="relative h-72 sm:h-[24rem] md:self-end">
            <Mascot busy={false} upset={false} talking={talking} onPoke={() => setTips(count => count + 1)} className="pointer-events-none absolute -bottom-16 -left-10 h-64 rotate-6 sm:left-0 sm:h-[24rem]" />
            <SafetyTips quiet={false} skip={tips} onTalk={setTalking} className="tip-bubble-left absolute! top-2 right-0 w-[56%] max-w-xs sm:top-12 sm:w-[46%] sm:[&>p]:text-base" />
          </div>
        </div>
      </section>

      <section id="questions" aria-labelledby="questions-title" className={cx(WIDTH, 'grid scroll-mt-20 gap-x-16 py-20 sm:py-28 lg:grid-cols-[1fr_1.4fr]')}>
        <SectionTitle id="questions-title" title="Good to know">Quick answers before you install.</SectionTitle>
        <div className="space-y-3">
          {FAQ.map(item => <details key={item.question} name="faq" className="landing-reveal group rounded-[20px] border border-line bg-surface open:shadow-card">
            <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 rounded-[20px] px-5 text-lg font-bold text-head [&::-webkit-details-marker]:hidden">{item.question}<ChevronDown size={20} aria-hidden="true" className="shrink-0 text-accent transition-transform group-open:rotate-180" /></summary>
            <p className="px-5 pb-5 leading-relaxed text-ink-2">{item.answer}</p>
          </details>)}
        </div>
      </section>

      <section id="download" aria-labelledby="download-title" className={cx(WIDTH, 'scroll-mt-24 pb-16')}>
        <div className="landing-reveal relative isolate overflow-hidden rounded-[28px] bg-linear-to-br from-[#d8173f] via-[#a30f35] to-[#5a0c2a] px-6 py-14 text-center text-white sm:py-20 lg:pr-[25rem] lg:pl-16 lg:text-left">
          <WaveLines className="absolute inset-0 -z-10 size-full" />
          <PhonePreview className="absolute top-12 right-16 hidden w-[18rem] -rotate-6 lg:block" />
          <span className="inline-block"><LogoMark size={84} /></span>
          <h2 id="download-title" className="mx-auto mt-6 max-w-xl text-3xl lg:mx-0 leading-tight font-extrabold tracking-tight text-balance text-white sm:text-5xl">Be ready before you need it</h2>
          <p className="mx-auto mt-4 max-w-md text-lg text-rose-50 lg:mx-0">Install ALISTO now, so it’s on your phone when it counts.</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3 lg:justify-start"><DownloadButton />
            <button type="button" onClick={onAdmin} className="inline-flex min-h-14 items-center gap-2 rounded-2xl border border-white/40 px-5 font-bold text-white hover:bg-white/10 focus-visible:outline-white"><ShieldCheck size={19} aria-hidden="true" /> Staff sign in</button></div>
          <p className="mt-4 text-sm text-rose-100">55 MB APK · Android 7.0 or newer · ARM64</p>
        </div>
      </section>
    </main>

    <footer className="border-t border-line">
      <div className={cx(WIDTH, 'flex flex-wrap items-center justify-between gap-6 py-8')}>
        <div className="flex items-center gap-3"><LogoMark size={40} /><div><strong className="tracking-[0.08em] text-head">A.L.I.S.T.O.</strong><p className="text-sm text-ink-2">Automated Local Incident & Spatial Tracking Operations</p></div></div>
        <p className="text-sm font-medium text-ink-2">Life-threatening emergency?<br className="hidden sm:block" /> Contact your local emergency service first.</p>
      </div>
    </footer>
  </div>
}
