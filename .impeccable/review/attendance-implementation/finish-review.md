## verdict

1. **Resolved — clock-axis legibility.** The updated `jornada-user-870.png` shows separated 06:00, 12:00 and 21:00 labels with the full clock range and attendance bars retained. Desktop captures retain the denser scale; `jornada-mobile-bar-dark.png` retains the complete readable scale on staff cards. The requested responsive correction is visible.
2. **Resolved — compact overtime footer.** `attendance-approved.css:70` explicitly sets `flex-direction: row`. Updated light/dark desktop, 870 px and 390 px captures show the label, real overtime value and hint on one compact wrapping row. The prior centered three-line stack is gone; mobile retains its intended touch height and exposes more staff content.
3. **Resolved — scoped documentation.** `DESIGN.md:287–300` now records Jornada, Planilla, Histórico, Incidencias, Configuración; the nine view mappings; text-only primary areas with Carbon subviews; the retained real clock axis and mobile cards; and one dated inline incidence ledger with original evidence and authorized actions. Its attendance scope rule is current and the adjoining module guidance remains intact.

Score: **3/3 material fixes resolved; 0 partial; 0 unresolved.**

Evidence check passed again: all twelve required captures and both supplemental captures were reopened at their original paths. They match their named surfaces/themes/widths, contain no black or blank lower regions, and retain the appropriate desktop full-page or narrow viewport/detail framing. No fix-batch regression is visible in this evidence. This verdict pass ran no browser, screenshot capture, new defect hunt, or detector.

## remaining

Clear. The parent's passing 96-test/build evidence and existing audit/native-date-browser limitations remain as previously recorded. This ship verdict covers the three scored fixes; it is not a fresh review of the whole surface. No optional polish or additional material correction is requested.

disposition: ship
