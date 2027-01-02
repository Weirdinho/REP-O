# Exercise library: audit and media

## Audit (Dec 2026)
Before: 237 exercises, all with written steps, technique, mistakes, safety, breathing, target and secondary muscles, difficulty, equipment, related exercises, an illustrated front and side figure, and curated fine-muscle targeting. No duplicate ids or names (enforced by tests).
Thin areas found: forearms (4), calves (7), full body (2), resistance-band, kettlebell and grip work.
Added 15 exercises (now 252): Farmer's Hold, Dead Hang, Plate Pinch Hold, Dumbbell and Barbell Reverse Curl, Kettlebell Romanian Deadlift, Band Good Morning, Bodyweight / Barbell / Kettlebell Calf Raise, Dumbbell Thruster, Kettlebell Overhead Press, Band Overhead Press, Band Triceps Pushdown, Band Squat. Source: `src/data/library/extras.ts`, anatomy in `src/data/anatomy/exerciseMuscles/extras.ts`.

## Not done (and why)
- **Demonstration video or animation:** none exists in the project and none is licensed, so none is shipped. The type, validation and serving rules are in place (`ExerciseMedia`, `src/utils/exerciseMedia.ts`): an entry needs an https URL, credit, licence and caption, otherwise the server will not serve it. Apps show the 3D figure ([FIGURES.md](FIGURES.md)) and written steps when there is no media. A video player is not built yet because nothing can feed it.
- **Cardio and mobility:** these already live in their own sections (Cardio, Mobility routines) and were not merged into the strength library.
- **Machine and equipment names specific to Nigerian gyms:** the library uses generic machine and equipment names (leg press, pec deck, cable, Smith machine and so on) that match commercial and local gyms alike. I did not invent local product names; tell me which equipment you want named and I will add it.
- Each new figure is drawn from the 3D rig; I checked key frames visually, but the poses for hangs and hinges are simple and an exercise-science review of every new entry is still advisable.

## Favourites and recently viewed
Stored on the server (`ExercisePrefs`, included in data export and deleted with the account), up to 200 favourites and 20 recent. Available on web and in the app (heart on cards and detail, "Saved" filter, "Recently viewed" row).
