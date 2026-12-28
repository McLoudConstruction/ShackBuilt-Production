# Import a past meeting

Meeting screen > Import a past meeting PDF (admins). The app reads the PDF on your device, shows what it found for you to correct, then saves it to meeting history. No setup, no API key, and the file isn't uploaded or kept.

## What it reads
Typed production meeting sheets in the app's layout (`src/pdf.ts`, and the earlier boxed version of it). Scans, photos and other layouts are rejected. If `src/pdf.ts` changes its font sizes or labels, update `src/importParse.ts` too.

## Current jobs
"Also update current jobs" (on when the PDF is newer than every closed meeting) creates missing jobs, adds open items as Assignments, and fills blank PM, finish date and status. It never replaces what's already entered.

An admin can delete an imported meeting from history. Jobs and items it added stay.
