# Почему задание принято, но ещё не выполняется
lang: ru
voice: {"engine":"stub","name":"silent","cps":16}
frame: {"width":1920,"height":1080,"fps":24,"scale":1}
captions: {"style":"subtitle","everywhere":true}
theme: midnight
scheme: dark

## boundaries · report
report: dispatch.md
target: [data-composition-id="architecture"]
mustRead: [data-composition-object="endpoint"] h3
zoom: 0.98
spotFrom: none

Сервис уже выдал номер задания. Почему работа ещё не началась?

Запрос принимает одна часть сервиса, а выполняет другая. Между ними стоит очередь.

## handoff · report
report: dispatch.md
target: [data-composition-id="handoff"]
mustRead: [data-composition-object="pending"] h3
zoom: 1
spotFrom: none
transition: cut

Проследим за одним запросом. На входе API создаёт задание K7 и возвращает его номер.
~ Проследим за одним запросом. На входе эй пи ай создаёт задание ка семь и возвращает его номер.

@moment enqueue
Пока исполнитель занят, задание K7 ждёт в очереди.
~ Пока исполнитель занят, задание ка семь ждёт в очереди.

@moment take
Исполнитель освободился и забрал K7. Вот теперь работа началась.
~ Исполнитель освободился и забрал ка семь. Вот теперь работа началась.
