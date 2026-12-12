# A zero crosses the API boundary
lang: en
theme: midnight
scheme: dark
voice: {"engine":"stub","name":"silent","cps":20}
frame: {"width":1280,"height":720,"fps":24,"scale":1}
captions: {"style":"none","srt":true}
tail: 0.3

## contract · page
page: guided-interface.html
target: #stage
zoom: 1
spotFrom: none
fade: none
mustRead: #result
stills: b1+0.4 :: Form and adapter at rest | b3+0.9 :: Limits delivered

The form owns the requested limit. The consumer only receives the resolved number.

@moment handoff
An explicit zero goes to the adapter. The old condition treats zero as a reason to default.

@moment delivery
The new condition defaults only for a missing value. The same zero reaches the consumer.

## action · video
file: guided-take.webm
from: @ready
to: @result+0.75
transition: cut
fit: contain

The interactive illustration runs that comparison with a real click. The result in the recording is the one the page actually computed.
