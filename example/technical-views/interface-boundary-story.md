# Compare a contract change
lang: en
frame: {"width":1920,"height":1080,"fps":24,"scale":1}
voice: {"engine":"stub","name":"silent","cps":20}
theme: midnight
scheme: dark
captions: {"style":"subtitle","everywhere":true}

## policies · report
report: interface-boundary.md
target: [data-composition-id="contract-change"]
mustRead: [data-composition-object="current"] h3
zoom: 1
spotFrom: none
fade: none

@moment prior
The old adapter accepted an optional number, but used a default for every falsy value.

@moment current
Now an explicit zero passes through the interface and reaches the consumer.

@moment missing
When the input is missing, both contracts still supply twelve.
