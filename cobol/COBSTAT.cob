       IDENTIFICATION DIVISION.
       PROGRAM-ID. COBSTAT.
       ENVIRONMENT DIVISION.
       CONFIGURATION SECTION.
       OBJECT-COMPUTER. YOUR-GPU.
      *----------------------------------------------------------------
      * cobstat: one tile for every public cobolverse repo, and every
      * pixel of every tile worked out here, once a frame, on the GPU.
      *
      * A tile is a phosphor card. Its colour is the state of the
      * newest commit on the default branch, its glow is how recent
      * that run was, the row of holes is the last 16 commits (oldest
      * on the left), the bar under them is the pass streak, and the
      * static on the card is how flaky the history is.
      *
      * The page fills the LINKAGE tables from GitHub. Change a VALUE
      * below and the page turns it into a dial.
      *----------------------------------------------------------------
       DATA DIVISION.
       WORKING-STORAGE SECTION.
      * How many hours a fresh run keeps its glow.
       01 FRESH-HOURS          COMP-1 VALUE 18.
          88 FRESH-RANGE       VALUE 1 THRU 168.
      * How far the glow reaches past the card, in pixels.
       01 GLOW                 COMP-1 VALUE 9.
          88 GLOW-RANGE        VALUE 0 THRU 30.
      * How loud the static of a flaky history is.
       01 NOISE-AMOUNT         COMP-1 VALUE 0.35.
          88 NOISE-RANGE       VALUE 0 THRU 1.
      * How strong the scan lines are.
       01 SCAN                 COMP-1 VALUE 0.10.
          88 SCAN-RANGE        VALUE 0 THRU 0.5.
      * The corners of a card, in pixels.
       01 CORNER               COMP-1 VALUE 10.
          88 CORNER-RANGE      VALUE 0 THRU 40.
       01 DIGITS               PIC X(10) VALUE "0123456789".

       LOCAL-STORAGE SECTION.
       01 TILE-NO              PIC S9(9) COMP-5.
       01 COL-NO               PIC S9(9) COMP-5.
       01 ROW-NO               PIC S9(9) COMP-5.
       01 HOLE-NO              PIC S9(9) COMP-5.
       01 CODE-NOW             PIC S9(9) COMP-5.
       01 STATE-NOW            PIC S9(9) COMP-5.
       01 NUMBER-SHOWN         PIC S9(9) COMP-5.
       01 TENS                 PIC S9(9) COMP-5.
       01 ONES                 PIC S9(9) COMP-5.
       01 TOP-Y                COMP-1.
       01 LX                   COMP-1.
       01 LY                   COMP-1.
       01 MARGIN               COMP-1.
       01 PAD                  COMP-1.
       01 INNER-W              COMP-1.
       01 QX                   COMP-1.
       01 QY                   COMP-1.
       01 DIST                 COMP-1.
       01 HALF-W               COMP-1.
       01 HALF-H               COMP-1.
       01 FRESH                COMP-1.
       01 PULSE                COMP-1.
       01 SHADE                COMP-1.
       01 SPARK                COMP-1.
       01 LINE-H               COMP-1.
       01 CHAR-W               COMP-1.
       01 STRIP-TOP            COMP-1.
       01 STRIP-H              COMP-1.
       01 CELL-W               COMP-1.
       01 CELL-X               COMP-1.
       01 HOLE-D               COMP-1.
       01 METER                COMP-1.
       01 BASE.
          05 BASE-R            COMP-1.
          05 BASE-G            COMP-1.
          05 BASE-B            COMP-1.
       01 HUE.
          05 HUE-R             COMP-1.
          05 HUE-G             COMP-1.
          05 HUE-B             COMP-1.
       01 CAPTION              PIC X(12) VALUE SPACES.
       01 SPOT.
          05 SPOT-X            COMP-1.
          05 SPOT-Y            COMP-1.
       01 INK                  COMP-1.
       01 BOX.
          05 BOX-X             COMP-1.
          05 BOX-Y             COMP-1.
          05 BOX-HW            COMP-1.
          05 BOX-HH            COMP-1.
          05 BOX-R             COMP-1.

       LINKAGE SECTION.
       01 FRAME.
          05 SCREEN-W          COMP-1.
          05 SCREEN-H          COMP-1.
          05 CLOCK             COMP-1.
      * How the page laid the tiles out, and where the pointer is.
       01 GRID.
          05 TILE-COUNT        COMP-1.
          05 TILES-ACROSS      COMP-1.
          05 TILE-W            COMP-1.
          05 TILE-H            COMP-1.
          05 HOVER-TILE        COMP-1.
          05 PX-SIZE           COMP-1.
      * One row for each repo.
       01 REPO-TABLE.
          05 REPO              OCCURS 96 TIMES.
             10 R-STATE        COMP-1.
             10 R-AGE          COMP-1.
             10 R-STREAK       COMP-1.
             10 R-FLAKE        COMP-1.
      * The last 16 commits of each repo: 0 no run, 1 passed,
      * 2 failed, 3 running, 4 cancelled, 5 passed after a retry.
       01 HISTORY-TABLE.
          05 H-REPO            OCCURS 96 TIMES.
             10 H-RUN          OCCURS 16 TIMES.
                15 H-CODE      COMP-1.
       01 LABELS.
          05 REPO-NAME         PIC X(20) OCCURS 96 TIMES.
       01 PIXEL.
          05 PIXEL-X           COMP-1.
          05 PIXEL-Y           COMP-1.
       01 COLOR-OUT.
          05 OUT-R             COMP-1.
          05 OUT-G             COMP-1.
          05 OUT-B             COMP-1.

       PROCEDURE DIVISION USING FRAME GRID REPO-TABLE HISTORY-TABLE
                                LABELS PIXEL COLOR-OUT.
       MAIN-LINE.
           COMPUTE TOP-Y = SCREEN-H - PIXEL-Y
           COMPUTE COL-NO = FUNCTION INTEGER(PIXEL-X / TILE-W)
           COMPUTE ROW-NO = FUNCTION INTEGER(TOP-Y / TILE-H)
           COMPUTE TILE-NO = ROW-NO * TILES-ACROSS + COL-NO + 1
           COMPUTE LX = PIXEL-X - COL-NO * TILE-W
           COMPUTE LY = TOP-Y - ROW-NO * TILE-H
           PERFORM PAINT-THE-FLOOR
           IF COL-NO < TILES-ACROSS AND TILE-NO >= 1
              AND TILE-NO <= TILE-COUNT
               PERFORM PAINT-A-TILE
           END-IF
           PERFORM ADD-SCAN-LINES
           GOBACK.

      * Between the cards: near black, with a faint dot every tile.
       PAINT-THE-FLOOR.
           MOVE 0.018 TO OUT-R
           MOVE 0.022 TO OUT-G
           MOVE 0.036 TO OUT-B
           IF FUNCTION ABS(LX - TILE-W / 2) < 1
              AND FUNCTION ABS(LY) < 1
               ADD 0.05 TO OUT-R OUT-G OUT-B
           END-IF.

       PAINT-A-TILE.
           MOVE R-STATE(TILE-NO) TO STATE-NOW
           PERFORM CHOOSE-THE-COLOUR
           COMPUTE FRESH = FUNCTION EXP(0 - R-AGE(TILE-NO)
                                          / FRESH-HOURS)
           MOVE 1 TO PULSE
           IF STATE-NOW = 2
               COMPUTE PULSE = 0.75 + 0.25 * FUNCTION SIN(CLOCK * 3)
           END-IF
           IF TILE-NO = HOVER-TILE
               COMPUTE PULSE = PULSE * 1.35
           END-IF
           COMPUTE MARGIN = FUNCTION MAX(GLOW, 4) * PX-SIZE
           COMPUTE HALF-W = TILE-W / 2 - MARGIN
           COMPUTE HALF-H = TILE-H / 2 - MARGIN
           COMPUTE BOX-X = TILE-W / 2
           COMPUTE BOX-Y = TILE-H / 2
           MOVE HALF-W TO BOX-HW
           MOVE HALF-H TO BOX-HH
           COMPUTE BOX-R = CORNER * PX-SIZE
           PERFORM MEASURE-THE-BOX
           IF DIST > 0
               PERFORM PAINT-THE-GLOW
           ELSE
               PERFORM PAINT-THE-CARD
           END-IF.

       CHOOSE-THE-COLOUR.
           EVALUATE STATE-NOW
               WHEN 1
                   MOVE 0.22 TO BASE-R
                   MOVE 0.95 TO BASE-G
                   MOVE 0.58 TO BASE-B
               WHEN 2
                   MOVE 1.00 TO BASE-R
                   MOVE 0.26 TO BASE-G
                   MOVE 0.36 TO BASE-B
               WHEN 3
                   MOVE 1.00 TO BASE-R
                   MOVE 0.72 TO BASE-G
                   MOVE 0.16 TO BASE-B
               WHEN 4
                   MOVE 0.62 TO BASE-R
                   MOVE 0.60 TO BASE-G
                   MOVE 0.72 TO BASE-B
               WHEN OTHER
                   MOVE 0.36 TO BASE-R
                   MOVE 0.42 TO BASE-G
                   MOVE 0.58 TO BASE-B
           END-EVALUATE.

      * DIST: how far LX, LY is outside BOX, negative inside it.
       MEASURE-THE-BOX.
           COMPUTE QX = FUNCTION ABS(LX - BOX-X) - (BOX-HW - BOX-R)
           COMPUTE QY = FUNCTION ABS(LY - BOX-Y) - (BOX-HH - BOX-R)
           COMPUTE DIST = FUNCTION SQRT(FUNCTION MAX(QX, 0) ** 2
                                      + FUNCTION MAX(QY, 0) ** 2)
                        + FUNCTION MIN(FUNCTION MAX(QX, QY), 0)
                        - BOX-R.

       PAINT-THE-GLOW.
           IF GLOW > 0
               COMPUTE SHADE = FUNCTION EXP(0 - DIST
                                            / (GLOW * PX-SIZE * 0.45))
                             * (0.15 + 0.85 * FRESH) * PULSE * 0.55
               COMPUTE OUT-R = OUT-R + BASE-R * SHADE
               COMPUTE OUT-G = OUT-G + BASE-G * SHADE
               COMPUTE OUT-B = OUT-B + BASE-B * SHADE
           END-IF.

       PAINT-THE-CARD.
      *    The card: dark glass in the tile's colour, lit from the top.
           COMPUTE SHADE = (0.07 + 0.11 * FRESH)
                         * (1.15 - 0.35 * LY / TILE-H) * PULSE
           COMPUTE OUT-R = BASE-R * SHADE
           COMPUTE OUT-G = BASE-G * SHADE
           COMPUTE OUT-B = BASE-B * SHADE
      *    The rim.
           IF DIST > -1.6 * PX-SIZE
               COMPUTE SHADE = (0.35 + 0.65 * FRESH) * PULSE
               COMPUTE OUT-R = BASE-R * SHADE
               COMPUTE OUT-G = BASE-G * SHADE
               COMPUTE OUT-B = BASE-B * SHADE
           END-IF
           IF STATE-NOW = 3
               PERFORM PAINT-THE-SWEEP
           END-IF
           IF R-FLAKE(TILE-NO) > 0
               PERFORM PAINT-THE-STATIC
           END-IF
           COMPUTE PAD = MARGIN + 10 * PX-SIZE
           COMPUTE INNER-W = TILE-W - 2 * PAD
           PERFORM WRITE-THE-NAME
           PERFORM WRITE-THE-CAPTION
           PERFORM PUNCH-THE-HOLES
           PERFORM FILL-THE-METER.

      * A run in progress: a band of light crossing the card.
       PAINT-THE-SWEEP.
           COMPUTE SPARK = FUNCTION FRACTION-PART(
                   LX / TILE-W - CLOCK * 0.35 + 10)
           COMPUTE SPARK = FUNCTION EXP(0 - (SPARK - 0.5) ** 2 * 90)
                         * 0.35
           COMPUTE OUT-R = OUT-R + BASE-R * SPARK
           COMPUTE OUT-G = OUT-G + BASE-G * SPARK
           COMPUTE OUT-B = OUT-B + BASE-B * SPARK.

      * Flaky history: static that changes twelve times a second.
       PAINT-THE-STATIC.
           COMPUTE SPARK = FUNCTION FRACTION-PART(FUNCTION SIN(
                   FUNCTION INTEGER(LX / 2) * 12.9898
                 + FUNCTION INTEGER(LY / 2) * 78.233
                 + FUNCTION INTEGER(CLOCK * 12) * 37.719) * 43758.55)
           COMPUTE SPARK = (SPARK - 0.5) * R-FLAKE(TILE-NO)
                         * NOISE-AMOUNT * 0.5
           COMPUTE OUT-R = FUNCTION MAX(OUT-R + SPARK, 0)
           COMPUTE OUT-G = FUNCTION MAX(OUT-G + SPARK, 0)
           COMPUTE OUT-B = FUNCTION MAX(OUT-B + SPARK, 0).

      * The repo's name, as wide as twenty letters can be.
       WRITE-THE-NAME.
           COMPUTE CHAR-W = INNER-W / 20
           COMPUTE LINE-H = CHAR-W * 1.25
           COMPUTE SPOT-X = (LX - PAD) / CHAR-W
           COMPUTE SPOT-Y = (PAD + LINE-H - LY) / LINE-H
           CALL "DRAW-TEXT" USING REPO-NAME(TILE-NO) SPOT INK
           IF INK = 1
               COMPUTE OUT-R = 0.78 + 0.22 * BASE-R
               COMPUTE OUT-G = 0.78 + 0.22 * BASE-G
               COMPUTE OUT-B = 0.78 + 0.22 * BASE-B
           END-IF.

      * PASS 3H X12: the state, how long ago, and the streak.
       WRITE-THE-CAPTION.
           EVALUATE STATE-NOW
               WHEN 1 MOVE "PASS" TO CAPTION(1:4)
               WHEN 2 MOVE "FAIL" TO CAPTION(1:4)
               WHEN 3 MOVE "RUN " TO CAPTION(1:4)
               WHEN 4 MOVE "STOP" TO CAPTION(1:4)
               WHEN OTHER MOVE "NO CI" TO CAPTION(1:5)
           END-EVALUATE
           IF STATE-NOW > 0
               PERFORM WRITE-THE-AGE
           END-IF
           IF R-STREAK(TILE-NO) > 0
               MOVE "X" TO CAPTION(10:1)
               COMPUTE NUMBER-SHOWN = FUNCTION MIN(R-STREAK(TILE-NO),
                                                   99)
               COMPUTE TENS = NUMBER-SHOWN / 10
               COMPUTE ONES = FUNCTION MOD(NUMBER-SHOWN, 10)
               IF TENS > 0
                   MOVE DIGITS(TENS + 1:1) TO CAPTION(11:1)
                   MOVE DIGITS(ONES + 1:1) TO CAPTION(12:1)
               ELSE
                   MOVE DIGITS(ONES + 1:1) TO CAPTION(11:1)
               END-IF
           END-IF
           COMPUTE SPOT-X = (LX - PAD) / CHAR-W
           COMPUTE SPOT-Y = (PAD + LINE-H * 2.6 - LY) / LINE-H
           CALL "DRAW-TEXT" USING CAPTION SPOT INK
           IF INK = 1
               COMPUTE SHADE = 0.55 + 0.45 * FRESH
               COMPUTE OUT-R = BASE-R * SHADE
               COMPUTE OUT-G = BASE-G * SHADE
               COMPUTE OUT-B = BASE-B * SHADE
           END-IF.

      * 45M under an hour, 12H under two days, 9D after, then OLD.
       WRITE-THE-AGE.
           IF R-AGE(TILE-NO) < 1
               COMPUTE NUMBER-SHOWN = R-AGE(TILE-NO) * 60
               MOVE "M" TO CAPTION(8:1)
           ELSE
               IF R-AGE(TILE-NO) < 48
                   COMPUTE NUMBER-SHOWN = R-AGE(TILE-NO)
                   MOVE "H" TO CAPTION(8:1)
               ELSE
                   COMPUTE NUMBER-SHOWN = R-AGE(TILE-NO) / 24
                   MOVE "D" TO CAPTION(8:1)
               END-IF
           END-IF
           IF NUMBER-SHOWN > 99
               MOVE "OLD" TO CAPTION(6:3)
           ELSE
               COMPUTE TENS = NUMBER-SHOWN / 10
               COMPUTE ONES = FUNCTION MOD(NUMBER-SHOWN, 10)
               IF TENS > 0
                   MOVE DIGITS(TENS + 1:1) TO CAPTION(6:1)
               END-IF
               MOVE DIGITS(ONES + 1:1) TO CAPTION(7:1)
           END-IF.

      * Sixteen holes, one for each of the last 16 commits.
       PUNCH-THE-HOLES.
           COMPUTE STRIP-TOP = TILE-H - MARGIN - INNER-W / 16
                             - 22 * PX-SIZE
           COMPUTE CELL-W = INNER-W / 16
           COMPUTE STRIP-H = CELL-W
           IF LY >= STRIP-TOP AND LY < STRIP-TOP + STRIP-H
              AND LX >= PAD AND LX < PAD + INNER-W
               COMPUTE HOLE-NO = FUNCTION INTEGER((LX - PAD) / CELL-W)
                               + 1
               COMPUTE CELL-X = PAD + (HOLE-NO - 1) * CELL-W
               MOVE H-CODE(TILE-NO, HOLE-NO) TO CODE-NOW
               COMPUTE BOX-X = CELL-X + CELL-W / 2
               COMPUTE BOX-Y = STRIP-TOP + STRIP-H / 2
               COMPUTE BOX-HW = CELL-W * 0.34
               COMPUTE BOX-HH = STRIP-H * 0.40
               COMPUTE BOX-R = CELL-W * 0.18
               PERFORM MEASURE-THE-BOX
               IF DIST < 0
                   PERFORM COLOUR-A-HOLE
               END-IF
           END-IF.

       COLOUR-A-HOLE.
           EVALUATE CODE-NOW
               WHEN 1
                   MOVE 0.22 TO HUE-R
                   MOVE 0.95 TO HUE-G
                   MOVE 0.58 TO HUE-B
               WHEN 2
                   MOVE 1.00 TO HUE-R
                   MOVE 0.26 TO HUE-G
                   MOVE 0.36 TO HUE-B
               WHEN 3
                   COMPUTE SHADE = 0.6 + 0.4 * FUNCTION SIN(CLOCK * 6)
                   COMPUTE HUE-R = 1.00 * SHADE
                   COMPUTE HUE-G = 0.72 * SHADE
                   COMPUTE HUE-B = 0.16 * SHADE
               WHEN 4
                   MOVE 0.45 TO HUE-R
                   MOVE 0.44 TO HUE-G
                   MOVE 0.52 TO HUE-B
               WHEN 5
      *            Passed on a retry: half green, half amber.
                   IF LX - BOX-X > LY - BOX-Y
                       MOVE 1.00 TO HUE-R
                       MOVE 0.72 TO HUE-G
                       MOVE 0.16 TO HUE-B
                   ELSE
                       MOVE 0.22 TO HUE-R
                       MOVE 0.95 TO HUE-G
                       MOVE 0.58 TO HUE-B
                   END-IF
               WHEN OTHER
                   MOVE 0.10 TO HUE-R
                   MOVE 0.11 TO HUE-G
                   MOVE 0.15 TO HUE-B
           END-EVALUATE
           IF CODE-NOW = 0 AND DIST < -1.2 * PX-SIZE
               MOVE 0.03 TO HUE-R HUE-G HUE-B
           END-IF
           MOVE HUE-R TO OUT-R
           MOVE HUE-G TO OUT-G
           MOVE HUE-B TO OUT-B.

      * The pass streak, out of 30.
       FILL-THE-METER.
           COMPUTE STRIP-TOP = TILE-H - MARGIN - 14 * PX-SIZE
           IF LY >= STRIP-TOP AND LY < STRIP-TOP + 3 * PX-SIZE
              AND LX >= PAD AND LX < PAD + INNER-W
               COMPUTE METER = FUNCTION MIN(R-STREAK(TILE-NO) / 30, 1)
               IF (LX - PAD) / INNER-W < METER
                   COMPUTE SHADE = 0.5 + 0.5 * (LX - PAD) / INNER-W
                   COMPUTE OUT-R = 0.22 * SHADE
                   COMPUTE OUT-G = 0.95 * SHADE
                   COMPUTE OUT-B = 0.58 * SHADE
               ELSE
                   MOVE 0.06 TO OUT-R
                   MOVE 0.07 TO OUT-G
                   MOVE 0.09 TO OUT-B
               END-IF
           END-IF.

       ADD-SCAN-LINES.
           COMPUTE SHADE = 1 - SCAN * (0.5 + 0.5
                         * FUNCTION SIN(PIXEL-Y * 2.1))
           COMPUTE OUT-R = OUT-R * SHADE
           COMPUTE OUT-G = OUT-G * SHADE
           COMPUTE OUT-B = OUT-B * SHADE.
