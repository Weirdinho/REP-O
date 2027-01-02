# The exercise figure

Every exercise is shown by one simplified 3D mannequin, drawn by our own code in `src/utils/figure/`. The website and the phone app use the same code, so a squat looks the same everywhere. There is no 3D library, no model file and no image to download.

| File | What it does |
| --- | --- |
| `motion.ts` | Turns the stored front and side positions of an exercise into joints in 3D, and moves between them |
| `body.ts` | The shape of the body and the 36 muscles on it |
| `draw.ts` | One moment from one camera as a list of shapes, back to front; also the equipment |
| `index.ts` | What screens use: `figureOf(exercise)`, the four views, the still for lists, tapping a muscle |
| `data/rig/coreLifts.ts` | Key positions of five old exercises whose two hand-drawn views did not fit together |

Web: `components/figure/ExerciseFigure` (the player, on a canvas) and `FigureThumb` (the picture in lists). Phone: `mobile/src/components/ExerciseFigure` and `FigureThumb` (react-native-svg).

## Coordinates

Centimetres of a person of 1.80 m. `x` runs across the body, `y` up, `z` forward. The side named **L** is the one on the viewer's left when the person faces the viewer, as in the stored data. Camera `yaw` 0 is the front, 90 the side, 180 the back.

Stored positions are 240 × 240 drawings with the floor at y = 212. In the front view x is `x - 120`; in the side view x is depth. Height is the same in both, so together they give one exact point in space.

## Adding an exercise

1. Add its positions with the rig (`data/rig/rig.ts`, `renderViews`), which makes both views from one 3D description. Nothing else is needed: figure, pictures and views follow.
2. Add its muscles in `data/anatomy/exerciseMuscles/`. Without an entry the broader muscle groups are lit.
3. Look at it: `npx tsx scripts/render-figures.ts out.html your-exercise-id`.

`figure.test.ts` checks every exercise: limbs keep their length, the picture holds the whole movement, and each main muscle can be seen from at least one side.

## Changing a muscle or the body

Muscles are rows of `[t, from, to]` on a body part: `t` runs along the bone from 0 to 1, the angles go around it (0 is the front, 90 the outer side, 180 the back). They bend and turn with the body by themselves.

## Colours

Lime: main muscles. Darker lime: muscles that help. Grey-green: muscles that hold the body still. Equipment stays grey, and is drawn like glass where it would hide the body.

## Performance

About 1 ms of calculation and 70 shapes a frame on a computer. The figure rests when it is scrolled away or its screen is not in front, and stands still for people who asked their device for less motion. List pictures are made once, when their row comes near the screen. On the phone a repetition has 72 drawings, each worked out once; every drawing is mounted anew because react-native-svg did not redraw changed shapes on an iPhone.
