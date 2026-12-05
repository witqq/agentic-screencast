# Когда значение доставлено
lang: ru
frame: {"width":1280,"height":720,"fps":24,"scale":1.5}
voice: {"engine":"stub","name":"silent","cps":15}
theme: midnight
scheme: light
captions: {"style":"subtitle","everywhere":true,"look":"plate","size":0.8}

## route · report
report: lifecycle.md
target: [data-composition-id="route"]
zoom: 1
spotFrom: 999s
fade: none

Значение 42 находится у источника.
@moment launch
Начинается передача.

@moment flight
Пока идёт полёт, источник хранит значение.

@moment arrival
При завершении значение 42 переходит к получателю, а источник очищается.
