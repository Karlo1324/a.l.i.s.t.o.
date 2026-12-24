import { BatteryFull, CircleCheck, Mail, Truck, Wifi } from 'lucide-react'
import { LogoMark } from '../components/ui'
import { WaveLines } from '../components/WaveLines'

const EDGE = Array.from({ length: 12 }, (_, index) => index) // stacked slices give the body real thickness

/** The Android welcome screen on a 3D phone. --turn-x/y (-1 to 1) on an ancestor turn it. */
export function WelcomePhone({ className = '' }: { className?: string }) {
  return <div role="img" aria-label="Phone showing the ALISTO welcome screen, with example updates: report verified, and responder assigned" className={className}>
    <div aria-hidden="true" className="landing-device">
      <span className="landing-device-shadow" />
      {EDGE.map(index => <span key={index} className="landing-device-edge" style={{ transform: `translateZ(${-2 * index}px)` }} />)}
      <div className="landing-device-front">
        <div className="landing-screen">
          <WaveLines className="absolute inset-x-0 top-0 h-[36%] w-full opacity-70" />
          <div className="relative flex items-center justify-between px-7 pt-4 text-sm font-semibold text-white"><span>9:58</span><span className="flex items-center gap-1.5"><Wifi size={16} strokeWidth={2.6} /><BatteryFull size={20} /></span></div>
          <span className="absolute top-4 left-1/2 size-5 -translate-x-1/2 rounded-full bg-[#08090c] shadow-[inset_-2px_-2px_3px_rgb(90_110_170/.45)]" />
          <div className="relative flex flex-1 flex-col items-center px-6 pt-12 text-center">
            <span className="rounded-[2rem] border border-white/60 bg-white/25 p-3.5 shadow-[0_18px_36px_rgb(120_5_20/.28),inset_0_1px_0_rgb(255_255_255/.7)]"><LogoMark size={88} /></span>
            <p className="mt-7 pl-[0.22em] text-sm font-bold tracking-[0.22em] text-[#141a45]">A.L.I.S.T.O.</p>
            <p className="mt-2 text-[2rem] leading-[1.12] font-extrabold tracking-tight text-[#141a45]">Your community, alert and ready.</p>
            <p className="mt-3 text-[15px] leading-relaxed text-[#565e6d]">Report an incident, pinpoint it on the map and follow the response.</p>
            <span className="mt-auto flex h-14 w-full items-center justify-center gap-2.5 rounded-2xl bg-linear-to-b from-[#d62a3d] to-[#b91829] font-bold text-white shadow-[0_12px_24px_-6px_rgb(200_32_50/.55),inset_0_1px_0_rgb(255_255_255/.3)]"><Mail size={19} /> Sign in</span>
            <span className="mt-3 flex h-14 w-full items-center justify-center rounded-2xl border border-[#e1e5ec] bg-white font-bold text-[#141a45] shadow-sm">Create an account</span>
            <span className="mt-4 text-sm font-semibold text-[#191d29] underline decoration-[#191d29]/40 underline-offset-4">Continue as guest</span>
            <span className="mt-5 mb-2.5 h-1 w-28 rounded-full bg-[#141a45]/25" />
          </div>
        </div>
        <span className="landing-device-glare" />
      </div>
      <p className="landing-note top-[31%] -left-[54%]"><span className="bg-[#e3f4ec] text-[#17704a]"><CircleCheck size={22} /></span><span><b>Report verified</b><small>Street flooding · Example</small></span></p>
      <p className="landing-note landing-note-late top-[9%] -right-[42%] max-xl:hidden!"><span className="bg-[#e8f2fd] text-[#1664b0]"><Truck size={22} /></span><span><b>Responder assigned</b><small>Stage 4 of 6 · Example</small></span></p>
    </div>
  </div>
}
