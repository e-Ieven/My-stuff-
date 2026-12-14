# My Day

A dark, installable web app (PWA) for iPhone: daily needs tracker with daily/weekly
reminders and notifications, plus a one-tap shopping list.

## Install on iPhone

1. Serve this folder over HTTPS (GitHub Pages works: enable it in repo Settings → Pages).
2. Open the Pages URL in Safari on your iPhone 13 mini.
3. Tap Share → **Add to Home Screen**.
4. Open the app from your home screen, then tap **Enable notifications** in the banner
   (needed on iOS for reminders to alert you).

## Features

- Categories: meds, foods, exercise, activities, chores — add/delete with one tap
- Reminders: daily or weekly at any chosen time, per-item notification on/off,
  plus a master "Alerts" toggle in the header
- Shopping list tab: add items through the week, tap an item in-store to remove it (with Undo)
- Dark OLED-friendly theme, works offline after first load
- Data stored locally on the device (localStorage)

## Files

- `index.html` — UI
- `app.js` — logic, reminder engine, notifications
- `sw.js` — service worker (offline + notifications)
- `manifest.webmanifest` — PWA install metadata
