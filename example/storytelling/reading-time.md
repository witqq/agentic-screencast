# Follow the crossing
lang: en
voice: {"engine":"stub","cps":12}
frame: {"fps":25}

## map · slides.chapter
title: Twelve minutes to closing
body: 8 min bus ride + 3 min walk
duration: 5

The gate closes in twelve minutes. Eight minutes on the bus and three on foot leave one minute to spare.

## crossing · slides.chapter
title: Footbridge
body: The bridge adds one minute.
transition: whip 0.4
duration: 3

## result · slides.chapter
title: The gate closes
body: 8 + 3 + 1 = 12. Arrival must be earlier.
transition: leak 0.2
duration: 5
speechAt: 0.5

The bridge adds a minute. We arrive at closing time.
~ But the footbridge adds a minute. We have to arrive before the gate closes. Reaching it exactly at closing time means we miss the train.
