import { ArrowDown, ArrowDownToLine, ArrowRight, ArrowUpRight, Check, ClipboardList, MapPin, ShieldCheck, Smartphone } from 'lucide-react'
import { LogoMark } from './components/ui'
import { lazy, Suspense, type ReactNode } from 'react'
import './landing.css'

const apkUrl = import.meta.env.BASE_URL + 'apk-releases/v17/alisto-v17.apk'
const CommunityNetwork = lazy(() => import('./components/CommunityNetwork'))

export function Landing({ onResident, onAdmin, themeToggle }: { onResident: () => void; onAdmin: () => void; themeToggle: ReactNode }) {
  return <div className="landing">
    <a className="landing-skip" href="#landing-main">Skip to content</a>
    <header className="landing-header landing-width">
      <a className="landing-brand" href="#" aria-label="ALISTO home"><LogoMark size={42}/><span>A.L.I.S.T.O.<small>COMMUNITY SAFETY</small></span></a>
      <nav aria-label="Main navigation">
        <a className="landing-nav-link" href="#how-it-works">How it works</a>
        <button type="button" className="landing-nav-link landing-staff-link" onClick={onAdmin}>Staff sign in <ArrowUpRight size={15} aria-hidden="true" /></button>
        {themeToggle}
      </nav>
    </header>
    <main id="landing-main">
      <section className="landing-hero landing-width">
        <div className="landing-intro">
          <p className="landing-hero-label">Community incident reporting</p>
          <h1>Report what’s happening. <em>Follow the response.</em></h1>
          <p className="landing-lead">Send your barangay a report with its location and photos, then check its progress as officials review it and coordinate a response.</p>
          <div className="landing-actions">
            <button type="button" className="landing-button landing-primary" onClick={onResident}>Open web app <ArrowUpRight size={17} aria-hidden="true" /></button>
            <a className="landing-button landing-secondary" href={apkUrl} download="ALISTO-v17.apk"><ArrowDownToLine size={17} aria-hidden="true" /> Download for Android</a>
          </div>
          <p className="landing-download-note">APK, 41 MB <span>·</span> Android 7.0+ · ARM64</p>
          <a className="landing-discover" href="#how-it-works"><ArrowDown size={16} aria-hidden="true" /> See how reporting works</a>
        </div>
        <div className="landing-visual" aria-label="Illustration of the ALISTO report tracking experience">
          <p className="landing-coordinate">RESIDENT WORKSPACE</p>
          <div className="landing-phone">
            <div className="landing-phone-heading"><LogoMark size={36}/><span><strong>Report tracker</strong><br/>Resident workspace</span><span className="landing-example">EXAMPLE</span></div>
            <div className="landing-map-preview" aria-hidden="true">
              <svg viewBox="0 0 320 190" fill="none">
                <rect width="320" height="190" fill="var(--map-land)"/>
                <path d="M-20 130Q80 60 130 110T340 55" stroke="var(--map-water)" strokeWidth="32"/>
                <path d="M-20 50L330 120M70-20L120 210M240-20L190 210M-20 165L340 15" stroke="var(--map-road-edge)" strokeWidth="13"/>
                <path d="M-20 50L330 120M70-20L120 210M240-20L190 210M-20 165L340 15" stroke="var(--map-road)" strokeWidth="9"/>
                <circle cx="170" cy="85" r="30" fill="var(--danger)" opacity=".16"/><circle cx="170" cy="85" r="15" fill="var(--danger)" stroke="var(--surface)" strokeWidth="4"/><circle cx="170" cy="85" r="4" fill="var(--surface)"/>
              </svg>
              <span><MapPin size={12}/> Every report has a place.</span>
            </div>
            <div className="landing-report">
              <div className="landing-report-label"><span>YOUR REPORT</span><span className="landing-status">Assigned</span></div>
              <h3>Street flooding</h3><p>Response team assigned to your report.</p>
              <div className="landing-tracker" aria-label="Example: report pending, reviewed, verified, then assigned">
                {['Pending','Reviewed','Verified','Assigned'].map((step, i)=><div key={step}><span className={i===3?'current':''}>{i<3?<Check size={11}/>:<span/>}</span><small>{step}</small></div>)}
              </div>
              <div className="landing-report-bottom"><ShieldCheck size={14}/> Follow every step of the response</div>
            </div>
            <button className="landing-phone-action" onClick={onResident}><span>Report an incident</span><ArrowRight size={17}/></button>
          </div>
          <div className="landing-visual-caption"><span>REPORT & TRACK</span><span>Sample incident</span></div>
        </div>
      </section>
      <Suspense fallback={<div className="community-network-placeholder landing-width" role="status"><span className="sr-only">Loading community network…</span><div className="landing-network-skeleton" aria-hidden="true"><span/><span/><span/></div></div>}><CommunityNetwork/></Suspense>
      <section className="landing-process landing-width" id="how-it-works" aria-labelledby="process-heading">
        <div className="landing-section-heading"><p className="landing-eyebrow">A CLEAR PATH FOR EVERY REPORT</p><h2 id="process-heading">See it. Share it.<br/>Stay informed.</h2><p>Useful details help local teams understand what’s happening and where help is needed.</p></div>
        <div className="landing-steps">
          {[{n:'01',icon:ClipboardList,title:'Tell the story',text:'Describe the incident and add photos to give your local team a clearer picture.'},{n:'02',icon:MapPin,title:'Put it on the map',text:'Mark the location so officials and responders know where to focus their attention.'},{n:'03',icon:ShieldCheck,title:'Follow the progress',text:'Check your report as it moves through review, verification, assignment, and resolution.'}].map(step=><article key={step.n}><div className="landing-step-top"><span>{step.n}</span><step.icon size={23} strokeWidth={1.5}/></div><h3>{step.title}</h3><p>{step.text}</p></article>)}
        </div>
      </section>
      <section className="landing-access landing-width" aria-labelledby="access-heading">
        <div><p className="landing-eyebrow">FOR THE PEOPLE WHO CALL IT HOME</p><h2 id="access-heading">Your community.<br/>Your next step.</h2></div>
        <div className="landing-access-links">
          <button onClick={onResident}><Smartphone size={24}/><span><strong>Residents & responders</strong><small>Open ALISTO and access your workspace.</small></span><ArrowUpRight size={21}/></button>
          <button onClick={onAdmin}><ShieldCheck size={24}/><span><strong>Barangay officials & administrators</strong><small>Review reports and coordinate the response.</small></span><ArrowUpRight size={21}/></button>
        </div>
      </section>
      <section className="landing-download landing-width" id="download" aria-labelledby="download-heading">
        <LogoMark size={68}/>
        <div><p className="landing-eyebrow">ALISTO FOR ANDROID</p><h2 id="download-heading">Keep your community close.</h2><p>One app for residents and responders. Sign in to access your role.</p></div>
        <div className="landing-download-action"><a className="landing-button landing-primary" href={apkUrl} download="ALISTO-v17.apk"><ArrowDownToLine size={19}/> Download APK</a><small>Android 7.0+ · ARM64 · 41 MB</small></div>
        <details><summary>How do I install the APK?</summary><p>Download the file on your Android phone and open it from Downloads. If Android asks, allow this browser or file manager to install the app, then tap Install. You can turn that permission off afterward. This release supports phones with an ARM64 processor.</p></details>
      </section>
    </main>
    <footer className="landing-footer landing-width"><div><strong>A.L.I.S.T.O.</strong><p>Automated Local Incident & Spatial Tracking Operations</p></div><p>For life-threatening emergencies,<br/>contact your local emergency service first.</p></footer>
  </div>
}
