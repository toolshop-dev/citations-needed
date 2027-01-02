# Citations Needed: design spec

This document is for a design tool or a design agent generating the screens for Citations Needed. It sets out what each screen is for, what it contains, how it behaves and what states it has. It does not set visual direction (colour, type, spacing, component style). Apply the design system and direction you have; where this spec and a visual choice conflict, this spec wins on structure and content.

## 1. What the product is

Citations Needed turns a rough argument into a set of claims. Each claim is tagged with what it still needs: a statistic, a source, a counter-argument, an assumption, or a logic gap. For each flagged claim, the app recommends real academic reading from a catalogue. It guides research; it does not do the research, and it never invents a work.

Two people use it. Both are invited; there is no sign-up. The app is for research and writing, so the tone is calm, serious and unhurried. It should feel like a working tool for reading and thinking, not a dashboard.

## 2. Principles that shape every screen

1. **The argument and its claims are the main working surface.** Reading is secondary. It opens beside the claims and never replaces them.
2. **Progress is shown on the object being worked on.** Structuring shows on the argument card. A search shows on the claim that asked for it. There is no global spinner and no modal blocking the page.
3. **Long text starts collapsed.** The argument text, abstracts and provenance all start collapsed and expand on request.
4. **Provenance is always available, never first.** It sits behind a collapsed section on a bookmark.
5. **Nothing is lost on navigation.** Opening and closing a reading pane, or moving to bookmarks and back, returns the user to the same claim with the same tree state.
6. **The argument is read-only while structuring runs.** The user can see it but not edit it until the run finishes.

## 3. Objects and how they relate

- **Argument.** One source text and its claim tree. A user has many. Reached from the Arguments list.
- **Claim.** Belongs to one argument. Reached only inside that argument's view. Shows its evidence type, note and recency in place.
- **Reading.** Belongs to one claim. Produced by that claim's "Find reading" action. Shown beside the claim tree. Reopening a claim's reading shows the last result without searching again, unless the user asks for a new search.
- **Work.** A catalogue record. Reached from a reading result, a bookmark, or a cross-reference. Works are not browsed on their own.
- **Bookmark.** Belongs to one user and is saved from one reading result. Reached from the Bookmarks view and from the reading result it came from.

## 4. Top-level navigation

A header is present on every screen, height about 60px, with:
- the product name on the left, the compact lockup (24 px mark and Source Serif 4 wordmark, as an SVG), which returns to the Arguments list;
- on the right, three destinations in one style: **Arguments**, **Bookmarks** and **Settings**, with 24 px between them. The bookmark count is a small chip beside Bookmarks.

Each destination is a 40 px link box with 9 px side padding, a 6 px radius and a 7 px gap, with a 14 px label on desktop. The current destination is bold in the accent ink. The others are medium weight in the muted ink, Settings included. Hover adds the active wash and the accent ink, and on the Bookmarks chip it switches the chip to the selected wash. Keyboard focus is a 2 px accent ring drawn inside the link, so nothing moves.

The pen's Navigation interaction states specimen shows 13 px labels; the header follows the App header node at 14 px, pending a decision.

On a phone width, the destinations collapse into a Menu button with the same three items.

Destinations:
1. **Arguments.** The list of the user's arguments, and the way to start a new one.
2. **Argument.** One argument: its text, its claims, and any open reading pane.
3. **Bookmarks.** The bookmark list and the detail for the selected bookmark.
4. **Settings.** Model and effort for each stage.

Opening **Argument** from the list goes to the argument view directly, not to a separate screen.

## 5. Screens

### 5.1 Arguments list

Purpose: find an argument, or start a new one.

Contents:
- A primary "New argument" action.
- A list of arguments, most recently changed first. Each row shows: a title (the first line of the argument text, truncated to one line), the number of claims, the number of flagged claims, the number of bookmarks made from it, and the date last changed.
- The list is empty for a new user.

