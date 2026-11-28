# Freezer
Plain HTML, CSS and JavaScript for Zebra003's household freezer inventory.

## Setup
1. In Supabase **SQL Editor**, create a query, paste `schema.sql`, and run it once.
2. Run this separate query, replacing the address with your real login email in lowercase:
   ```sql
   insert into public.freezer_members(email) values ('your-email@example.com');
   ```
   Repeat for your partner. Members share all batches. Other users have no inventory access.
3. Under Supabase **Authentication → URL Configuration**, set **Site URL** to:
   `https://zebra003.github.io/freezer/`
   Add the same URL under **Redirect URLs**. Keep the trailing slash.
4. Supabase email authentication must be enabled. The app uses email magic links and permits automatic account creation. Supabase's default email sender may restrict recipients to organisation members or have low sending limits. If delivery is blocked, configure custom SMTP in Authentication's email settings; this is separate from the freezer_members list.
5. Upload `index.html`, `style.css`, `app.js`, `schema.sql`, and `README.md` into the root of the GitHub repository. No build step or Node installation is needed.
6. In GitHub **Settings → Pages**, select **Deploy from a branch → main → /(root)**, then save.
7. Visit `https://zebra003.github.io/freezer/`, enter your allowed email, and open the emailed link in the browser where you will use the app.

The project URL and browser publishable key are already configured in `app.js`. The key is deliberately public. Never add a Supabase secret/service_role key or database password to these files. Database writes go through membership-checked SQL functions. Tables have RLS enabled and browser clients have no direct write grants.

## First end-to-end test
- Sign in and add Chicken stock, 6 bags, each 250 ml.
- Take out 1, refresh, and confirm 5 remain. Undo and confirm 6.
- Open the same batch on a second signed-in device and refresh.
- Copy the batch URL into the SUPVAN QR tool, print, and scan with the phone camera.
- Open an unknown batch URL: the new-food form should appear only after a successful inventory read.
- Try a non-member account: it must have no read or write access.

## Label convention
`https://zebra003.github.io/freezer/?id=20261128-chicken-stock`

Use YYYYMMDD-food-name with lowercase ASCII letters, numbers and hyphens. A second batch on the same day can end in `-2`. The identifier stays fixed even when the displayed name changes. Unknown codes suggest a date and name; review before saving. Each date is the user's actual freezing date, not a food safety deadline.

One unit means one bag/container/portion; the count is a whole number. Use the portion field for 250 ml, 500 g, etc. Zero-stock batches stay in the database and can be shown using Include empty batches. A new freezing date should get a new ID.

## Data and practical limits
The database is the source of truth; there is no offline write queue. Refresh reloads shared changes, as does returning to the browser tab. Writes lock the batch row and use unique request IDs to avoid lost increments; network failures may have an uncertain outcome, so refresh before retrying manually. Undo reverses a user's last saved quantity change and checks current stock. Metadata edits use last-save-wins.

Export downloads the current inventory as JSON, including zero-stock batches. Keep occasional copies. Export is not a full database backup and does not include users or change history; restore/import UI is not included in version one. No app-camera scanner is needed: QR links open through the phone's normal camera. Authentication is required before accessing batch details. After a first-time email sign-in, scan the label again to reopen the batch.

Do not rename the repository or change its hosting URL without redirecting old printed links. A custom domain can later make hosting moves easier.

## Optional freezing dates (update 2)
For an existing database, run `migrations/001-unknown-freezing-dates.sql` in the SQL Editor once; it is safe to rerun. Do not rerun the initial schema.
Check **Freezing date unknown** or clear the date when adding/editing food. Unknown dates appear as **Date unknown** and sort first in Oldest first. Known dates retain their normal order.
Unknown-date batch codes are suggested as `existing-chicken-stock` (with a numeric suffix if needed). You may use `existing-chicken-stock-1` yourself. Existing printed codes never change when editing the date.
New entries automatically record when they were added to the inventory, separately from the freezing date. Entries created before this update show **Not recorded** for that timestamp; it cannot be reconstructed reliably.

## Location levels (update 3)
Run `migrations/002-location-levels.sql` in the Supabase SQL Editor for existing databases. It preserves all batches, counts, old location text and QR codes. Do not rerun the full initial schema.
Each batch has one required Freezer, optional Drawer/shelf/basket, and optional Bag/box. A bag/box must belong to a drawer/shelf/basket. Use New freezer / New drawer / New bag to name locations; they become shared choices after saving a batch. Choices come from saved batches, including empty batches.
Drawer choices are scoped to the selected freezer. Bag choices are scoped to freezer plus drawer. Inventory filters follow the same hierarchy. Changing a parent clears the child selections. Edit details moves the whole batch without changing its count or QR URL.
Existing free-text locations remain visible until you edit a batch and assign the new fields. Filter **Location needs assigning** to find these. We do not guess which part of old text is a freezer.
