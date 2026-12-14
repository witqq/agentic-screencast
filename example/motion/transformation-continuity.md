# transformation-continuity
genre: product-demo
direction: product-cinema
captions: {"position":"bottom"}
voice: {"engine":"stub","name":"silent","cps":13}
frame: {"width":1280,"height":720,"fps":25}

## continuity · motion.transformation
climax: true
material: {"source":"pages/continuity.html"}

@cue {"target":"request","motion":"still"}
> Наш поезд отправляется в 17:20.

@cue {"moment":"change","target":"result","motion":"still"}
> Хочется быть на платформе за пять минут до отправления.

## proof · motion.proof
direction: technical
seam: continuity
material: {"source":"pages/continuity-proof.html"}

@cue {"target":"result","motion":"still"}
> Значит, на платформу надо прийти к 17:15.

@cue {"moment":"change","target":"steps","motion":"still"}
> Пешком идти четверть часа. Выходим ровно в пять.
