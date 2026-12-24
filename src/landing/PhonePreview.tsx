import { Bell, ChevronRight, ClipboardList, House, Map, MapPin, Megaphone, Plus, UserRound, Waves } from 'lucide-react'
import { WaveLines } from '../components/WaveLines'

/** Android home screen, redrawn with sample content. */
export function PhonePreview({ className = '' }: { className?: string }) {
  return <div role="img" aria-label="Example of the ALISTO Android home screen with sample data: a barangay broadcast, a report button, one pending report, and a map" className={className}>
    <div aria-hidden="true" className="rounded-[2.6rem] bg-[#0d1423] p-2.5 shadow-[0_40px_80px_-20px_rgb(20_2_8/.7),inset_0_0_0_1.5px_rgb(255_255_255/.18)]">
      <div className="overflow-hidden rounded-[2.05rem] bg-[#f6f7fa] text-[#191d29]">
        <div className="flex items-center justify-between bg-[#ffe9ea] px-5 pt-3 pb-2 text-[11px] font-semibold"><span>Sample resident</span><span className="text-[#c82032]">Example</span></div>
        <div className="space-y-3 p-4">
          <div className="flex items-center gap-2.5">
            <span className="grid size-10 place-items-center rounded-xl bg-[#e8f2fd] font-bold text-[#1664b0]">S</span>
            <span className="flex-1 leading-tight"><strong className="block text-sm text-[#141a45]">Good morning</strong><span className="text-[11px] text-[#565e6d]">Your barangay · Resident</span></span>
            <span className="relative grid size-9 place-items-center rounded-full bg-white shadow-sm"><Bell size={16} /><i className="absolute top-2 right-2 size-1.5 rounded-full bg-[#c82032]" /></span>
          </div>
          <div className="rounded-2xl bg-[#e8f2fd] p-3">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold text-[#1664b0]"><Megaphone size={13} /> Barangay broadcast</p>
            <strong className="mt-1 block text-[13px] text-[#141a45]">Weekend cleanup</strong>
            <p className="text-[11px] leading-snug text-[#565e6d]">Starts at 8 AM on Saturday at the barangay hall.</p>
          </div>
          <div className="grid grid-cols-2 gap-2.5 text-white">
            <div className="relative h-32 overflow-hidden rounded-2xl bg-linear-to-br from-[#a30d1c] to-[#e0303f] p-3">
              <WaveLines className="absolute inset-0 size-full opacity-60" />
              <span className="flex items-start justify-between"><span className="grid size-8 place-items-center rounded-lg bg-white/20"><MapPin size={16} /></span><Plus size={16} /></span>
              <strong className="absolute bottom-3 left-3 text-sm leading-tight">Report an<br />incident</strong>
            </div>
            <div className="relative h-32 overflow-hidden rounded-2xl bg-linear-to-br from-[#123f7d] to-[#1664b0] p-3">
              <WaveLines className="absolute inset-0 size-full opacity-60" />
              <span className="grid size-8 place-items-center rounded-lg bg-white/20"><Waves size={16} /></span>
              <strong className="absolute right-3 bottom-8 left-3 text-[13px] leading-tight">Water pooling at the crossing</strong>
              <span className="absolute bottom-2.5 left-3 flex items-center gap-1 text-[10px] font-semibold"><i className="size-1.5 rounded-full bg-[#c5ccd8]" />Pending</span>
            </div>
          </div>
          <div className="overflow-hidden rounded-2xl border border-[#e1e5ec] bg-white">
            <p className="flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-[#141a45]"><Map size={14} className="text-[#1664b0]" /><span className="flex-1">Incident map</span><ChevronRight size={14} className="text-[#1664b0]" /></p>
            <svg viewBox="0 0 320 110" preserveAspectRatio="xMidYMid slice" fill="none" className="h-20 w-full">
              <rect width="320" height="110" fill="#eef1f6" /><path d="M-20 90Q90 30 150 70T340 20" stroke="#bcd4f6" strokeWidth="22" />
              <path d="M-20 25L340 85M80-20L120 130M230-20L190 130" stroke="#fff" strokeWidth="8" />
              <circle cx="205" cy="60" r="20" fill="#c82032" opacity=".18" /><circle cx="205" cy="60" r="8" fill="#c82032" stroke="#fff" strokeWidth="3" />
            </svg>
          </div>
        </div>
        <div className="mx-3 mb-3 flex items-center justify-around rounded-full bg-white px-2 py-1.5 text-[9px] font-semibold text-[#565e6d] shadow-md">
          <span className="grid justify-items-center rounded-full bg-[#ffe9ea] px-3 py-1 text-[#c82032]"><House size={16} />Home</span>
          <span className="grid justify-items-center"><Map size={16} />Map</span>
          <span className="grid size-9 place-items-center rounded-full bg-[#c82032] text-white"><Plus size={18} /></span>
          <span className="grid justify-items-center"><ClipboardList size={16} />Reports</span>
          <span className="grid justify-items-center"><UserRound size={16} />Profile</span>
        </div>
      </div>
    </div>
  </div>
}
