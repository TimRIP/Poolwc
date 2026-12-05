Pool Offline v14 — Per-place pool routes

Install: Upload this ZIP to the Deploys page of your EXISTING Netlify site, not Netlify Drop's new-site page. Load the app online before testing in airplane mode.

Back up your current local tournaments (Export JSON) BEFORE upgrading.

NEW TOURNAMENT BUILDER
- Each pool lists every finishing place: Place 1, Place 2, etc.
- Choose Eliminated or Progress to any configured LATER stage independently for each place.
- Stage player counts aggregate routes from every earlier stage and every pool. A stage with no incoming players is skipped.
- A stage receiving exactly one player is invalid in this prototype (matches require at least two).
- The current stage automatically advances when all its pools are complete.
- Players routed directly to later stages are retained and merged with qualifiers coming from intermediate stages.
- After results, Stages displays player-by-player destination selectors. Assignments may be changed without changing the configured destination totals, including resolving ties.
- Swiss and Multi Pot alone use rounds.

IMPORTANT
- Per-place routing is available for NEW tournaments created with v14. Existing saved tournaments continue using their original planned-stage format.
- The offline engine remains an approximation of the server version, especially Swiss tie-breaks and advanced Multi Pot/wildcard logic.
- Do not use for a critical tournament until you have tested your chosen stage format and routing on your own phone.
- Both Android and iPhone continue to use local IndexedDB; it does not automatically sync with SQL Server.

Tests performed: JavaScript syntax verification, multi-stage routing engine tests (including direct later-stage routes and empty-stage skipping), archive integrity. Full phone browser test not performed.
