# vertical-reel
genre: reel
direction: vertical-burst
voice: {"engine":"stub","name":"silent","cps":13}
frame: {"width":1080,"height":1920,"fps":30}

## hook · motion.reveal
climax: true
material: {"source":"pages/reel-hook.html"}

@cue {"target":"result","motion":"still"}
> На бумаге читается слово «лес».

@cue {"moment":"change","motion":"kinetic"}
> А как оно выглядит на самом штампе?

## motion · motion.transformation
seam: surge
material: {"source":"pages/reel-motion.html"}

@cue {"target":"request","motion":"still"}
> На штампе буквы вырезаны зеркально.

@cue {"moment":"change","target":"result","motion":"still"}
> Прижмём его к бумаге.

## loop · motion.contrast
seam: scale
material: {"source":"pages/reel-loop.html"}

@cue {"target":"result","motion":"still"}
> Теперь слово читается слева направо.

@cue {"moment":"change","target":"cta","motion":"still"}
> Осталось добавить к нему три ели.
