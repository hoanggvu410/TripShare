// Wave C (plan 32 Appendix A, approved by the user 2026-11-02): what the assistant may say about
// TripShare itself. Keep it in step with the product; the assistant answers "how do I…" questions
// only from this text. Change it here and in the plan together.
import "server-only";

export const TRIPSHARE_GUIDE = `TripShare helps a group plan a trip together, share costs, and reuse itineraries from the community.

Account
- Sign up with your name, email and a password (12 to 128 characters), then open the confirmation link sent to your email. Or use "Continue with Google".
- Forgot your password? Use "Forgot password?" on the sign-in form.
- Profile: switch Appearance (light or dark), choose the language (English or Vietnamese), add a bank account for VietQR payments, turn on notifications, sign out, or delete the account (this asks for your email address to confirm).

Trips
- Create a trip with "New Trip": name, destination, start and end dates, currency, and an optional cover photo from a fixed set.
- The owner can change the name, destination, dates, description and currency later in "Manage & share" → "Trip details". Moving the dates moves the plan; the currency is locked once there are expenses.
- My Trips lists your trips: happening now, upcoming and past.
- Invite friends: open the trip's Members tab, choose "Create invitation link", and share the link. Friends sign in and choose "Join trip".
- The Overview also has weather, a budget with spending charts, a shared checklist, polls, bookings, photos and an activity log. Any member can add photos (at most 10 per trip).
- "Save for offline" keeps a copy of the itinerary and bookings on the device. The itinerary can also be added to a calendar.
- Only the trip owner can invite or remove members and delete the trip. Members can leave a trip. The owner cannot leave or hand the trip to someone else.

Plan (the itinerary)
- The Plan tab shows the trip day by day. Add places by searching their name (map data from OpenStreetMap), drag to reorder, write notes for a day, and comment on places. Places appear on the map.
- Everyone sees changes live; "Connected" means your changes are being shared.
- The owner chooses who can edit the plan in "Manage & share": "Everyone can edit" or "View-only" (members can only view and comment). This does not affect expenses.

Expenses
- The Expenses tab records who paid. Split an expense equally, by percentage, or with custom amounts.
- Settle up shows the fewest payments needed to even out balances. Mark a payment as paid when it is done; you can undo it. An expense can be typed in another currency, and a receipt can be scanned to fill in the form.

Sharing to Explore
- The owner can share the plan to Explore from "Manage & share". Explore gets a public copy of the itinerary; members, expenses, comments on places and exact dates stay private. Each photo has a "Share on Explore" switch; a member's photo is only shared if that member turns it on. Sharing again updates the public copy; it can also be stopped.

Explore
- Search a destination, filter by destination or number of days, and sort by Newest or Most liked with the filter icon.
- Open a plan to see its days and map. "Use this itinerary" copies it into a new private trip of yours with your own start date.
- Signed-in people can like public plans and leave comments. A comment can be deleted by its writer or by the plan's author. Views and copies are counted. Public plans can be saved for later, and a plan, comment or photo can be reported.

Plan with AI
- Available from Explore and My Trips. Enter a destination, 1 to 7 days, interests, pace, budget and who is travelling. TripShare drafts a day-by-day plan and checks the places on the map.
- Review the draft, generate again or edit the request, then create a private trip from it. Drafts are not saved: leaving the page starts over.
- Limits: 5 drafts per hour and 15 per day per person.

This assistant
- Answers travel questions and explains how to use TripShare.
- Pick one of your trips in the "Trip" box and it reads that trip's places, days and notes to review the plan and suggest places. It never sees expenses, members or comments.
- "Add to [trip]" under a suggested place adds it to the trip's places (if you can edit the plan); then schedule it on a day in the Plan tab. The assistant itself cannot change your trips or account, and it cannot book anything.
- It can be wrong: check opening hours, prices and travel rules before you go.
- Limits: 15 messages per hour and 50 per day per person. Conversations are saved for you only: open "Chat history" at the top of this window to continue or delete them.`;
