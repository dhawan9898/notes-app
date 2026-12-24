# Release checklist: what the build cannot check

The automated gates (`npm run check`, build, `check:dist`, `test:ui`, `starters`, `practice:verify`) cover content consistency, links, accessibility basics and behaviour in jsdom. These need a person with a browser or phone before a release.

## Browser (desktop, Chrome and Firefox, light and dark)
- [ ] Home, Learn, a track, a path, a lesson, a lab, Practice, a problem (code and question), Playground, You, Search, Glossary, About, 404: layout, spacing, contrast.
- [ ] Mermaid diagrams render in a few lessons (check Networking and Linux).
- [ ] Code editor: typed text and highlighting stay aligned while scrolling long code, with and without line wrapping off; Tab, Enter, brackets.
- [ ] Run a code problem: Wrong Answer, Compile Error, Accepted; refresh and see the saved code; Reset; submissions list.
- [ ] Width 320, 390, 768, 1024, 1440: no horizontal page scroll, tables scroll inside their block.
- [ ] Keyboard only: tab order, visible focus, `/` opens search, `M` toggles completion.
- [ ] Offline: load a few pages, go offline, reload them and run a problem.

## Phone and app (Android)
- [ ] Tab bar, safe areas (notch, gesture bar), back gesture returns to the previous page; home closes the app.
- [ ] Problem page: soft keyboard never covers the editor or the Run/Submit bar; the symbol row works; Description/Code/Result switching.
- [ ] Bars, sheets and page transitions: scrolling stays smooth on a mid-range device.
- [ ] Backup export and import (file picker) work in the WebView.
- [ ] First Run of the compiler works offline; install over an older APK keeps progress.

## Content
- [ ] Spot-check standards claims in the lessons you touched against the cited documents (`docs/fact-check-log.md`).
- [ ] Source links alive (`python3 scripts/check-links.py`).

## Look, motion and onboarding
- [ ] On a mid-range Android phone, with the glass on: a long topic page and the glossary scroll smoothly; the three looks are readable in light and dark; You → Material → Solid removes all translucency.
- [ ] Android Back closes the search sheet, Contents and the full-screen terminal before it leaves the page; dragging a sheet down closes it.
- [ ] Page transitions (View Transitions) slide between tabs, a tapped lesson grows into its header, and the tab pill slides between tabs in Chrome and the Android WebView; with reduce-motion on, pages switch instantly.
- [ ] Get started (`/start/`): answering both questions shows a plan; following it makes Home show "Your first lesson" and the plan line.
