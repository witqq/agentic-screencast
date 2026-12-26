# Night mail
lang: en
voice: {"engine":"stub"}
audio: false
frame: {"width":960,"height":540,"fps":24,"scale":1}
data: {"parcel":"K7","receiver":0.77}

## route · page
page: route.html
pageVertical: route.html
duration: 4
fade: none
spotFrom: none
zoom: 1
events: [{"id":"flight","at":1,"duration":1.6},{"id":"receipt","at":"@flight.end","duration":0.6}]

## crossing · page
page: crossing.html
duration: 4
transition: cut
fade: none
spotFrom: none
zoom: 1
events: [{"id":"flight","at":1,"duration":1.6},{"id":"receipt","at":"@flight.end","duration":0.6}]
