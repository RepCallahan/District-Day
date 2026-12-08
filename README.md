# District Day Planner (Trello Power-Up, v7b)

Status in the lower left: **Saved to Google** when the Apps Script is connected; **Not connected — saved in this browser only** (with a Settings link) until you paste the Web App URL. The revision number stays internal and is not shown.

Once the Web App URL is connected, Settings shows only **Connected to Google** and a **Change connection** button. Changing the URL requires a confirmation and does not take effect until a new URL is saved successfully. The URL itself is not shown.

The Power-Up icon is a clean car glyph in navy `#1b365d` (no burgundy). In Trello admin, the listing icon is `https://repcallahan.github.io/District-Day/img/icon-192.png`. The board button uses the same absolute-URL pattern as Office Hub (`light` = navy `img/icon-light.svg` for light headers, `dark` = white `img/icon-dark.svg` for dark headers).

On open, a loading screen (the Office Hub seal and ring) stays up until the first Google load finishes. After that, the planner refreshes from Google automatically on focus and about every minute while idle — it will not overwrite a day you are mid-edit, and those background refreshes do not show the loading screen again.

The Itinerary page has a day picker at the top: pills for upcoming saved days (today or later), each with the date and a Draft or Finalized tag. It defaults to the next upcoming day. Turn on **Past days** to see earlier itineraries. Choosing a day updates the map, timeline, and summary. This is only a view — it does not change the day you have open for editing, and nothing in Google storage is migrated.

The itinerary map is a real basemap (Leaflet with OpenFreeMap Liberty, which has an Apple Maps-like look, no API key, no Google tiles). CARTO Voyager now requires a key, so it is not used. The route is drawn in Apple-blue with numbered navy pins.

The sample-day buttons and the “Reload from Google” button are removed; refresh is automatic.

Plan a day of district meetings and travel for Rep. Callahan, AD35. This folder is meant for a **new** GitHub repository (`repcallahan/District-Day` is the recommendation) and GitHub Pages. It is not part of the Office-Budget repo.

The matching Apps Script is a **separate** file: `District-Day-Script-v1.gs` (with `District-Day-Script-v1-appsscript.json`). Create its own Apps Script project. Do not paste it into the Office Hub or Office Budget script.

A short setup guide is in `District-Day-Setup-v1.md` / `.pdf` (same folder as this zip, or next to it when you unpack the install package).


## New in v6: clerk PDF in the office's clerk format

- **Clerk PDF and Print clerk sheet** now match the District Day Agenda the office has sent the Assembly Chief Clerk before: "Around the 35th District Day Agenda" header, the gold "Around the 35th District Days" seal, "Representative Calvin Callahan District Day Agenda" title, the date with ordinal, bold time ranges with "Title - Address", round bullets for descriptions, lunch shown as "Break for Lunch", and "#Aroundthe35th" footer. Times New Roman style, black text.
- **Staff itinerary PDF** uses the same logo and format; its information is unchanged.
- New files: `js/pdf-v6-ClerkFormat.js` (the generator) and `js/clerk-fonts-logo-v6.js` (fonts and seal). `js/pdf.js` stays in the repo but is no longer loaded. Each PDF is about 0.2 MB.

## New in v7: drag-and-drop day plan

- **Day plan** is one list: **Start** pinned first, **End** pinned last. Add any number of **Meetings**, **Charging stops** (30 min default, custom length, optional location; blank = stays at the previous place, no extra drive), **Lunch** and **Breaks** (custom lengths, optional start time).
- **Drag the ⠿ handle** to change the order (mouse, iPad and phone touch). Drive times and the schedule recalculate. Out-of-order meetings are allowed and show the red late warning.
- **Collapsible cards:** Save folds a card into one line; the chevron opens or folds it; tap a folded line to edit. Collapse all / Expand all. Folding is screen-only (not saved).
- **Start/End:** Home, Park and ride, saved places, or **Custom address…**. A custom address can be named and saved; saved places show in both dropdowns and in Settings (remove there).
- **Tesla settings removed** (battery, range, charger data, Vehicle card). Old stored values are left in place, unused. Old Tesla days keep their automatic charging until "Use my own charging stops" is clicked.
- Staff PDF: no Vehicle line; charging stops shown. Clerk PDF: charging stops never appear. Calendar file: charging stops included.
- Storage is additive only: optional `day.order`, `day.charges`, `day.startCustom`, `day.endCustom`, `settings.places`. Days without `day.order` are placed exactly as in v6.

- **v7b PlaceNames:** Finalize also sends the Start/End place name, coordinates and a custom flag in the summary (additive fields: `startLabel`, `endLabel`, `startAddr`, `endAddr`, `startLat`, `startLon`, `endLat`, `endLon`, `startCustom`, `endCustom`) so the phone can show a saved place by name with correct map pins.

## What this Power-Up does

- Plan Day is a list of saved days. Open / Edit a day, then Save to return to the list.
- Meetings (title, description, what to wear, address, arrive-by, duration, staff-only notes) and lunch or other breaks (type, start time or after a meeting, duration, optional location or note).
- Start and end: Home (N9048 Fox Farm Road, Tripoli, WI 54564, pin 45.4434, −90.0220), the American Center park and ride, a saved place, or a custom address (v7).
- Charging stops are added by hand in the Day plan (v7). Older days saved with Tesla keep their automatic DC fast charging stops until switched to manual.
- Finalize is available any time. It builds a clerk PDF (time, title, description, location only — no breaks), a staff itinerary PDF (everything, including breaks, drives, chargers, attire, and notes), and a calendar file (America/Chicago). When Google storage is connected, the finalized day is also written to the script’s Sheet and the files are saved in Drive under `District Day/YYYY/date/`.

## What is not in these files

- No Trello key or token. Do not add one. The Power-Up runs inside Trello and does not need them.
- The Apps Script Web App URL is pasted in Settings and stored on the Trello board (board-shared pluginData). It is not in the code.
- No email sending.
- The Office Hub phone app is Phase 2. This script already has the phone-ready endpoints (finalized-day feed, read-only day fetch, arrival check-ins, and a Time Off contract stub).

## Files

- `index.html` — Trello iframe connector (this is the URL you give Trello).
- `planner.html` — the planner (opens from the District Day board button).
- `settings.html` — Power-Up Settings popup (paste the Web App URL).
- `manifest.json` — name, icon, and capabilities for Trello admin.
- `css/`, `js/`, `img/` — Office Hub family styling, routing engine, PDFs, and icons.
