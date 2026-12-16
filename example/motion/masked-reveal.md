# masked-reveal
genre: release
direction: pitch
voice: {"engine":"stub","name":"silent","cps":13}
frame: {"width":1280,"height":720,"fps":25}

## mask · motion.reveal
climax: true
material: {"source":"pages/mask.html"}

@cue {"target":"before","motion":"still"}
> На макете площади фонтан стоит у самой дороги.

@cue {"moment":"change","target":"result","motion":"still"}
> Поднимем верхний слой и посмотрим, что под ним.

## proof · motion.proof
seam: reveal
material: {"source":"pages/mask-proof.html"}

@cue {"target":"result","motion":"still"}
> Здесь под площадью проходит подземная река.

@cue {"moment":"change","motion":"still"}
> Фонтан отмечает место, где её русло поворачивает.
