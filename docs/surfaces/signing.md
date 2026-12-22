# Signing surfaces

Mode: Operate. Staff prepare official PDFs at a desk; recipients review them at a desk or on phones in ordinary daylight. Extend the existing FC palette, Public Sans typography, restrained borders and existing buttons.

## Direction contract

THESIS: Make the person responsible for each signature and the next action visible. Self-signing stays a short local task; invitations expose the extra steps they require.

OWN-WORLD: Existing green brand actions, muted document workspace, neutral paper previews, accessible form labels and existing dialog conventions. No new visual system.

STORY: Choose who signs, upload/prepare, assign recipients, optionally place fields, review, send, track. Recipients verify their mailbox, review every page, preview their signature and explicitly finish.

FIRST VIEWPORT: Sign PDF opens with two clearly labelled choices above the uploader. Request preparation places recipient controls beside a readable PDF with page navigation; narrow screens stack controls and paper. The primary action follows required inputs, with errors beside the task.

FORM: seed: none (pinned), extending the user's “I'm the only signer, other people will sign” brief and the existing FC PDFDock interface.

FINISH: "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"


## Finish review

Independent Impeccable finish reviewer: **ship**, scoped to the local signing extension. Seven supplied desktop/mobile captures were inspected. Incumbent components, palette and hierarchy were preserved; no additional blocking authorization, state or concurrency defect was established. The known phone-capture copy issue was corrected to distinguish local PDFs from centrally stored recipient requests. No new shipping raster assets, new visual world, DESIGN.md rewrite or automated detector. Native browser captures include DevTools framing on mobile. Live external delivery, physical iOS/Android capture, a full keyboard/screen-reader walkthrough and complete error-state captures remain deployment validation work.

## Optional field placement

Review & send is the primary action after valid recipients. Signature fields is
explicitly optional; review identifies recipients who choose their own positions.
Unassigned recipients can tap/click the PDF, adjust or remove positions, preview
the signature and confirm before finishing. The PDF displays only the signature
image, without a printed signing date. Keep the existing palette and controls.

Signature boxes move by dragging and resize from a small round corner dot. The
visible dot stays 12px at small signature sizes; a transparent 44px target makes
it easier to grab. Arrow keys provide keyboard movement and resizing. Suggested
recipient positions can be moved on their assigned page. Editing a position resets
signing consent. Activity history remains unchanged.
