# Как мастерская свела две цены
lang: ru
theme: midnight
scheme: dark
voice: {"engine":"stub","cps":16}
frame: {"width":2176,"height":1224,"fps":24,"scale":1}
captions: {"style":"subtitle","everywhere":true,"srt":true,"size":0.84}
tail: 0.6

## conflict · report
report: policy.md
target: [data-composition-id="split"]
mustRead: [data-composition-object="bill"] h3
zoom: 1
spotFrom: none
fade: none

За двадцать оттисков мастерская обещала взять 60 монет. Почему в счёте 80?
~ За двадцать оттисков мастерская обещала взять шестьдесят монет. Почему в счёте восемьдесят?

@moment mismatch
В форме заказа скидка начиналась с 20 штук. В счёте она срабатывала только с 21.
~ В форме заказа скидка начиналась с двадцати штук. В счёте она срабатывала только с двадцати одной.

## owners · report
report: policy.md
target: [data-composition-id="shared"]
mustRead: [data-composition-object="tariff"] h3
zoom: 1
spotFrom: none
fade: none

Две функции считали цену по-разному. Одна умножала 20 на 3, другая — на 4.
~ Две функции считали цену по-разному. Одна умножала двадцать на три, другая на четыре.

@moment central
Теперь preview и invoice получают сумму от функции price. А если ошибка в самой price?
~ Теперь превью и инвойс получают сумму от функции прайс. А если ошибка в самой функции?

## threshold · report
report: policy.md
target: [data-composition-id="boundary"]
mustRead: [data-composition-object="formula"] h3
zoom: 1
spotFrom: none
fade: none

Тогда ошибутся обе. Проверим правило. За 19 штук по 4 монеты получаем 76.
~ Тогда ошибутся обе. Проверим правило. За девятнадцать штук по четыре монеты получаем семьдесят шесть.

@moment equality
@hold formula :: count >= 20
@with test large for 1.5s
Условие читается «больше или равно 20». Значит, уже за 20 штук берут по 3 монеты.
~ Условие читается «больше или равно двадцати». Значит, уже за двадцать штук берут по три монеты.

@moment result
Итого 60 монет за весь заказ. За 21 оттиск выйдет 63. Скидка действует на весь тираж.
~ Итого шестьдесят монет за весь заказ. За двадцать один оттиск выйдет шестьдесят три. Скидка действует на весь тираж.
