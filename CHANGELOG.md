# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2027-01-01

### Added

- Prove that every screen works by keyboard, zoomed, light and dark (#30) (#62)
- Refresh labels when a model, a setting or a car changes (#23) (#61)
- Prove the whole journey from a search to the shortlist (#29) (#59)
- Remove a car from the shortlist (#28) (#58)
- Ask for a reload after a move within the site (#22) (#57)
- Show a note on a car page with what was read (#21) (#56)
- Say on the shortlist when it's empty, old or incomplete (#27) (#55)
- Read and label cards that appear later (#19) (#54)
- Open the shortlist from the toolbar button (#25) (#53)
- Hide cars that lack a must-have, behind a count (#26) (#52)
- Set a model's must-haves in Settings (#15) (#51)
- Show labels on the cards in Sytner's results (#18) (#50)
- List the cars of all saved models, best first (#24) (#49)
- Store what a car page says (#20) (#48)
- Add, edit and remove models in Settings (#14) (#46)
- Store the cars seen on cards, and answer with their labels (#17) (#45)
- Store saved models through the worker (#13) (#44)
- Change the mileage numbers in Settings (#5) (#43)
- Save the mileage numbers through the worker, the only writer (#4) (#42)
- Take the template's title badge off the site (#2) (#32)
- Put a judgement into words (#11) (#41)
- Judge a car as a whole (#10) (#40)
- Compare a car's price with similar cars (#9) (#39)
- Judge a car's mileage for its age (#8) (#37)
- Merge a seen car into the stored cars, within the limits (#12) (#35)
- Read a car from its page's data block (#6) (#38)
- Read the cards on a Sytner results page (#16) (#36)
- Find the saved model that a car belongs to (#7) (#34)
- Match a must-have's wordings against option lines (#3) (#33)

### Fixed

- Show a message when the worker doesn't answer a card or car page (#73) (#74)
- Report a failed label calculation to the user instead of answering it as a storage error (#70) (#72)
- Keep the mileage fields disabled until Settings has loaded the saved numbers (#69) (#71)
- Reconcile the not-used car ids with ADR 0002's storage decision (#65) (#66)
- Show a visible message when the shortlist can't be opened from the toolbar (#63) (#67)
- Tell the user when a car page's gone or not-used save fails, and record the trouble (#64) (#68)
