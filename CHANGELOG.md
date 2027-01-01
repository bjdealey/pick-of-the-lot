# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.2.0] - 2027-01-01

### Added

- Open the popup from the toolbar button and remove the old pages (#113) (#153)
- Prove that the popup works by keyboard, zoomed, light and dark (#112) (#151)
- Bring the whole popup back as it was (#108) (#150)
- Compare the ticked cars side by side (#99) (#149)
- Prove that what version 0.1.0 saved is still there (#111) (#148)
- Drive the car page and journey flows through the popup (#110) (#146)
- Tick up to three cars to compare (#98) (#144)
- Undo the removal of a must-have (#106) (#145)
- Drive the label flows through the popup (#109) (#143)
- Change a must-have's name and wordings (#105) (#142)
- Say in the popup when the shortlist is empty or incomplete (#96) (#140)
- Remove a car in the popup, or put it back (#95) (#139)
- Add any other must-have by its name (#104) (#138)
- Hide the cars that lack a must-have in the popup (#94) (#137)
- Set the usual must-haves by pressing them (#103) (#136)
- Edit or remove a saved model in the popup (#102) (#135)
- Choose the order and the model of the shortlist (#93) (#134)
- Type a model that was not seen (#101) (#133)
- Open a row for the full reasons (#92) (#132)
- Line the rows' facts up in columns (#91) (#131)
- Change the open note when a model or a number changes (#107) (#130)
- Add a model by pressing one that was seen (#100) (#129)
- List the cars in the popup as compact rows (#90) (#128)
- Show the score and verdicts on a car page's note (#88) (#127)
- Show the score first in each card's strip (#84) (#125)
- Change the mileage numbers in the popup's Setup (#89) (#124)
- Give the note on Sytner's pages the new look (#87) (#123)
- Answer a car page that is sent again without a new sighting (#86) (#122)
- Give each label the look of its tone (#82) (#120)
- Open the popup again where the user left it (#83) (#119)
- Work out a comparison of two or three cars (#97) (#118)
- Judge a car page's note as the shortlist does (#85) (#117)
- Open a popup with a header, Shortlist and Setup (#81) (#116)
- Put ranked cars in the order asked for (#80) (#115)
- Put a judgement into verdicts with a tone (#79) (#114)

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
