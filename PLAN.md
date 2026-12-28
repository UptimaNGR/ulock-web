# UI revamp: clean and simple

**Goal:** a calm two-screen app. Login, then the vehicle on a map with one small panel.

**Approach:** restyle inside the existing Vue 2 and Vuetify 2 app. A framework migration was ruled out as unnecessary for two screens.

## Decisions
- Layout: top bar, map filling the rest. The panel is a left column on desktop and sits under the map on phones, so it never covers the map.
- One font (Figtree), neutral greys, one blue taken from the logo and darkened so white text on it is readable.
- Engine switch: commands and triggers stay exactly as they were (user decision).
- The switch is hidden for non-MQTT accounts, where it does nothing, and disabled while disconnected, when it was previously not on screen.

## Tasks
- [x] App shell, theme and font
- [x] Login
- [x] Home: map, panel, account menu
- [x] States: loading, connecting, live, offline, failed, no location
- [x] Lint, build, and check in a browser with a fake API and fake broker
- [x] Confirm engine commands match the old version

## Review
Lint and build pass. Old and new builds were compared in Chrome with a fake API and fake broker, never the real ones.

| Last saved command | Sent on page load (old / new) | Sent on tap (old / new) |
| --- | --- | --- |
| `ON` | nothing / nothing | `OFF` / `OFF` |
| `OFF` | `OFF` / `OFF` | `ON` / `ON` |
| none | `OFF` / `OFF` | `ON` / `ON` |

Also checked: live update, offline, retry, no location, history failure, non-MQTT account, login errors, logout, and layout at 390, 800 and 1440px.

Not checked: the real API, broker, vehicle, or the production Google Maps key.

# Status, refresh and stops

Uses only what `GET /data` returns today (position, speed, saved time). No backend changes.

- [x] Vehicle status, with a "No update for" warning after 2 hours
- [x] Refresh every 30 seconds for non-MQTT accounts while the tab is visible. Engine state is never refreshed, because that would trigger the engine watcher.
- [x] Load up to 1,000 points, and mark stops of 5 minutes or more within 60 metres

The calculations are in `src/utils/track.js`. Times are when the server saved each point, so data a tracker sends late can distort durations and stops.

# Design review before pushing

Reviewed against Apple's Human Interface Guidelines and WCAG 2.1 AA. No Apple design skill was installed.

- [x] Account menu works from the keyboard and closes with Esc
- [x] Engine switch shows keyboard focus, and its disabled state is easier to see
- [x] Controls are at least 44px tall
- [x] A phone on its side keeps the panel beside the map

Open: engine commands are sent without confirmation or proof of delivery, which was left as is by user decision.

# Map improvements

- [x] The map follows the vehicle until the user drags, uses arrow keys, opens a stop or views the whole route. "Recenter" resumes following.
- [x] "Whole route" fits every loaded point on screen
- [x] The marker is an arrow while moving and a dot otherwise, and glides between nearby updates (it jumps when reduced motion is on)
- [x] Map or satellite, remembered on the device. The plain map is now the default.

The map lives in `src/components/VehicleMap.vue`.

# Readable routes

Real data showed fan-shaped scribbles: old points sent late were joined to new ones, and every journey was drawn at once.

- [x] Split points into tracks by distance, so mixed-up points are not joined. Gaps over 1.5 km are left open.
- [x] Show only the last trip by default, with "All trips" for the rest
- [x] Work out status, stops and direction from the vehicle's own track

Proper fix, not done: return `event_at` from `GET /data` and sort by it. Until then the newest saved point can be an old position.

# Trip figures and distance tracked

**Why:** the app looked bare. Customers get useful numbers from readings the tracker already saves.

**Design:** `GET /data` also returns `event_at` and `metadata`. The app works out the figures.
A summary endpoint was the alternative. It suits weekly reports, but is more than this needs.

- [x] Order points by the tracker's own time. Points without one keep the distance-based separation.
- [x] Last trip: distance, time, average and top speed
- [x] "Distance tracked", not "Odometer": the tracker's count may not match the dashboard
- [x] "Parked" and "Idling" from ignition, and a warning when the tracker battery is under 20%

Trip distance is the odometer difference in metres. If that is missing, or less than half or more than twice the route's length, the route's length is used and marked "about".
Time and average are hidden without real times. Deploy `ulock-backend` first.

Not checked against real data: that the odometer is in metres, and the time zone of `event_at`.