States:
- *Empty:* a short line saying there are no arguments yet, and the "New argument" action.
- *Loading:* the list's rows as placeholders.
- *Error:* a line saying the list could not load, with a retry action.

### 5.2 New argument

Purpose: paste or write an argument and start structuring it.

Contents:
- A large text input with a single send control. The input grows with its content up to a maximum height, then scrolls.
- Helper text under the input, short: "Paste or describe an argument. Rough is fine."
- Submitting with Enter (Shift+Enter for a new line) or the send control starts structuring.

Behaviour: on submit, the input becomes the argument view (5.3). The argument card animates from the input's position into the card's place. The input is read-only during structuring.

States:
- *Empty input:* the send control is disabled. If the user submits anyway, a line says to write something first.
- *Error:* if the run fails, the argument view opens with the error on its claims area and a "Try again" action.

### 5.3 Argument view

Purpose: read the argument and work through its claims.

Layout: a single main column, up to about 900px wide. On desktop, the reading pane opens to the right of the main column and pushes the column narrower. On phone width, the reading pane opens as a full-width screen with a clear close action.

Contents, top to bottom:
1. **Argument card.** The argument text, collapsed to about seven lines, with a "Show full argument" toggle. When structuring is running, a progress indicator shows on this card only, and the card's text is read-only.
2. **Claims label.**
3. **Claim tree.** Described in 5.4.
4. A status line under the claims label, showing the count after structuring ("9 claims. Open a claim to see its detail, then Find reading on a flagged one.") or the current progress.

States:
- *Structuring:* the card shows progress; the claims area shows "Structuring…" and the tree is not yet drawn.
- *Ready:* the tree is shown.
- *No claims found:* a line saying no claims were found, with a suggestion to add more detail. The argument text stays visible.
- *Error:* the claims area shows what went wrong in plain words, with a retry action. The argument text stays visible.

### 5.4 Claim tree

Purpose: show the argument's claims, one level, with what each one needs.

Each claim is a row in one flat list. There is no nesting and nothing collapses.

Each claim shows:
- the claim text, in full;
- an **evidence chip**, one of: *Statistic needed*, *Source needed*, *Counter-argument*, *Assumption*, *Logic gap*, *Holds as stated*. Each has its own colour, but the chip always shows the label as text, so meaning does not rely on colour;
- when present, the **note** (the reason the claim is flagged), shown in smaller text below the claim;
- when present, a **recency line**: "Needs recent sources", or "Foundational reading is fine". Claims with no recency preference show nothing.
- a **Find reading** action, shown only on flagged claims (every evidence type except *Holds as stated*).

Behaviour:
- Selecting a claim with Find reading opens the reading pane for it.
- The selected claim is marked, so the user can see which one the reading pane belongs to.
- Expanding or collapsing a claim never closes the reading pane.

States:
- *A claim with a reading already found:* the claim shows a small marker, such as "Reading saved", so the user knows the search has been run.
- *Searching:* the claim's Find reading action is replaced by a progress label on that claim, such as "Searching…".

### 5.5 Reading pane

Purpose: show the recommended reading for one claim.

Contents, top to bottom:
1. A label "Reading" and a close control, top right. Escape also closes the pane.
2. The claim text as the heading. On phone the claim is the page title instead, under the masthead "Argument > Reading".
3. The evidence type, then the recency on its own line, when the claim has one.
4. A rule.
5. While a search runs: the status line for the current step ("Planning searches…", "Searching OpenAlex…", "Choosing the best matches…"), then a one-line explanation, then the three steps. A completed step has an accent tick. On error: the error message, in 14 px, with "Try again".
6. The hint: "Results come from the OpenAlex scholarly index. To check access, search for the work or terms in:", with "Royal Holloway LibrarySearch" as a link on its own line below it.
7. Once results are in: with one or more results, the match count ("2 matches", bold accent) and a "Search again" action on one row, then up to five result cards (5.6), then any note and the fallback list (5.7). With no results, "Search again" sits under the rule, left-aligned, ahead of the hint, and there is no match count.

