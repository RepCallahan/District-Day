# District Day Planner — setup guide

District Day is hosted as a static site on GitHub Pages and stores its data on the Callahan Office server (a Cloudflare Worker). No Google account or script is needed.

## 1. Hosting

1. The repo is `RepCallahan/District-Day`. In **Settings → Pages**, the source is the default branch and the `/` (root) folder.
2. After a merge to `main`, wait a few minutes, then visit `https://repcallahan.github.io/District-Day/`. You should see the short Trello Power-Up connector page.

## 2. Add the Power-Up in Trello

1. In Trello, open Power-Up admin for your team.
2. Create a Power-Up named **District Day Planner** (short name: District Day).
   - Iframe connector URL: `https://repcallahan.github.io/District-Day/`
   - Icon: `https://repcallahan.github.io/District-Day/img/icon-192.png`
   - Capabilities: **Board buttons** and **Show settings**.
3. Add it to the office board. A **District Day** button appears in the board header.

## 3. Connect to office storage

Open the District Day Power-Up settings on the board and connect to office storage. It is saved on the Trello board and is not in any file. Do not put keys or passwords in the repo.

## 4. Test

1. Click **District Day**, then **+ New day**, add a meeting, and **Save**.
2. Click **Finalize Day** and confirm the clerk PDF, staff itinerary and calendar file are produced.
