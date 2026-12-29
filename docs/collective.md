# Other minds

Open **Continuum → Guild**, or use the `#collective` link. The source field scopes one observation or promise. Other bodies remain active. Observing someone else only permits rehearsals.

## Listen and help

**Voices** reads the guild’s public roster. A contact has a repeatable bearing and tap pattern. **Hear mark** turns on sound and plays that mark. **Remember** moves the contact upward. **Mute** hides that contact and their reports here. Restore a contact under **Muted here**. These preferences belong to the source and guild in this browser. They have no effect on room moderation or another person’s access.

Membership does not establish availability. An event around a member’s world can come from a visitor. Linked members can request the last eight recorded encounters through their own guild. Activities include events in which the selected person participated, including being attacked. A missing history may mean a service is unavailable.

**Sense their grid** checks the contact’s public power margin by adding personal capacity to their substation’s share and subtracting both kinds of load. This can reveal an overload before a call arrives. The interface labels the reading as the viewer’s own observation and marks it stale after 90 seconds.

**Rehearse distress** brings three fictional voices into reach. Aster and Linn describe the same power loss. Sable reports a raid at Vale. Choose **Plan a reserve** and set aside power. Return to voices and choose **Plan relief**. A local plan does not restore supply or move a fleet. Ask the recipients to verify relief. Visiting a friendly world can delay its mining or refining submission.

For a fresh linked body listed in the roster, **Exchange a distress signal** prepares a short code for manual sharing. The player decides whether to share it outside Echo. The code is plain text and includes only a version, guild ID, source ID, cause, affected substation or home planet and creation time. It expires after 15 minutes. A recipient enters the code to view an **unverified** report. Anyone who knows the fields could write one. It never triggers an order, requests a URL or proves the sender’s identity.

Reports require a matching guild and a visible sender from its roster. Codes from muted contacts, other guilds or the future are refused. Repeated reports of the same cause at a site share one incident. Closing the panel or changing sources clears received codes. A lost link hides reports. Membership reads can lag changes by up to five minutes. Echo never reads or posts to Desktop Comms. Matrix rooms and their moderation require a separate signed-in session. A guild read session does not confer room access.

## Make a promise

**Pledges** reserves a whole number of watts or a fleet interval of 5, 15, 30 or 60 minutes. New power promises must fit the observed spare supply after other promises. Only one fleet duty can overlap on a body. Withdrawing releases the local hold immediately. A local hold cannot recall an already dispatched fleet. The energy and patrol planners consult the same per-body reservations. Rehearsals are excluded from their decisions.

The forecast divides the current shared supply among a hypothetical number of equal connections before and after one joins. Personal supply and promises remain on the current body. Where the source split is unknown, all capacity is modeled as shared. A new body needs 25 W, 75 W with a Command Ship, 575 W with one rig and 1,075 W with two. The model does not discover unknown siblings, guarantee an allocation or charge the parent for a new life. Use **Trace my supply** to inspect the energy plan.

Pledges use the browser clock. `echo.collective.pledges` retains active records and up to 80 ended ones locally. Preferences use `echo.voices.<body>.<guild>.*`. Existing private commitments can remain until expiration after a guild change. The source owner can withdraw one. Other devices cannot see the promise or enforce it.

## Weigh a replacement

**Fleet Depot** compares keeping the Command Ship home with construction and a hypothetical purchase of one combat hull. It checks compatible space, power after promises, location, visits and the current command guard. The listed work range is a difficulty scale. Building costs no Alpha. The hull needs power while forming and online.

The depot must match the guild and denomination. A quote can be blocked even if the request succeeded. Exact integer costs use the depot denomination in base units. The spending limit begins at zero. Comparisons use the player’s spendable vault balance. Inventory may overlap that balance, guild bank backing belongs to a different pool and open energy agreements show remaining escrow and expiry. Prices, limits and forecasts confer no authority. The panel has no purchase or build action. **Try a sample** uses illustrative stock, prices and funds while retaining the selected body’s fleet. Missing live readings remain unknown.

## Rehearse a campaign

**Sector Blitz** maintains a separate rehearsal for sectors 44, 127 and 999. Select an allied fleet and a destination. The number under each world is the change from redirecting that fleet alone. Toggle a miss or keep it home. Volunteer for a specific sector in rehearsal.

Rule 1 grants 100 points per distinct planet successfully raided by any current member and 200 for each eligible latest claim. The first two wins at Arc contribute only 300 combined. A rival’s win at Io leaves 100 for prior coverage. Reclaiming Io adds 200. A new uncovered destination adds 300. Failed raids leave claims alone. An ineligible successful raid clears a claim. The rehearsal assumes a scoring window and cross-guild eligibility for the planned wins. No rehearsal updates standings.

## Verification and boundaries

Run `node --test tests/collective.spec.mjs`. Fixtures exercise cancellation, expiry, report visibility and coalescing, guild transfers, claim clearance, exact prices, ownership and blocked quotes. No live orders, messages or purchases are required.

The release gate still needs a coordinated session with three people. Use different browser profiles, include a muted source and interrupt a guild connection. Ask each person to identify the sender, private fields, promised amount, affected body and consequence for replication. Check that each cause appears once and every participant can withdraw. Record whether actual recipients verify relief separately.

Source references in the neighboring structs-universe checkout include `structs-ai/api/webapp/{guild,planet-activity,analytics}.md`, `structs-ai/api/queries/{guild,player}.md`, `structs-ai/knowledge/mechanics/{contests,fleet-depot,resources}.md`, `structs-ai/knowledge/entities/struct-types.md` and `structs-ai/knowledge/infrastructure/structs-desktop.md`. The read paths use the public directory, authenticated guild history and finance, public Fleet Depot and spendable balances. Availability depends on the deployment.
