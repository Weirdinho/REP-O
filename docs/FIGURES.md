# The exercise figure

Every exercise is shown by one simplified 3D mannequin, drawn by our own code in `src/utils/figure/`. The website and the phone app use the same code, so a squat looks and moves the same everywhere. There is no 3D library, no model file, no motion capture and no image to download.

| File | What it does |
| --- | --- |
| `keys.ts` | Reads the stored front and side drawings of an exercise as positions in 3D, with the equipment around them |
| `mechanics.ts` | How each kind of exercise moves, and what is particular to one exercise: tempo, grip, what leads, what stays in contact |
| `skeleton.ts` | Body sizes, limits of the joints, reaching with an arm or a leg, where hands and feet go, centre of mass |
| `plan.ts` | Puts the two together: which foot is planted where, which hand holds what, where the movement turns round |
| `motion.ts` | The body at any moment: `liftMotion(exercise)` once, `poseAt(motion, clock)` for every picture |
| `body.ts` | The shape of the body and the 36 muscles on it |
| `draw.ts` | One moment from one camera as a list of shapes, back to front; also the equipment |
| `index.ts` | What screens use: `figureOf(exercise)`, the four views, the still for lists, tapping a muscle |
| `data/rig/sequences.ts` | Movements that two or three drawings cannot tell (jumps, burpees, steps, crawling), written out position by position |
| `data/rig/coreLifts.ts` | Key positions of five old exercises whose two hand-drawn views did not fit together |

Web: `components/figure/ExerciseFigure` (the player, on a canvas) and `FigureThumb` (the picture in lists). Phone: `mobile/src/components/ExerciseFigure` and `FigureThumb` (react-native-svg).

## Coordinates

Centimetres of a person of 1.80 m. `x` runs across the body, `y` up, `z` forward. The side named **L** is the one on the viewer's left when the person faces the viewer, as in the stored data. Camera `yaw` 0 is the front, 90 the side, 180 the back.

Stored positions are 240 × 240 drawings with the floor at y = 212. In the front view x is `x - 120`; in the side view x is depth. Height is the same in both, so together they give one exact point in space.

## How the movement is made

The body is never moved joint by joint. Each moment is worked out from what has to be true at that moment:

1. **Contacts first.** Planted feet keep the ball of the foot and their direction; kneeling knees, flat hands, elbows on a bench and hands on a bar keep their place. A bar rides on the back, the hips or the shoulders, or is held by the hands; in a Smith machine it goes straight up and down.
2. **The trunk** is placed so that every contact is within reach. For somebody standing it then moves until the centre of mass, weight included, is over the feet. The spine bends as an arc and the shoulder blades go along with the arms.
3. **Arms and legs** reach from the trunk to their contacts with elbows and knees on the correct side and within their range. The forearm turns with the hand; a heel rises when the ankle runs out of range.
4. **Time.** A movement only stops where it really turns round. Lowering is slower than lifting, the rests are those of the exercise, and a position in between is passed through, not stopped at. Jumps and steps run through all their positions; in the air the body falls with 1 g.
5. **Life.** Breathing, a little sway and small differences in tempo, over three repetitions, after which everything starts again without a jump.

`clock` counts repetitions: 0 to 1 is the first one, 1 to 2 the second. `motion.seconds` is how long one takes.

## Adding an exercise

1. Add its positions with the rig (`data/rig/rig.ts`, `renderViews`), which makes both views from one 3D description.
2. Its `movement` family in `mechanics.ts` (Press, Row, Squat…) gives it tempo and grip. Where it differs from its family, add a line to `OWN`: every field is explained at the top of that file.
3. If it jumps, steps or passes through more than three positions, write those positions in `sequences.ts` and give the seconds between them in `flow`.
4. Add its muscles in `data/anatomy/exerciseMuscles/`. Without an entry the broader muscle groups are lit.
5. Look at it from several sides: `npx tsx scripts/render-figures.ts out.html your-exercise-id`. The tests can tell that nothing is impossible, not that it looks right.

`figure.test.ts` checks every exercise over whole repetitions: limbs keep their length, planted feet do not slide or turn, hands stay on the bar at one grip width, joints stay within their range, nothing jerks, people who stand do not fall over, the picture holds the whole movement, and each main muscle can be seen from at least one side.

## Changing a muscle or the body

Muscles are rows of `[t, from, to]` on a body part: `t` runs along the bone from 0 to 1, the angles go around it (0 is the front, 90 the outer side, 180 the back). They bend and turn with the body by themselves.

## Colours

Lime: main muscles. Darker lime: muscles that help. Grey-green: muscles that hold the body still. Equipment stays grey, and is drawn like glass where it would hide the body.

## Performance

About 1.3 ms of calculation and 70 shapes a frame on a computer, and about 4 ms with the compiler of the JavaScript engine switched off, which is closer to what the phone app does. Preparing all 288 exercises takes 0.2 seconds; one is prepared when it is first shown.

The figure rests when it is scrolled away or its screen is not in front, and stands still for people who asked their device for less motion. List pictures are made once, when their row comes near the screen. The phone shows 20 drawings a second and works each one out once, at most 150 for one exercise: three repetitions of a short movement, one of a long one. Every drawing is mounted anew because react-native-svg did not redraw changed shapes on an iPhone.