Behaviour:
- Opening the pane for a claim with a saved reading shows the saved result at once. A "Search again" action runs a new search.
- Closing the pane keeps the claim tree as it was.
- If the user opens a different claim's reading while a search is running, the earlier search stops and is not shown.
- On phone the reading takes the page under the app header: the masthead reads "Argument > Reading" with the claim as its title, and "Argument" returns to the argument.

States:
- *Searching:* the status line shows the current step, and the results area is empty. No "Search again" shows.
- *Results:* result cards in order.
- *Few matches (fewer than two):* the results shown, then a note, "Few strong matches. Try these by hand.", and the fallback list.
- *No matches:* "Search again" under the rule, then the hint, then a note, "No strong matches. Try these by hand.", and the fallback list.
- *No OpenAlex records matched:* "Search again" under the rule, as for no matches, then a note saying so, with the fallback list.
- *Error:* the error message names what went wrong in plain words, above the hint, with "Try again". No "Search again" shows.

### 5.6 Result card

Purpose: one recommended work, with the reason it was chosen.

Contents, top to bottom:
1. **Title.** A link to the work, opening in a new tab. If the work has no link, the title is plain text.
2. **Metadata line.** Type, authors (up to four, then "et al."), year, venue, and citation count, separated by middots. Missing parts are left out, not shown as "unknown".
3. **Reason.** One sentence, from the selection step, on why this work fills the gap.
4. **Access label.** "Open access (follow the link to the free copy)" in a positive style, or "Publisher page (check your access)" in a quieter style.
5. **Also surfaced for.** When the same work was also found for other claims in this argument, a note listing them, for example: "Also surfaced for 2 other claims: ...". Hidden when there are none.
6. **Bookmark action.** A bookmark icon toggle (lucide Bookmark, 18 px, accent): outline when not saved, filled when saved. Its accessible name is "Bookmark: <title>", or "Remove bookmark: <title>" when saved. The state is visible without opening anything else.

### 5.7 Fallback list

Purpose: give the user search links when the catalogue found too little.

Contents: a heading-style note, then the search strings as plain lines, not a bulleted list. Each string is a link to a web search for it, opening in a new tab. Shown only when the reading step has fewer than two suitable results.

### 5.8 Bookmarks view

Purpose: review and organise saved readings.

Layout: two columns on desktop. A left column, about 300px wide, lists bookmarks. The right area shows the selected bookmark's detail. On phone width, the list is one screen and the detail is another, with a back action.

Left column, each bookmark row:
- the work title;
- authors and year;
- "For: " followed by the claim text, truncated to one line.
- The selected row is marked.

The bookmark list has filters: by argument, by claim, by evidence type, and by date (saved). Filters sit above the list and can be combined. A "Clear filters" action appears when any is set.

Above the filters, an "Export all bookmarks" action downloads every bookmark, whatever the filters show, as one JSON file with each bookmark's status, notes and provenance. It is absent when there are no bookmarks.

Right area, bookmark detail, top to bottom:
1. Title, as a link.
2. Metadata line and access label, as on the result card.
3. "Bookmarked for:" and the claim text.
4. **Status.** A control with four values: *To read*, *Read*, *Used*, *Rejected*. Default *To read*.
5. **Abstract.** Collapsed to about five lines, with a toggle. If there is no abstract: "No abstract was returned for this record."
6. **Notes.** A list of dated notes, newest first, each with a delete action. Below the list, a note input and an "Add note" action.
7. **How this was found** (provenance). A collapsed section, closed by default: its trigger shows a `›` when closed and a `⌃` when open. When opened it shows, in this order: why it was recommended; the claim's path from the top of the argument; the evidence type and recency, as their labels (e.g. "Statistic needed · Needs recent sources"); the gap note; the sub-claims sent as context; the search queries; the candidates the selector saw, with a "Chosen" chip on the ones it chose; the effort used at each stage, with no model names (e.g. "Search planning: Low · Selection: Medium"); when it was saved, as "12 Mar 2025"; the argument text as it was at the time, collapsed inside this section behind the same `›` control; and cross-references (5.9).
8. A "Remove bookmark" action at the bottom of the detail, not at the top.

