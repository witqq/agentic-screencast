# mechanism-data
genre: explainer
direction: technical
captions: {"position":"bottom"}
voice: {"engine":"stub","name":"silent","cps":13}
frame: {"width":1280,"height":720,"fps":25}

## mechanism · motion.mechanism
climax: true
material: {"source":"pages/mechanism.html"}

@cue {"target":"request","motion":"still"}
> В нашей игре почта принимает письмо весом 24 грамма.

@cue {"moment":"change","target":"detail","motion":"highlight"}
> На письма тяжелее 20 граммов клеят две марки.

## proof · motion.proof
seam: dissolve
material: {"source":"pages/mechanism-proof.html"}

@cue {"target":"flow","motion":"still"}
> На границе ровно 20 граммов. Здесь хватит одной марки.

@cue {"moment":"change","target":"result","motion":"still"}
> Наше письмо тяжелее на четыре грамма, поэтому клеим две.
