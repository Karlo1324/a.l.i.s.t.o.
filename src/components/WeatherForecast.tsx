import { useCallback, useEffect, useState } from 'react'
import { Cloud, CloudRain, CloudSun, Droplets, MapPin, RefreshCw, Sun, Wind } from 'lucide-react'
import { Button } from './ui'
import { supabase } from '../lib/supabase'

type Forecast = {
  area: { barangay: string; municipality: string; province: string; approximate: boolean }
  current: { time: string; temperature_c: number; feels_like_c: number; humidity_percent: number; precipitation_mm: number; weather_code: number; wind_kph: number }
  daily: { date: string; weather_code: number; low_c: number; high_c: number; precipitation_probability_percent: number }[]
  updated_at: string
}

function description(code: number) {
  if (code === 0) return 'Clear sky'
  if (code <= 3) return 'Partly cloudy'
  if (code === 45 || code === 48) return 'Fog'
  if (code <= 57) return 'Drizzle'
  if (code <= 67) return 'Rain'
  if (code <= 77) return 'Snow'
  if (code <= 82) return 'Rain showers'
  if (code <= 86) return 'Snow showers'
  if (code >= 95) return 'Thunderstorm'
  return 'Weather conditions'
}

function WeatherIcon({ code, size = 22 }: { code: number; size?: number }) {
  const Icon = code === 0 ? Sun : code <= 3 ? CloudSun : code >= 51 ? CloudRain : Cloud
  return <Icon size={size} aria-hidden="true" />
}

export function WeatherForecast({ token }: { token?: string }) {
  const [forecast, setForecast] = useState<Forecast>()
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [revision, setRevision] = useState(0)
  const load = useCallback(async (signal: AbortSignal) => {
    setLoading(true)
    setError('')
    try {
      const accessToken = token ?? (await supabase.auth.getSession()).data.session?.access_token
      if (!accessToken) throw new Error('Sign in and choose a barangay to view its forecast.')
      const response = await fetch('/api/weather', {
        headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store', signal,
      })
      const result = await response.json().catch(() => null)
      if (!response.ok) throw new Error(typeof result?.message === 'string' ? result.message : 'Forecast is temporarily unavailable.')
      if (!result?.area || !result?.current || !Array.isArray(result?.daily)) throw new Error('Weather service returned an invalid forecast.')
      if (!signal.aborted) setForecast(result as Forecast)
    } catch (reason) {
      if (!signal.aborted) setError(reason instanceof Error ? reason.message : 'Forecast is temporarily unavailable.')
    } finally {
      if (!signal.aborted) setLoading(false)
    }
  }, [token])
  useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal)
    return () => controller.abort()
  }, [load, revision])

  return <section className="overflow-hidden rounded-[22px] border border-line bg-surface shadow-card" aria-label="Barangay weather forecast">
    <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3.5 sm:px-5">
      <div className="min-w-0">
        <h2 className="font-semibold">Weather forecast</h2>
        <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-ink-3"><MapPin size={12} />{forecast ? `${forecast.area.barangay}, ${forecast.area.municipality}` : 'Your assigned barangay'}</p>
      </div>
      <Button size="sm" variant="ghost" icon={RefreshCw} disabled={loading} aria-label="Refresh weather forecast" onClick={() => setRevision(value => value + 1)}>{loading ? 'Loading' : 'Refresh'}</Button>
    </div>
    {error ? <div role="status" className="px-4 py-5 text-sm text-ink-2 sm:px-5">{error}</div> : loading && !forecast ? <div role="status" className="px-4 py-5 text-sm text-ink-2 sm:px-5">Loading forecast…</div> : forecast ? <>
      <div className="grid gap-4 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:px-5">
        <div className="flex items-center gap-3">
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent"><WeatherIcon code={forecast.current.weather_code} size={26} /></span>
          <div><div className="text-3xl font-semibold tabular-nums">{Math.round(forecast.current.temperature_c)}°C</div><div className="text-sm text-ink-2">{description(forecast.current.weather_code)} · feels like {Math.round(forecast.current.feels_like_c)}°</div></div>
        </div>
        <div className="grid grid-cols-3 gap-2 text-xs text-ink-2">
          <div className="rounded-xl bg-surface-2 p-2"><Droplets size={14} className="mb-1 text-accent" />{Math.round(forecast.current.humidity_percent)}%<span className="block text-ink-3">Humidity</span></div>
          <div className="rounded-xl bg-surface-2 p-2"><CloudRain size={14} className="mb-1 text-accent" />{forecast.current.precipitation_mm.toFixed(1)} mm<span className="block text-ink-3">Rain now</span></div>
          <div className="rounded-xl bg-surface-2 p-2"><Wind size={14} className="mb-1 text-accent" />{Math.round(forecast.current.wind_kph)} km/h<span className="block text-ink-3">Wind</span></div>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 px-4 pb-4 sm:grid-cols-5 sm:px-5">
        {forecast.daily.map((day, index) => <div key={day.date} className="rounded-xl bg-surface-2 p-3 text-center">
          <div className="text-xs font-semibold text-ink-2">{index === 0 ? 'Today' : new Date(`${day.date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short' })}</div>
          <div className="my-2 flex justify-center text-accent"><WeatherIcon code={day.weather_code} /></div>
          <div className="text-[11px] text-ink-3">{description(day.weather_code)}</div>
          <div className="mt-1 text-sm font-semibold tabular-nums">{Math.round(day.high_c)}° <span className="font-normal text-ink-3">{Math.round(day.low_c)}°</span></div>
          <div className="mt-1 text-[11px] text-ink-3">Rain {Math.round(day.precipitation_probability_percent)}%</div>
        </div>)}
      </div>
      <div className="border-t border-line px-4 py-2.5 text-[11px] text-ink-3 sm:px-5">Approximate area forecast · <a className="underline underline-offset-2" href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a></div>
    </> : null}
  </section>
}