States:
- *No bookmarks:* a line saying so, and how to make one: "Open Find reading on a claim, then bookmark a result."
- *No bookmark selected:* "Select a bookmark to see its details and notes."
- *Filtered to nothing:* "No bookmarks match these filters." with "Clear filters".

### 5.9 Cross-references

Purpose: show where else a work and a claim appear.

Contents, inside the bookmark detail's "How this was found" section:
- "Surfaced for N claims:" and a list of the claims, each marked as selected or not, and the current bookmark's claim marked as "this bookmark".
- "Also bookmarked for:" and a list of the other bookmarks of the same work. Each item opens that bookmark.

Also, from a result card (5.6), the "Also surfaced for" note links to the same information.

### 5.10 Settings

Purpose: choose the model and effort used at each stage.

Contents:
- A short description: "These choices apply to new runs. Each run records the choices it used."
- Three rows, one per stage: **Structuring**, **Search planning**, **Selection (reads abstracts)**. Each row has a model control and an effort control.
- Model options: the three models offered by the configured provider.
- Effort options: *Low*, *Medium*, *High*.
- Defaults: Structuring low, Search planning low, Selection medium.

Behaviour: changes apply at once and are saved for the user. No save button.

## 6. Shared components

- **Header** (section 4).
- **Evidence chip.** Label as text, colour as a secondary cue.
- **Button.** Three variants: primary (one per screen at most), secondary, and text/ghost for inline actions such as Find reading, Bookmark and Close.
- **Status line.** A single line under a heading, for progress or errors. Errors read in the error style and name the problem in plain words.
- **Collapsible section.** A label and a disclosure control. Used for long text and for provenance.
- **Result card** (5.6), **bookmark row** (5.8) and **claim row** (5.4).
- **Input.** A text area for argument text, grown to content, and a short single-line field for notes.

## 7. Content and tone

- Use plain words. Say "Find reading", not "Retrieve scholarly records".
- Errors say what happened and what to do: "Could not find reading: the catalogue did not respond. Try again."
- Empty states say what the user can do next.
- Don't use "AI", "model" or "LLM" in user-facing text. The settings screen is the only place model names appear. Bookmark provenance shows the effort each stage used, and never the model: the model is stored with the bookmark but not shown.
- Numbers are shown as digits with their noun: "9 claims", "2 other claims".

## 8. Responsive behaviour

- Designs are shown at a desktop width and a phone width (about 390px).
- At phone width, the argument view and bookmark view each use one column. The reading pane and the bookmark detail open as full screens with a back or close action.
- No horizontal scrolling at any width. Long text wraps.
- Side gutters are at least 16px at phone width.

## 9. Accessibility

- Every control can be reached and operated by keyboard.
- Escape closes the reading pane.
- The evidence chip's text carries its meaning; colour is never the only cue.
- Expandable claims and collapsible sections announce whether they are open or closed.
- Focus moves into the reading pane when it opens and returns to the claim that opened it when it closes.

## 10. Motion

- The argument card moves from the input's position into the card's place when structuring starts. Short and smooth.
- The reading pane slides in and out. It pushes the claim tree aside rather than covering it.
- Progress indicators are small and sit on the object they belong to.

## 11. Open questions for the design

These need a decision during design. Propose one for each and mark it as a proposal.

1. How the argument title appears in the list. The spec uses the first line of the text, but a short editable title may be better.
2. How the reading pane looks on a wide screen when the claim tree is also wide. Confirm the pane's width range.
3. Whether the bookmark status control is a segmented control or a select.
4. Whether notes need timestamps shown at all, or only on hover.
