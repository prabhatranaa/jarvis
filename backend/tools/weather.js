/**
 * weather.js
 * Real weather lookups via Open-Meteo (https://open-meteo.com), which is
 * free and requires no API key. Two network calls: geocode the place
 * name to coordinates, then fetch the current forecast for those
 * coordinates. Never invents data — if either call fails, it throws so
 * the caller can tell the model/user the tool failed rather than
 * fabricating a forecast.
 */

const WEATHER_CODES = {
  0: "clear sky",
  1: "mainly clear",
  2: "partly cloudy",
  3: "overcast",
  45: "fog",
  48: "depositing rime fog",
  51: "light drizzle",
  53: "moderate drizzle",
  55: "dense drizzle",
  56: "light freezing drizzle",
  57: "dense freezing drizzle",
  61: "slight rain",
  63: "moderate rain",
  65: "heavy rain",
  66: "light freezing rain",
  67: "heavy freezing rain",
  71: "slight snow fall",
  73: "moderate snow fall",
  75: "heavy snow fall",
  77: "snow grains",
  80: "slight rain showers",
  81: "moderate rain showers",
  82: "violent rain showers",
  85: "slight snow showers",
  86: "heavy snow showers",
  95: "thunderstorm",
  96: "thunderstorm with slight hail",
  99: "thunderstorm with heavy hail",
};

async function geocode(place) {
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
    place
  )}&count=1&language=en&format=json`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Geocoding request failed (${res.status})`);
  const data = await res.json();
  const hit = data && data.results && data.results[0];
  if (!hit) throw new Error(`No location found for "${place}"`);
  return {
    name: [hit.name, hit.admin1, hit.country].filter(Boolean).join(", "),
    latitude: hit.latitude,
    longitude: hit.longitude,
  };
}

async function getWeather({ location }) {
  if (!location || !String(location).trim()) {
    throw new Error("A location is required to look up the weather.");
  }
  const place = await geocode(String(location).trim());
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}` +
    `&longitude=${place.longitude}` +
    `&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m` +
    `&daily=temperature_2m_max,temperature_2m_min` +
    `&timezone=auto`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Weather request failed (${res.status})`);
  const data = await res.json();
  const c = data.current || {};
  const daily = data.daily || {};

  return {
    location: place.name,
    temperatureC: c.temperature_2m,
    feelsLikeC: c.apparent_temperature,
    humidityPct: c.relative_humidity_2m,
    windSpeedKmh: c.wind_speed_10m,
    condition: WEATHER_CODES[c.weather_code] ?? "unknown conditions",
    highC: daily.temperature_2m_max ? daily.temperature_2m_max[0] : undefined,
    lowC: daily.temperature_2m_min ? daily.temperature_2m_min[0] : undefined,
    timezone: data.timezone,
    source: "Open-Meteo",
  };
}

module.exports = { getWeather };
