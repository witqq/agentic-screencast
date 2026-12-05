# Как команда выбирает часть объекта
lang: ru
voice: {"engine":"stub","name":"silent","cps":15}
frame: {"width":1280,"height":720,"fps":24,"scale":1.5}
theme: midnight
scheme: dark
captions: {"style":"subtitle","look":"plate","size":0.8,"everywhere":true}

## address · report
report: decision.md
target: [data-composition-id="address"]
zoom: 1
spotFrom: 999s
captions: bottom
fade: none
spotlight: [{"target":"[data-composition-object=code] pre","at":"b2","until":"b3","move":0.65,"ring":false,"dim":0}]

Передали имя объекта и области. Адрес области содержит оба имени.

Условие проверяет, передано ли имя области.

Если опустить второй аргумент, команда получит адрес всего объекта.
