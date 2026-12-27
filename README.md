# SafarPilot

Static, browser-first Islamic family travel planner for GitHub Pages.

## Setup

1. Publish `index.html`, `style.css`, and `app.js` to the root of a GitHub Pages repository.
2. Open the site and create or unlock a local family profile.
3. Add an OpenRouter API key only if you want the AI Co-Pilot. Location search, Google Maps links, and weather work without a user-supplied API key.

## Free services (no Google Maps API key)

- **Location autocomplete and geocoding:** Photon (`photon.komoot.io`) using OpenStreetMap data. Search suggestions are debounced, stale requests are cancelled, and selected coordinates are reused when planning. Photon’s public demo server is intended for occasional searches and has no availability guarantee; extensive use may be throttled.
- **Maps and directions:** Google Maps URLs open searches and directions in Google Maps without a Google API key, Cloud project, or billing account. The app does not call Google Places or Google Geocoding APIs and does not claim its search suggestions are Google data.
- **Weather:** Open-Meteo daily forecast, high/low temperatures, weather code, and precipitation probability in Fahrenheit. Its free API requires no key for non-commercial use; forecast dates beyond 16 days use seasonal planning defaults. Attribution is provided in the app.
- **Driving routes:** OSRM public routing service.
- **Prayer times:** Aladhan API.
- **Nearby places:** OpenStreetMap Overpass API.
- **AI Co-Pilot:** Optional OpenRouter key supplied by the user.

## Notes and fair use

This is a zero-key static configuration, not a promise that third-party public services have guaranteed uptime or unlimited capacity. Photon’s public demo asks for occasional use only. If SafarPilot grows to substantial traffic, host a Photon instance or choose a provider with an appropriate service agreement. Open-Meteo’s free endpoint is for non-commercial use and is subject to its published limits and attribution requirements.

Profiles and trips are stored locally in the browser. No Google Maps API key or billing setup is required.
