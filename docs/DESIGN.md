# Thawside: product and design contract

**One line:** the walk the sun already cleared.

**Problem.** After a storm, the shovelled and salted main streets are fine. What sends people to the emergency room is the thin ice that stays on the side of the street the sun never reaches. Navigation apps know every shortcut and nothing about that.

**Idea.** Winter sun is low, so buildings throw shadows three to five times their height. Two sidewalks of the same street, 15 m apart, can be bare and frozen at the same hour. Thawside adds up the sun that each 4 m of sidewalk really received, melts and refreezes the ice hour by hour with recorded weather, then routes you along the pavement that has already thawed.

**What a judge sees in the first ten seconds.** A real neighbourhood in 3D at dawn after a real storm, every sidewalk ice blue. The sun rises, shadows sweep, one side of each street turns bare while the other stays blue. Two routes: the shortest is mostly blue, the Thawside route is mostly bare.

## Honesty rules
- The place, building heights, sidewalks and weather are real. The ice is a model, not an observation. Say so on screen.
- No claim of safety. Copy says "likely ice", never "safe".

## Screen
- Full-bleed 3D scene. No panels covering the centre, no cards with borders, no gradients on text, no glass blur, no emoji.
- Top left: wordmark `Thawside`, one line under it: "The walk the sun already cleared."
- Bottom: a time strip across the width. Drag anywhere on it to scrub Feb 22 to Feb 27, 2026. It draws the temperature line and the zero line, snowfall bars, night bands. Play button at its left, big local time at its right.
- Right side: the comparison. Two columns, `Shortest` and `Thawside`: metres on ice as the hero number, then minutes. One sentence under it, for example "4 min longer, 310 m less ice." Under that, a slider "How far out of your way?".
- Click the map to set A, click again to set B. Drag to orbit, scroll to zoom.
- Keyboard: space plays, left and right arrows step one hour. Visible focus. `prefers-reduced-motion` stops autoplay and camera moves.
- Footer line, small: "Ice is modelled, not observed. © OpenStreetMap contributors. Weather data by Open-Meteo.com."

## Look
- Type: Inter (Google Fonts), tabular numbers. Hero number 56 px / 600, labels 13 px, body 15 px.
- Colours: ice `#5CC8FF`, bare pavement `#F2B56B`, shortest route `#FF5D5D`, Thawside route `#FFE08A`, text `#F4F7FA`, secondary text `#9FB0BF`, night ground `#0B1118`, day snow `#DCE6EE`, buildings `#AEBBC6` by day.
- The sky, fog, light colour and intensity follow the sun: blue night, pink dawn, white noon, amber evening.
- Never signal ice by colour alone: icy stretches of a route are dashed.

## Default view
A = near E 9th St and 3rd Ave side, B = south-east corner near E Houston and Ave A, chosen so the two routes clearly differ. Default time: Tuesday Feb 24, 2026, 14:00.
