# District Day Planner — setup guide (v1)

This is the Phase 1 install: the Trello app and its own Google Apps Script. Nothing here is already live. You will create the GitHub repo, the script, and the Trello Power-Up yourself. The phone app comes later; the script already has the hooks it will need.

You do **not** need a Trello key or token, and you should not put one in any file.

---

## 1. Create the GitHub repo and put the Power-Up files there

1. On GitHub, create a new repository. The recommended name is `District-Day`, under the `repcallahan` account (`repcallahan/District-Day`). Keep it separate from Office-Budget.
2. Upload everything inside the Trello install folder (the contents of `district-day-trello-v1/`, including `index.html`, `planner.html`, `settings.html`, `manifest.json`, `css/`, `js/`, and `img/`).
3. In the repo, open **Settings → Pages**. Set the source to the default branch (`main` or `master`) and the `/` (root) folder. Save.
4. Wait a minute, then visit `https://repcallahan.github.io/District-Day/`. You should see a short page that says this is the Trello Power-Up connector. If that page loads, hosting is working.

The Pages address will be `https://repcallahan.github.io/District-Day/`. All `repcallahan.github.io` project sites share one origin, which is fine, but this app still has its own repo and its own script.

---

## 2. Create the Apps Script project

1. Go to [script.google.com](https://script.google.com) while signed in as the office Google account you want to own the data (the same kind of account you use for Office Hub, but **a new project**).
2. Start a new project. Name it **District Day**.
3. Delete the starter `Code.gs` content. Paste in the whole file `District-Day-Script-v1.gs`. Save.
4. (Optional) If you use clasp or a local Apps Script export, also add `District-Day-Script-v1-appsscript.json` as the project’s `appsscript.json`. Time zone is America/Chicago. If you only paste in the browser, you can skip this and set the time zone under **Project Settings**.
5. Click **Run**, choose `setup`, and authorize the script when Google asks (it needs Sheets and Drive). When it finishes, open **Executions** or **Logs**. You should see the new spreadsheet URL and the Drive folder URL.
6. `setup()` creates a spreadsheet named **District Day Data** with tabs Days, Meetings, Breaks, Legs, ChargeStops, and Events, and a Drive folder named **District Day**. Finalized PDFs and calendar files will go in `District Day/YYYY/date/`.
7. Deploy the Web App: **Deploy → New deployment → Web app**.
   - Description: `District Day v1` (or similar).
   - Execute as: **Me**.
   - Who has access: **Anyone** (even anonymous). Trello cannot sign in as you, so this is required. The Power-Up still creates a long access key and stores it on the board; the script will not talk to a board that does not have that key.
8. Copy the Web App URL. It should start with `https://script.google.com/` and end with `/exec`. Keep it off GitHub and out of the Power-Up files.

This script does not send email. Do not paste it into the existing Office Hub or Office Budget project.

---

## 3. Add the Power-Up in Trello

1. In Trello, open Power-Up admin for your team (the place you added Office Budget and Office Hub).
2. Create a new Power-Up.
   - Name: **District Day Planner** (short name: District Day).
   - Iframe connector URL: `https://repcallahan.github.io/District-Day/` (or `/index.html`).
   - Icon: use `https://repcallahan.github.io/District-Day/img/icon-192.png`.
   - Capabilities: turn on **Board buttons** and **Show settings**.
3. Add the Power-Up to the office Trello board (Callahan Office, or whichever board staff will plan from).
4. You should see a **District Day** button in the board header.

---

## 4. Paste the Web App URL in Power-Up Settings

1. On the board, open the District Day Power-Up settings (from the Power-Up menu, or open District Day and go to **Settings** in the planner).
2. Paste the Web App URL you copied in step 2.8. Click **Save and connect**.
3. You should see a short confirmation that it is connected. The URL is saved on this Trello board (shared with board members). An access key is created automatically and is never shown. There is no Trello key or token to enter.
4. If connect fails, check that the deployment is a Web App, that access is “Anyone,” and that you ran `setup()`.

---

## 5. Test

1. Click **District Day** in the board header. The planner should open.
2. Click **+ New day**. The vehicle should start as **Gas car**. You can switch to Tesla if you need charging stops.
3. Add a meeting (address and arrive-by time) and, if you want, a Lunch or Break. Click **Save**. You should return to the list of days. Open / Edit should bring the same day back.
4. Click **Finalize Day**. You can do this on any date — you do not have to wait until the day before. You should get three files: the clerk PDF (meetings only: time, title, description, location), the staff itinerary PDF (the full day, including breaks), and a calendar file in Central Time.
5. In Google Drive, open the **District Day** folder. You should see a year folder, then a date folder, with those three files. In the **District Day Data** spreadsheet, the Days tab should show a finalized row, with meetings and breaks on their tabs.

If something is missing, confirm Pages is serving `index.html`, the script is its own project, and the Web App URL in Settings is the `/exec` link from that project.

---

## Later (not part of this install)

Phase 2 is the Office Hub phone app. This script already has a finalized-day feed, a read-only day fetch, arrival check-ins, and a Time Off stub so that work can start without changing the script’s contract. Time Off itself stays on the Office Hub script for now.
