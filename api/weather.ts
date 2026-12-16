import type { IncomingMessage, ServerResponse } from 'node:http'
import { withApiMiddleware } from '../server/http/middleware.ts'
import { bearerToken } from '../server/auth/token.ts'

type Area = { barangay_id: string; barangay_name: string; municipality: string; province: string; region?: string }
type WeatherResult = {
  area: { barangay: string; municipality: string; province: string; approximate: boolean }
  timezone: string
  current: { time: string; temperature_c: number; feels_like_c: number; humidity_percent: number; precipitation_mm: number; weather_code: number; wind_kph: number }
  daily: { date: string; weather_code: number; low_c: number; high_c: number; precipitation_probability_percent: number }[]
  updated_at: string
}

const cache = new Map<string, { expires: number; value: WeatherResult }>()
const fallbackMessage = 'Barangay forecast is temporarily unavailable.'
const send = (res: ServerResponse, status: number, body: unknown) => {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(body))
}
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const normalized = (value: string) => value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

async function resolveCoordinates(area: Area) {
  const queries = [area.barangay_name, area.municipality].filter((value, index, all) => value && all.indexOf(value) === index)
  for (const query of queries) {
    const url = new URL('https://geocoding-api.open-meteo.com/v1/search')
    url.search = new URLSearchParams({ name: query, count: '10', language: 'en', format: 'json' }).toString()
    const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(5000) })
    if (!response.ok) continue
    const payload = await response.json() as { results?: Record<string, unknown>[] }
    const results = Array.isArray(payload.results) ? payload.results : []
    const philippines = results.filter(result => String(result.country_code ?? '').toUpperCase() === 'PH'
      && finite(result.latitude) && finite(result.longitude))
    if (!philippines.length) continue
    const areaName = normalized(area.barangay_name)
    const cityName = normalized(area.municipality)
    const provinceName = normalized(area.province)
    const match = philippines.find(result => {
      const names = ['name', 'admin1', 'admin2', 'admin3', 'admin4'].map(key => normalized(String(result[key] ?? '')))
      const matchesProvince = !provinceName || names.includes(provinceName)
      if (query === area.barangay_name) return names.includes(areaName) && names.includes(cityName) && matchesProvince
      return names.includes(cityName) && matchesProvince
    })
    if (match && finite(match.latitude) && finite(match.longitude)) {
      return { latitude: match.latitude, longitude: match.longitude }
    }
  }
  throw new Error('No matching weather location.')
}

async function loadForecast(area: Area): Promise<WeatherResult> {
  const coordinates = await resolveCoordinates(area)
  const url = new URL('https://api.open-meteo.com/v1/forecast')
  url.search = new URLSearchParams({
    latitude: String(coordinates.latitude), longitude: String(coordinates.longitude), timezone: 'auto',
    forecast_days: '5',
    current: 'temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m',
    daily: 'weather_code,temperature_2m_min,temperature_2m_max,precipitation_probability_max',
  }).toString()
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(7000) })
  if (!response.ok) throw new Error('Weather provider unavailable.')
  const payload = await response.json() as {
    timezone?: unknown
    current?: Record<string, unknown>
    daily?: Record<string, unknown>
  }
  const current = payload.current
  const daily = payload.daily
  const keys = ['time', 'weather_code', 'temperature_2m_min', 'temperature_2m_max', 'precipitation_probability_max']
  if (!current || !daily || !Array.isArray(daily.time) || keys.some(key => !Array.isArray(daily[key]))
    || !finite(current.temperature_2m) || !finite(current.apparent_temperature) || !finite(current.relative_humidity_2m)
    || !finite(current.precipitation) || !finite(current.weather_code) || !finite(current.wind_speed_10m)) {
    throw new Error('Invalid weather response.')
  }
  const days = daily.time as unknown[]
  const codes = daily.weather_code as unknown[]
  const lows = daily.temperature_2m_min as unknown[]
  const highs = daily.temperature_2m_max as unknown[]
  const rain = daily.precipitation_probability_max as unknown[]
  const forecast = days.map((date, index) => ({
    date: String(date), weather_code: Number(codes[index]), low_c: Number(lows[index]), high_c: Number(highs[index]),
    precipitation_probability_percent: Number(rain[index] ?? 0),
  })).filter(day => day.date && [day.weather_code, day.low_c, day.high_c, day.precipitation_probability_percent].every(Number.isFinite))
  if (!forecast.length) throw new Error('Empty weather forecast.')
  return {
    area: { barangay: area.barangay_name, municipality: area.municipality, province: area.province, approximate: true },
    timezone: typeof payload.timezone === 'string' ? payload.timezone : 'auto',
    current: {
      time: String(current.time ?? ''), temperature_c: current.temperature_2m, feels_like_c: current.apparent_temperature,
      humidity_percent: current.relative_humidity_2m, precipitation_mm: current.precipitation,
      weather_code: current.weather_code, wind_kph: current.wind_speed_10m,
    },
    daily: forecast,
    updated_at: new Date().toISOString(),
  }
}

async function weather(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return send(res, 405, { message: 'Use GET.' })
  }
  let authorization: string
  try { authorization = `Bearer ${bearerToken(req.headers.authorization)}` }
  catch { return send(res, 401, { message: 'Sign in to view your barangay forecast.' }) }
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
  const key = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY
  if (!url || !key) return send(res, 503, { message: fallbackMessage })

  try {
    const response = await fetch(new URL('/rest/v1/rpc/my_profile_area', url), {
      method: 'POST', headers: { authorization, apikey: key, 'Content-Type': 'application/json' },
      body: '{}', redirect: 'error', signal: AbortSignal.timeout(5000),
    })
    if (response.status === 401 || response.status === 403) return send(res, 403, { message: 'An active account is required.' })
    if (!response.ok) return send(res, 503, { message: fallbackMessage })
    const profile = await response.json() as Partial<Area> & { role?: string }
    if (!profile.barangay_id || !profile.barangay_name || !profile.municipality || !profile.province) {
      return send(res, 409, { message: 'Your account needs an assigned barangay before a forecast is available.' })
    }
    const area: Area = {
      barangay_id: profile.barangay_id, barangay_name: profile.barangay_name,
      municipality: profile.municipality, province: profile.province, region: profile.region ?? '',
    }
    const cached = cache.get(area.barangay_id)
    if (cached && cached.expires > Date.now()) return send(res, 200, cached.value)
    const result = await loadForecast(area)
    if (cache.size > 100) cache.clear()
    cache.set(area.barangay_id, { value: result, expires: Date.now() + 10 * 60_000 })
    return send(res, 200, result)
  } catch {
    return send(res, 503, { message: fallbackMessage })
  }
}

export default withApiMiddleware(weather, fallbackMessage)
